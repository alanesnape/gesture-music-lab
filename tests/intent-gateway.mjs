// The app has no test routes. Only these isolated tests inject a local transport
// at the upstream boundary, to exercise real HTTP, SQL budgets and validation
// without using credentials, creating accounts or incurring any provider cost.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { once } from "node:events";
import { createGateway } from "../server/main.mjs";
import { openBudget } from "../server/budget.mjs";
import { verifyProposal } from "../assets/lab/intent.js";
import { customTemplate } from "../assets/lab/arrange.js";

const from="http://127.0.0.1:4178";
const env={
  ALLOWED_ORIGINS:from+",https://test.invalid",
  SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",
  SUPABASE_PUBLISHABLE_KEY:"sb_publishable_"+randomUUID(),
  OPENAI_API_KEY:randomUUID(),OPENAI_MODEL:"contract-test",
  REQUESTS_PER_MINUTE:"40"
};
const body={songId:"custom",prompt:"这首歌太高了。",chords:"C Am F G",
  settings:{tone:"warmSynth",shift:0,octave:0,rate:1,simplify:false,optimize:false}};
const intent={result:"edit",semitones:-1,tone:"keep",register:"keep",pace:"keep",harmony:"keep",hands:"preserve-right"};
const call={type:"function_call",name:"propose_arrangement",status:"completed",arguments:JSON.stringify(intent)};
const fixture={status:"completed",output:[{type:"reasoning"},call]};
const account={id:randomUUID(),role:"authenticated",is_anonymous:false};
const token="Bearer test."+randomUUID()+".fixture";
function storage(t) {
  const dir=mkdtempSync(join(tmpdir(),"gml-intent-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return join(dir,"budget.sqlite");
}
async function launch(t,config,upstream) {
  const server=createGateway(config,upstream);
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(async()=>{ if (server.listening) await new Promise(resolve=>server.close(resolve)); });
  const endpoint="http://127.0.0.1:"+server.address().port;
  return async ({path="/v1/arrange",method="POST",headers={},data=body}={})=>{
    const res=await fetch(endpoint+path,{method,
      headers:{Origin:from,Authorization:token,"Content-Type":"application/json",...headers},
      body:method==="POST" ? typeof data==="string"?data:JSON.stringify(data) : undefined});
    return {status:res.status,headers:res.headers,data:res.status===204?null:await res.json()};
  };
}

test("missing configuration disables outbound requests and invalid configuration fails closed",async t=>{
  let count=0;
  const post=await launch(t,{},()=>count++);
  assert.equal((await post()).status,503);
  const health=await post({path:"/healthz",method:"GET"});
  assert.equal(health.status,503);
  assert.deepEqual(health.data,{configured:false});
  assert.equal(count,0);
  const config={...env,USAGE_DB_PATH:storage(t)};
  for (const bad of [{ALLOWED_ORIGINS:"*"},{ALLOWED_ORIGINS:"https://example.org/path"},
    {SUPABASE_URL:"http://example.org"},{SUPABASE_URL:"https://example.org"},
    {SUPABASE_PUBLISHABLE_KEY:"sb_secret_no"},{REQUESTS_PER_DAY:"0"},
    {USAGE_DB_PATH:"public.sqlite"},{USAGE_DB_PATH:new URL("../assets/test.sqlite",import.meta.url).pathname}]) {
    assert.throws(()=>createGateway({...config,...bad}));
  }
});

test("HTTP validates method, exact origin, body size, schema and bearer before any network call",async t=>{
  let sent=0;
  const post=await launch(t,{...env,USAGE_DB_PATH:storage(t)},()=>sent++);
  const opts=await post({method:"OPTIONS"});
  assert.equal(opts.status,204);
  assert.equal(opts.headers.get("access-control-allow-origin"),from);
  assert.equal(opts.headers.get("cache-control"),"no-store");
  const deny=await post({headers:{Origin:from+".evil.invalid"}});
  assert.equal(deny.status,403);
  assert.equal(deny.headers.get("access-control-allow-origin"),null);
  for (const [input,expected] of [
    [{path:"/v1/arrange?key=value"},404],[{method:"GET"},405],
    [{headers:{"Content-Type":"text/plain"}},415],[{data:"{}"},400],[{data:"{"},400],
    [{data:"x".repeat(17000)},413],[{data:{...body,profile:{low:44}}},400],
    [{headers:{Authorization:""}},401],[{headers:{Authorization:"Bearer opaque"}},401]
  ]) assert.equal((await post(input)).status,expected);
  assert.equal(sent,0);
});

test("only verified, non-anonymous Supabase accounts can request model inference",async t=>{
  let auth;
  const calls=[];
  const post=await launch(t,{...env,USAGE_DB_PATH:storage(t)},async (url,options)=>{
    calls.push({url,options});
    if (auth==="offline") throw Error("private upstream message");
    return typeof auth==="number" ? new Response("private",{status:auth}) : Response.json(auth);
  });
  for (const [value,status] of [[401,401],[403,401],[500,502],["offline",502],[{...account,is_anonymous:true},401],
    [{...account,role:"anon"},401],[{...account,id:"not a UUID"},401]]) {
    auth=value;
    const res=await post();
    assert.equal(res.status,status);
    assert(!JSON.stringify(res.data).includes("private"));
  }
  assert.equal(calls.length,7);
  for (const {url,options} of calls) {
    assert.equal(url,env.SUPABASE_URL+"/auth/v1/user");
    assert.equal(options.headers.Authorization,token);
    assert.equal(options.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);
    assert.equal(options.redirect,"error");
    assert(!options.body);
  }
});

test("one strict function call is replayed successfully, private material stays out of provider input and logs",async t=>{
  const db=storage(t);
  const upstream=[];
  const post=await launch(t,{...env,USAGE_DB_PATH:db},async (url,opts)=>{
    upstream.push({url,opts});
    return Response.json(opts.method==="GET"?account:fixture);
  });
  const result=await post();
  assert.equal(result.status,200);
  assert.equal(upstream.length,2);
  assert.equal(upstream[1].url,"https://api.openai.com/v1/responses");
  const {opts}=upstream[1];
  assert.equal(opts.headers.Authorization,"Bearer "+env.OPENAI_API_KEY);
  assert.equal(opts.redirect,"error");
  assert.equal(JSON.parse(opts.body).model,env.OPENAI_MODEL);
  for (const value of [token,account.id,env.SUPABASE_PUBLISHABLE_KEY,body.chords]) assert(!opts.body.includes(value));
  for (const value of [token,account.id,env.OPENAI_API_KEY,body.prompt,body.chords]) {
    assert(!JSON.stringify(result.data).includes(value));
    assert(!readFileSync(db).includes(Buffer.from(value)));
  }
  assert.deepEqual(result.data.intent,intent);
  assert.equal(verifyProposal(customTemplate(body.chords),body.settings,result.data).shift,-1);
});

test("declines, incomplete/multiple tool calls, unplayable intent and provider failure never manufacture music",async t=>{
  let upstream;
  const post=await launch(t,{...env,USAGE_DB_PATH:storage(t)},async (_,{method})=>{
    if (method==="GET") return Response.json(account);
    if (upstream==="offline") throw Error("private details");
    if (upstream==="invalid") return new Response("private text",{status:400});
    return Response.json(upstream);
  });
  const resultOf=change=>({...fixture,output:[{...call,...change}]});
  for (const [value,status] of [
    ["offline",502],["invalid",502],[{...fixture,status:"incomplete"},502],
    [{...fixture,output:[call,call]},502],[resultOf({name:"other"}),502],[resultOf({arguments:"bad"}),502],
    [{...fixture,output:[{type:"message",content:[{type:"refusal",refusal:"private refusal"}]}]},422],
    [resultOf({arguments:JSON.stringify({...intent,semitones:-13})}),422],
    [resultOf({arguments:JSON.stringify({...intent,result:"needs-melody"})}),422],
    [resultOf({arguments:JSON.stringify({...intent,extra:"private note"})}),422]
  ]) {
    upstream=value;
    const r=await post();
    assert.equal(r.status,status);
    assert.deepEqual(Object.keys(r.data).sort(),["code","error"]);
    assert(!r.data.error.includes("private"));
  }
});

test("daily limit is durable and failed upstream attempts are charged atomically",async t=>{
  const db=storage(t);
  let prompts=0;
  const call=async (_,{method})=>{
    if (method==="GET") return Response.json(account);
    prompts++;
    return new Response("not available",{status:500});
  };
  const config={...env,USAGE_DB_PATH:db,REQUESTS_PER_DAY:"2"};
  const post=await launch(t,config,call);
  const first=await Promise.all(Array.from({length:5},()=>post()));
  assert.equal(first.filter(r=>r.status===502).length,2);
  assert.equal(first.filter(r=>r.status===429).length,3);
  const postAgain=await launch(t,config,call);
  const limited=await postAgain();
  assert.equal(limited.status,429);
  assert(Number(limited.headers.get("retry-after"))>0);
  assert.equal(prompts,2);
});

test("minute and UTC day windows reset, account limits are isolated and the global limit is shared",t=>{
  const db=storage(t);
  const limits={perMinute:1,perDay:2,totalDay:3};
  const hour=3600_000;
  const usage=openBudget(db,limits);
  try {
    assert.equal(usage.charge("A",hour),0);
    assert.equal(usage.charge("A",hour+2000),58);
    assert.equal(usage.charge("A",hour+60000),0);
    assert(usage.charge("A",hour*2)>60);
    assert.equal(usage.charge("B",hour*2),0);
    assert(usage.charge("C",hour*2)>60);
  } finally { usage.close(); }
  const reopened=openBudget(db,limits);
  try {
    assert(reopened.charge("C",hour*2)>60);
    assert.equal(reopened.charge("C",hour*24),0);
  } finally { reopened.close(); }
});
