// Full app through the real browser SDK, recorder, IndexedDB and sync engine.
// The two browser contexts share an isolated in-memory HTTP contract fixture.
// This is not a hosted Supabase, real mailbox, real account or physical-device test.
import assert from "node:assert/strict";
import { randomUUID,createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const base="http://127.0.0.1:"+Number(process.argv[2]||4178)+"/";
const project="https://"+"b".repeat(20)+".supabase.co";
const config={url:project,key:"sb_publishable_"+randomUUID(),aiUrl:"https://arranger.invalid"};
let directionRequests=0;
const users=[{id:randomUUID(),email:"a@example.invalid"},{id:randomUUID(),email:"b@example.invalid"}];
const sdk=process.env.AUTH_SDK_FILE ? await readFile(process.env.AUTH_SDK_FILE) : null;
const sessions=new Map(), rows=new Map(), files=new Map(), errors=[], requests=[];
const browser=await chromium.launch({channel:"chrome"});
const enc=obj=>Buffer.from(JSON.stringify(obj)).toString("base64url");
function issue(user) {
  const claims={sub:user.id,role:"authenticated",exp:Math.floor(Date.now()/1000)+3600,is_anonymous:false};
  const token=[enc({typ:"JWT"}),enc(claims),randomUUID()].join(".");
  sessions.set("Bearer "+token,user);
  return {access_token:token,refresh_token:randomUUID(),expires_in:3600,token_type:"bearer",user};
}
async function routeFixture(route) {
  const req=route.request(), endpoint=new URL(req.url()), path=endpoint.pathname, method=req.method();
  const cors={"Access-Control-Allow-Origin":new URL(base).origin,"Access-Control-Allow-Headers":"*","Access-Control-Allow-Methods":"GET, POST, OPTIONS, DELETE"};
  const json=(body,status=200)=>route.fulfill({json:body,status,headers:cors});
  if (endpoint.origin===new URL(base).origin) {
    if (path==="/assets/lab/config.local.json") return json(config);
    return route.continue();
  }
  if (["cdn.jsdelivr.net","unpkg.com"].includes(endpoint.hostname) && path.endsWith("/@supabase/supabase-js@2.120.1/dist/umd/supabase.js")) {
    return sdk ? route.fulfill({headers:cors,body:sdk,contentType:"text/javascript"}) : route.continue();
  }
  // The app must verify even a response that contains superficially valid settings.
  if (endpoint.origin===config.aiUrl && path==="/v1/arrange") {
    if (method==="OPTIONS") return route.fulfill({status:204,headers:cors});
    if (!sessions.has(req.headers().authorization)) return json({},401);
    directionRequests++;
    const {prompt,settings,profile}=req.postDataJSON();
    assert.equal(prompt,"Lower this song a little");
    assert.deepEqual(profile,{});
    const intent={result:"edit",semitones:-1,tone:"keep",register:"keep",pace:"keep",harmony:"keep",hands:"preserve-right"};
    const shift=settings.shift+(directionRequests===1?3:-1);
    return json({intent,settings:{...settings,shift}});
  }
  if (endpoint.origin!==project) {errors.push("Blocked external request: "+endpoint.hostname);return route.abort();}
  if (method==="OPTIONS") return route.fulfill({status:204,headers:cors});
  if (req.headers().apikey!==config.key) return json({},401);
  const token=req.headers().authorization;
  if (path==="/auth/v1/settings") return json({external:{email:true,google:false}});
  if (path==="/auth/v1/otp") return json({});
  if (path==="/auth/v1/verify") {
    const input=req.postDataJSON(),user=users.find(u=>u.email===input.email);
    return user && input.type==="email" && input.token==="123456" ? json(issue(user)) : json({},403);
  }
  const user=sessions.get(token);
  if (!user) return json({},401);
  if (path==="/auth/v1/user") return json(user);
  if (path==="/auth/v1/logout" && endpoint.searchParams.get("scope")==="local") {
    sessions.delete(token);return route.fulfill({status:204,headers:cors});
  }
  requests.push([user.id,method,path]);
  const current=rows.get(user.id);
  if (path==="/rest/v1/studio_snapshots" && method==="GET") {
    if (endpoint.searchParams.get("owner_id")!=="eq."+user.id) return json({},403);
    return json(current?[current]:[]);
  }
  if (path==="/rest/v1/rpc/save_studio_snapshot" && method==="POST") {
    const {p_owner,p_data,p_expected}=req.postDataJSON();
    if (p_owner!==user.id) return json({},403);
    if ((current?.revision || 0)!==p_expected) return json({code:"PT409"},409);
    if (p_data.takes.some(t=>!files.has(user.id+"/"+t.id+".media"))) return json({code:"PT422"},422);
    rows.set(user.id,{revision:p_expected+1,data:p_data});
    return json(p_expected+1);
  }
  const pathPrefix="/storage/v1/object/"+(method==="GET"?"authenticated/":"")+"lab-private/";
  if (path.startsWith(pathPrefix+user.id+"/")) {
    const name=path.slice(pathPrefix.length);
    if (method==="POST") {
      if (files.has(name)) return json({code:"Duplicate"},409);
      files.set(name,{body:req.postDataBuffer(),type:req.headers()["content-type"]});
      return json({Key:"lab-private/"+name});
    }
    if (method==="GET") {
      const file=files.get(name);
      return file ? route.fulfill({body:file.body,contentType:file.type,headers:cors}) : json({},404);
    }
  }
  if (method==="DELETE" && path==="/storage/v1/object/lab-private") {
    const removed=req.postDataJSON().prefixes.filter(n=>n.startsWith(user.id+"/") && files.delete(n));
    return json(removed.map(name=>({name})));
  }
  errors.push("Unexpected request: "+method+" "+path);
  return json({},404);
}
async function device() {
  const ctx=await browser.newContext({permissions:[],viewport:{width:1350,height:1000},serviceWorkers:"block"});
  await ctx.route("**/*",routeFixture);
  const p=await ctx.newPage();
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(sdk ? 8000 : 32000);
  await p.goto(base+"#explore");
  await p.locator("#account > button").waitFor();
  return p;
}
const press=(page,selector)=>page.locator(selector).click();
const go=async(p,hash)=>{await p.goto(base+"#"+hash);await p.waitForURL("**/#"+hash);};
const stable=async(p,selector)=>p.locator(selector).waitFor();
async function blankStudio(p) {
  await go(p,"studio");
  await p.locator("#recording-list").waitFor({state:"attached"});
  assert.equal(await p.evaluate(async()=>(await (await import("./assets/lab/take-store.js")).listTakes()).length),0);
  assert.equal(await hasVersion(p,name).count(),0);
  assert.equal(await p.locator("#recording-list a.row").count(),0);
}
const name="Private guest arrangement";
async function login(p,index=0) {
  await press(p,"#account > button");
  await press(p,"#sign-in");
  await p.locator("#auth-address").fill(users[index].email);
  await press(p,"#auth-email button");
  await p.locator("#auth-code").fill("123456");
  await press(p,"#auth-verify .primary");
  await p.waitForURL("**/#cloud");
  await stable(p,"#sync-now");
}
async function logout(p) {
  await press(p,"#account > button");
  await press(p,"#sign-out");
  await p.waitForFunction(()=>document.querySelector("#account")?.innerText.includes("Guest"));
}
async function sync(p,user) {
  await go(p,"cloud");
  await press(p,"#sync-now");
  await p.waitForFunction(id=>Object.keys(localStorage).some(k=>k.includes(id) && k.endsWith(".sync.v1") &&
    JSON.parse(localStorage.getItem(k)).revision>0),user.id);
  await stable(p,"#sync-now:enabled");
}
const hasVersion=(p,name)=>p.locator("[data-open]").filter({hasText:name});
async function guestData(p) {
  await go(p,"edit/blue-hour");
  await press(p,'[data-shift="-1"]');
  await press(p,'[data-action="save"]');
  await p.locator("#name-form #name").fill(name);
  await press(p,"#name-form .primary");
  await press(p,'a[href="#perform/blue-hour"]');
  await p.locator("#rec-format").selectOption("audio");
  await press(p,"#rec-toggle");
  await stable(p,'#instrument[data-recording="true"]');
  await p.locator("#gsPads button").first().click();
  await p.waitForTimeout(1250);
  await press(p,"#rec-toggle");
  await press(p,"#take-save");
  await p.locator("#take-save").waitFor({state:"detached"});
  const digest=await takeDigest(p);
  await go(p,"studio");
  await hasVersion(p,name).waitFor();
  assert.equal(requests.length,0);
  return digest;
}
async function takeDigest(p) {
  const data=await p.locator("#take-export").evaluate(async a=>{
    const bytes=await (await fetch(a.href)).arrayBuffer();
    const ctx=new AudioContext(),samples=await ctx.decodeAudioData(bytes.slice(0));
    await ctx.close();
    return {sha:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))),
       duration:samples.duration,peak:samples.getChannelData(0).reduce((m,x)=>Math.max(m,Math.abs(x)),0)};
  });
  assert(data.duration>.75 && data.peak>.005);
  return Buffer.from(data.sha).toString("hex");
}

try {
  const a=await device();
  const original=await guestData(a);
  await login(a);
  await a.reload();
  await stable(a,"#import-guest");
  await blankStudio(a);
  assert.equal(files.size,0);
  await go(a,"cloud");
  await press(a,"#import-guest");
  assert.equal(await a.locator("#include-takes").isChecked(),false);
  await a.locator("#include-takes").check();
  await press(a,"#import-confirm");
  await a.locator("#import-confirm").waitFor({state:"hidden"});
  await stable(a,"#sync-now:enabled");
  assert.match(await a.locator("#cloud-result").textContent(),/Copied/);
  await go(a,"studio");
  await hasVersion(a,name).waitFor();
  await stable(a,"#recording-list a.row");
  await sync(a,users[0]);
  const saved=rows.get(users[0].id).data;
  assert(saved.library.versions.some(v=>v.name===name));
  assert.equal(saved.takes.length,1);
  assert.equal(saved.takes[0].sha256,original);
  assert.equal(createHash("sha256").update([...files.values()][0].body).digest("hex"),original);
  assert(!("draft" in saved.library));
  console.log("PASS opt-in guest migration, private arrangement, live pad recording, metadata and original file digest.");
  const b=await device();
  await login(b);
  await sync(b,users[0]);
  await go(b,"studio");
  await hasVersion(b,name).waitFor();
  await press(b,"#recording-list a.row");
  assert.equal(await takeDigest(b),original);
  await b.reload();
  assert.equal(await takeDigest(b),original);
  console.log("PASS second browser context, restored arrangement and identical playable recording after reload.");
  await go(b,"edit/blue-hour");
  await press(b,"#ask-arranger");
  await b.locator("#arranger-prompt").fill("Lower this song a little");
  await press(b,"#arranger-form .btn");
  await stable(b,"#arranger-error:not(:empty)");
  assert.equal(await b.locator("output").textContent(),"0");
  assert.equal(await b.locator("#apply-change").count(),0);
  await press(b,"#arranger-form .btn");
  await stable(b,"#apply-change");
  assert.equal(await b.locator("output").textContent(),"0");
  await press(b,"#apply-change");
  assert.equal(await b.locator("output").textContent(),"−1");
  assert.equal(directionRequests,2);
  console.log("PASS isolated proposal replay, mismatch rejection and explicit application.");
  await logout(b);
  await blankStudio(b);
  await login(b,1);
  await blankStudio(b);
  assert.equal(rows.get(users[1].id)?.data?.takes.length || 0,0);
  await logout(a);
  await go(a,"studio");await hasVersion(a,name).waitFor();
  await press(a,"#recording-list a.row");
  assert.equal(await takeDigest(a),original);
  assert.deepEqual(errors,[]);
  console.log("PASS logout, empty guest on second device, different account isolation and retained first-device guest data.");
} finally { await browser.close(); }
