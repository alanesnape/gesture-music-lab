// This test runs the pinned official SDK against isolated HTTP responses only.
// Routes never contact an Auth provider, a real mailbox or a database.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
import { createHash,randomUUID } from "node:crypto";
import { join } from "node:path";
import { publicSettings } from "../assets/lab/config.js";

const base="http://127.0.0.1:49920/";
const project="https://"+"a".repeat(20)+".supabase.co";
const key="sb_publishable_"+randomUUID();
const settings={url:project,key,aiUrl:""};
const user={id:randomUUID(),email:"test@example.invalid"};
const session=()=>({access_token:randomUUID(),refresh_token:randomUUID(),user,expires_in:3600,token_type:"bearer"});
const actionCode=randomUUID();
const localSdk=process.env.AUTH_SDK_FILE && await readFile(process.env.AUTH_SDK_FILE);
const out=process.env.AUTH_EVIDENCE_DIR;
const shell=`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="stylesheet" href="./assets/lab/base.css">
  <link rel="stylesheet" href="./assets/lab/library.css">
  <link rel="stylesheet" href="./assets/lab/auth.css">
  <button id="open">Open</button>
  <script type="module">
    import * as auth from "./assets/lab/auth.js";
    window.auth=auth;
    window.changes=[];
    window.session=await auth.initAuth(next=>{ window.session=next; changes.push(next?.user?.id || null); });
    document.getElementById("open").onclick=auth.showSignIn;
    window.ready=true;
  </script></html>`;

for (const url of [project+"/extra",project+"?x=1",project+"#frag",project+".invalid", "https://x@"+project.slice(8),
  "https://service.invalid","http://localhost:54321","http://127.0.0.1:54321"]) {
  assert.equal(publicSettings({url,key}).url,"");
}
for (const bad of ["sb_secret_"+randomUUID(),"",null,"a.b.c","sk-pretend-key"]) {
  assert.equal(publicSettings({...settings,key:bad}).url,"");
}
assert.equal(publicSettings({...settings,aiUrl:"http://dev.invalid"}).aiUrl,"");
assert.deepEqual(publicSettings(settings),settings);
assert.equal(publicSettings({url:"http://127.0.0.1:54321",key},true).url,"http://127.0.0.1:54321");
console.log("PASS config origins, localhost opt-in, public-key validation.");

const browser=await chromium.launch({channel:"chrome"});
try {
  const context=await browser.newContext({permissions:[],viewport:{width:1160,height:870}});
  const errors=[],traces=[];
  let enabled=false, google=false, throwSettings=false, throttle=false, challenge, signin, callbacks=0;
  const page=await context.newPage();
  page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(localSdk?6500:30000);
  await context.route("**/*",async route=>{
    const r=route.request(),url=new URL(r.url()),path=url.pathname;
    const cors={"Access-Control-Allow-Origin":new URL(base).origin,"Access-Control-Allow-Headers":"*","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
    const json=(body,status=200)=>route.fulfill({json:body,status,headers:cors});
    if (r.method()==="OPTIONS") return route.fulfill({status:204,headers:cors});
    if (url.origin===new URL(base).origin) {
      if (path==="/") return route.fulfill({contentType:"text/html",body:shell});
      if (path==="/assets/lab/config.local.json") return json(enabled?settings:{});
      if (/^\/assets\/lab\/(base|library|auth)\.css$|^\/assets\/lab\/(auth|icons|config)\.js$|^\/favicon\.svg$/.test(path)) {
        return route.fulfill({path:new URL(".."+path,import.meta.url).pathname});
      }
    }
    if (["cdn.jsdelivr.net","unpkg.com"].includes(url.hostname) && path.endsWith("/@supabase/supabase-js@2.120.1/dist/umd/supabase.js")) {
      traces.push("sdk");
      return localSdk ? route.fulfill({headers:cors,body:localSdk,contentType:"text/javascript"}) : route.continue();
    }
    if (url.origin===project && path.startsWith("/auth/v1/")) {
      traces.push(path);
      if (path!=="/auth/v1/authorize" && r.headers().apikey!==key) return json({},401);
      if (path==="/auth/v1/settings") return throwSettings ? json({},503) : json({external:{email:true,google}});
      if (path==="/auth/v1/otp") {
        if (throttle) return json({code:"over_email_send_rate_limit",msg:"Email rate limit exceeded"},429);
        const body=r.postDataJSON();
        if (body.email!==user.email || body.code_challenge_method!=="s256" || url.searchParams.get("redirect_to")!==base) return json({},400);
        challenge=body.code_challenge;
        return json({});
      }
      if (path==="/auth/v1/verify") {
        const body=r.postDataJSON();
        if (body.email!==user.email || body.type!=="email" || body.token!=="123456") return json({code:"otp_expired"},403);
        signin=session(); return json(signin);
      }
      if (path==="/auth/v1/user") {
        return signin && r.headers().authorization==="Bearer "+signin.access_token ? json(user) : json({},401);
      }
      if (path==="/auth/v1/authorize") {
        const params=url.searchParams;
        if (params.get("provider")!=="google" || params.get("code_challenge_method")!=="s256" || params.get("redirect_to")!==base) return json({},400);
        challenge=params.get("code_challenge");
        return route.fulfill({status:302,headers:{Location:base+"?code="+actionCode}});
      }
      if (path==="/auth/v1/token") {
        const body=r.postDataJSON();
        if (url.searchParams.get("grant_type")==="refresh_token" && body.refresh_token===signin?.refresh_token) {
          signin=session();return json(signin);
        }
        if (body.auth_code!==actionCode || !challenge ||
          createHash("sha256").update(body.code_verifier).digest("base64url")!==challenge) return json({},400);
        challenge=null; callbacks++;
        signin=session(); return json(signin);
      }
      if (path==="/auth/v1/logout" && url.searchParams.get("scope")==="local") {
        signin=null;return route.fulfill({status:204,headers:cors});
      }
    }
    errors.push("Unexpected request to "+url.hostname+path);
    return route.abort();
  });
  async function ready(url=base) { await page.goto(url); await page.waitForFunction(()=>window.ready); }
  const click=s=>page.locator(s).click();
  const open=async()=>{await click("#open");await page.locator("#auth-address").waitFor();};
  const send=async()=>{ await page.fill("#auth-address",user.email);await click("#auth-email button");await page.locator("#auth-code").waitFor(); };
  const logout=async()=>{await page.evaluate(()=>window.auth.signOut());await page.waitForFunction(()=>window.session===null);};
  const signedIn=async()=>{
    await page.waitForFunction(()=>Boolean(window.session?.access_token));
    const result=await page.evaluate(async()=>[window.session.user.id,window.session.user.email,"refresh_token" in window.session,
      (await window.auth.currentSession()).user.id]);
    assert.deepEqual(result,[user.id,user.email,false,user.id]);
  };
  await ready();
  await click("#open");
  assert.equal(await page.locator("dialog").count(),0);
  assert.deepEqual(traces,[]);
  enabled=true;await ready();
  assert.deepEqual(traces,[]);
  throwSettings=true;await click("#open");
  await page.locator("#auth-retry").waitFor();
  assert.equal(await page.locator("#auth-address").isVisible(),false);
  throwSettings=false;await click("#auth-retry");
  await page.locator("#auth-address").waitFor();
  assert.equal(await page.locator("#auth-google").isVisible(),false);
  assert.equal(traces.includes("sdk"),false);
  assert.match(await page.locator("#auth-intro").innerText(),/this browser on this computer/);
  await send();
  assert.match(await page.locator("#auth-intro").innerText(),/won’t open on your phone/);
  assert.equal(await page.locator("#auth-resend").isDisabled(),true);
  await page.fill("#auth-code","999999");await click("#auth-verify .primary");
  await page.waitForFunction(()=>document.querySelector("#auth-error")?.textContent.includes("invalid"));
  assert.equal(await page.evaluate(()=>window.session),null);
  await page.fill("#auth-code","123456");await click("#auth-verify .primary");await signedIn();
  await page.locator("dialog").waitFor({state:"detached"});
  assert.equal(await page.evaluate(()=>changes.length),1);
  await ready();await signedIn();
  await page.evaluate(()=>{
    const k=Object.keys(localStorage).find(k=>k.startsWith("gml.auth.v1.") && !k.includes("verifier") && !k.endsWith("pending"));
    const session=JSON.parse(localStorage.getItem(k));
    session.expires_at=Math.floor(Date.now()/1000)-100;
    localStorage.setItem(k,JSON.stringify(session));
  });
  const before=signin.access_token;
  await ready();await signedIn();assert.notEqual(signin.access_token,before);
  await logout();
  console.log("PASS no auth requests for guests, provider discovery, invalid OTP, verified OTP, verified restore, refresh and local sign-out.");
  await open();await send();
  const tab=await context.newPage();
  tab.setDefaultTimeout(9000);tab.on("pageerror",e=>errors.push(e.message));
  await tab.goto(base+"?code="+actionCode);
  await tab.waitForFunction(()=>Boolean(window.ready && window.session?.access_token));
  await signedIn();
  assert.equal(tab.url(),base);assert.equal(callbacks,1);
  assert.equal(await tab.evaluate(()=>window.session.user.id),user.id);
  await logout();
  await tab.waitForFunction(()=>window.session===null);
  await tab.close();
  console.log("PASS email in new tab, both tabs verified, code stripped, cross-tab logout complete (isolated HTTP only)");
  await ready(base+"?code="+randomUUID());
  await page.locator("#auth-address").waitFor();
  assert.equal(await page.evaluate(()=>window.session),null);
  assert.equal(callbacks,1);assert.equal(page.url(),base);
  await page.keyboard.press("Escape");
  google=true;
  await open();await page.locator("#auth-google").waitFor();
  if (out) await page.screenshot({path:join(out,"auth-desktop.png")});
  await page.setViewportSize({width:320,height:700});
  await page.emulateMedia({colorScheme:"dark"});
  assert(await page.evaluate(()=>document.querySelector("dialog").scrollWidth<=document.querySelector("dialog").clientWidth));
  if (out) await page.screenshot({path:join(out,"auth-mobile.png")});
  await click("#auth-google");
  await page.waitForFunction(()=>window.ready && window.session?.user?.email);
  await signedIn();
  assert.equal(callbacks,2);
  assert.equal(page.url(),base);
  await logout();
  throttle=true;
  await open();
  await page.fill("#auth-address",user.email);
  await click("#auth-email button");
  await page.waitForFunction(()=>document.querySelector("#auth-error")?.textContent.includes("No new link was sent"));
  assert(await page.locator("#auth-email button").isDisabled());
  await page.keyboard.press("Escape");
  await open();
  assert(await page.locator("#auth-email button").isDisabled());
  assert.equal(await page.locator("#auth-code").isVisible(),false);
  const another=await context.newPage();
  await another.goto(base); await another.locator("#open").click();
  await another.locator("#auth-address").waitFor();
  assert(await another.locator("#auth-email button").isDisabled());
  await another.close();
  console.log("PASS local-only instructions and 429 message, repeated send blocked after reopening or changing tabs.");
  assert.deepEqual(errors,[]);
  console.log("PASS PKCE link, unsolicited callback refusal, code removal, Google provider redirect and verified PKCE challenge. No mail or Google request sent.");
} finally { await browser.close(); }
