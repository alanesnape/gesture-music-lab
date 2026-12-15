// Run from the repository root with Node 24: node server/main.mjs.
// Secrets and usage storage must live outside the static site's checkout.
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { validateRequest, applyIntent, ArrangementError } from "../assets/lab/intent.js";
import { authenticate, interpret, GatewayError } from "./provider.mjs";
import { openBudget } from "./budget.mjs";

function limit(s, fallback, maximum) {
  if (s==null) return fallback;
  if (!/^[1-9]\d*$/.test(s) || Number(s)>maximum) throw Error("Invalid request limit.");
  return Number(s);
}

function origin(value,auth=false) {
  const u=new URL(value);
  const local=["127.0.0.1","localhost","[::1]"].includes(u.hostname);
  if (value!==u.origin && value!==u.origin+"/") throw Error("Expected a bare origin.");
  if (u.protocol!=="https:" && !(u.protocol==="http:" && local)) throw Error("Expected HTTPS.");
  if (auth && !local && (u.port || !/^[a-z0-9]{20}\.supabase\.co$/.test(u.hostname))) throw Error("Expected Supabase URL.");
  return u.origin;
}

function configuration(env) {
  const auth=env.SUPABASE_URL || env.GML_SUPABASE_URL;
  const publishable=env.SUPABASE_PUBLISHABLE_KEY || env.GML_SUPABASE_PUBLISHABLE_KEY;
  if (!auth || !publishable || !env.OPENAI_API_KEY || !env.OPENAI_MODEL ||
      !env.ALLOWED_ORIGINS || !env.USAGE_DB_PATH) return null;
  if (!/^sb_publishable_[\w-]{16,180}$/.test(publishable) ||
      !/^[\w.:-]+$/.test(env.OPENAI_MODEL) || !/^[\x21-\x7E]+$/.test(env.OPENAI_API_KEY)) {
    throw Error("Invalid service configuration.");
  }
  const config={
    auth:origin(auth,true), publishable, model:env.OPENAI_MODEL, key:env.OPENAI_API_KEY,
    origins:new Set(env.ALLOWED_ORIGINS.split(",").map(s=>origin(s.trim()))),
    limits:{
      perMinute:limit(env.REQUESTS_PER_MINUTE,4,60),
      perDay:limit(env.REQUESTS_PER_DAY,20,1000),
      totalDay:limit(env.TOTAL_REQUESTS_PER_DAY,100,100000)
    }
  };
  return config;
}

const maxBody=16384;
async function bodyOf(req) {
  const large=()=>new GatewayError(413,"too_large","Choose a shorter request.");
  if (Number(req.headers["content-length"])>maxBody) throw large();
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] || "") ||
      req.headers["content-encoding"]) {
    throw new GatewayError(415,"format","Please send JSON.");
  }
  const parts=[];
  let bytes=0;
  for await (const piece of req.iterator({destroyOnReturn:false})) {
    bytes+=piece.length;
    if (bytes>maxBody) throw large();
    parts.push(piece);
  }
  try {
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(parts)));
  } catch {
    throw new GatewayError(400,"malformed","The request could not be read.");
  }
}

function reply(res,status,value) {
  if (res.destroyed || res.writableEnded) return;
  res.statusCode=status;
  res.end(value===undefined ? "" : JSON.stringify(value));
}

// Only tests inject the HTTP transport. Both the deployed service and its
// isolated integration tests use exactly the same authentication and policy.
export function createGateway(env=process.env,request=fetch) {
  const config=configuration(env);
  const usage=config && openBudget(env.USAGE_DB_PATH,config.limits);
  let active=0, windowStart=0, incoming=0;
  const server=createServer({requestTimeout:15000,headersTimeout:10000,maxHeaderSize:16384},async (req,res)=>{
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Content-Type","application/json; charset=utf-8");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Vary","Origin");
    const cancel=new AbortController();
    res.once("close",()=>cancel.abort());
    const {signal}=cancel;
    try {
      if (req.url==="/healthz" && req.method==="GET") {
        return reply(res,config ? 200 : 503,{configured:!!config});
      }
      if (req.url!=="/v1/arrange") throw new GatewayError(404,"not_found","Endpoint unavailable.");
      if (!config) throw new GatewayError(503,"not_configured","AI personalization is not connected.");
      const from=req.headers.origin;
      if (!config.origins.has(from)) throw new GatewayError(403,"origin","This site is not allowed.");
      res.setHeader("Access-Control-Allow-Origin",from);
      if (req.method==="OPTIONS") {
        res.setHeader("Access-Control-Allow-Headers","Authorization, Content-Type");
        res.setHeader("Access-Control-Allow-Methods","POST");
        res.setHeader("Access-Control-Max-Age","600");
        return reply(res,204);
      }
      if (req.method!=="POST") {
        res.setHeader("Allow","POST, OPTIONS");
        throw new GatewayError(405,"method","Use POST.");
      }
      // Bound even rejected requests before contacting the authentication service.
      const minute=Math.floor(Date.now()/60000);
      if (minute!==windowStart) { incoming=0; windowStart=minute; }
      if (++incoming>180 || active>=8) {
        throw new GatewayError(429,"busy","The service is busy. Please try again shortly.",10);
      }
      active++;
      try {
        const payload=validateRequest(await bodyOf(req));
        const id=await authenticate(config,req.headers.authorization,signal,request);
        signal.throwIfAborted();
        const wait=usage.charge(id);
        if (wait) throw new GatewayError(429,"quota","The arrangement limit has been reached. Please try later.",wait);
        const intent=await interpret(config,payload,signal,request);
        const settings=applyIntent(payload.song,payload.settings,intent);
        return reply(res,200,{settings,intent});
      } finally { active--; }
    } catch (error) {
      req.resume();
      if (error instanceof ArrangementError) {
        const status=["invalid_request","invalid_profile","invalid_settings","invalid_song"].includes(error.code) ? 400 : 422;
        return reply(res,status,{code:error.code,error:error.message});
      }
      if (error instanceof GatewayError) {
        if (error.retry>0) res.setHeader("Retry-After",String(error.retry));
        return reply(res,error.status,{code:error.code,error:error.message});
      }
      // Never echo network errors, provider content, tokens, user data or paths.
      return reply(res,503,{code:"unavailable",error:"Personalization is unavailable. Please try again later."});
    }
  });
  server.once("close",()=>usage?.close());
  return server;
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const port=limit(process.env.PORT,8787,65535);
    const server=createGateway();
    server.listen(port,process.env.PORT?"0.0.0.0":"127.0.0.1",()=>console.log("Arrangement gateway listening on port "+port));
    process.once("SIGTERM",()=>server.close());
  } catch {
    console.error("Gateway startup failed. Check configuration and the private usage database path.");
    process.exitCode=1;
  }
}
