// Exercise the real product UI, auth adapter, cloud transport and browser storage.
// Replace the external identity SDK and every provider endpoint in this context.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { run } from "./browser.mjs";

const guestKey = "gesture-music-lab.studio.v1";
const alice = "10000000-0000-4000-a000-000000000001";
const bob = "20000000-0000-4000-a000-000000000002";
const saved = "30000000-0000-4000-a000-000000000003";
const journal = "40000000-0000-4000-a000-000000000004";
const orphan = "50000000-0000-4000-a000-000000000005";
const aliceKey = guestKey+"."+alice;
const checkpoint = aliceKey+".sync.v1";
const aliceDb = "gesture-music-lab.media."+alice;
const settings = {shift:-1,tone:"guitar",octave:0,rate:.75,simplify:false,optimize:false};
const custom = {uid:"v1-song",id:"custom",name:"Earlier arrangement",version:1,
  chords:"C# Fm | Bb7 Cm",settings,savedAt:1700000000000};
const unavailable = {...custom,uid:"old-edition",id:"retired",version:2,name:"Archive <song>",chords:"F A7sus4"};
const guest = {
  versions:[unavailable,custom], bookmarks:["sunroom","retired"], recent:[custom],
  history:[{...custom,uid:"unsupported",chords:"x?"}], freeTone:"cello",
  profile:{low:43,high:65,tone:"guitar",style:"",rate:1,octave:0,gesture:"easy"},
  draft:"Guest note",attachment:"sunroom",extension:{old:1}
};
const session = {free:false,songId:"retired",chords:unavailable.chords,settings,tone:"guitar",key:"C",
  guideMode:"self",record:{mode:"audio",aspect:"16:9",musicGain:1,vocalGain:1}};

function audioFixture() {
  const bytes = Buffer.alloc(44+8000);
  bytes.write("RIFF"); bytes.writeUInt32LE(bytes.length-8,4); bytes.write("WAVEfmt ",8);
  bytes.writeUInt32LE(16,16); bytes.writeUInt16LE(1,20); bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(8000,24); bytes.writeUInt32LE(16000,28);
  bytes.writeUInt16LE(2,32); bytes.writeUInt16LE(16,34); bytes.write("data",36);
  bytes.writeUInt32LE(8000,40);
  for(let i=0;i<4000;i++) bytes.writeInt16LE(Math.round(2000*Math.sin(2*Math.PI*330*i/8000)),44+2*i);
  return bytes;
}
const wav = audioFixture();

// Synthetic v1 records written without the app's current serializers.
async function seedGuest(page) {
  await page.evaluate(async ({guestKey,guest,saved,journal,orphan,session,bytes})=>{
    localStorage.setItem(guestKey,JSON.stringify(guest));
    const blob = new Blob([new Uint8Array(bytes)],{type:"audio/wav"});
    const req = indexedDB.open("gesture-music-lab.media",1);
    const stores = ["takes","files","chunks"];
    req.onupgradeneeded=()=>stores.forEach(k=>req.result.createObjectStore(k));
    const db = await new Promise((resolve,reject)=>{
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    const tx=db.transaction(stores,"readwrite");
    const common = {bytes:blob.size,createdAt:1700000000000,mime:blob.type,mode:"audio",aspect:"16:9",durationMs:500,session};
    tx.objectStore("takes").add({...common,id:saved,title:"Earlier take",status:"saved",complete:true,parts:0},saved);
    tx.objectStore("files").add(blob,saved);
    tx.objectStore("takes").add({...common,id:journal,title:"Interrupted take",status:"draft",complete:false,parts:1},journal);
    tx.objectStore("chunks").add(blob,[journal,0]);
    tx.objectStore("chunks").add(blob,[orphan,0]);
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
    db.close();
  },{guestKey,guest,saved,journal,orphan,session,bytes:[...wav]});
  await page.reload();
}

// Stub only the dynamically loaded SDK. Keep production integrity checks intact.
function fakeIdentityProvider() {
  const append = HTMLHeadElement.prototype.append;
  HTMLHeadElement.prototype.append = function(node,...rest) {
    if (!node?.src?.endsWith("/dist/umd/supabase.js")) return append.call(this,node,...rest);
    window.supabase = {createClient(url,key,options){
      const storage = options.auth.storageKey;
      const session = ()=>JSON.parse(localStorage.getItem(storage));
      async function call(path,body,token) {
        const res=await options.global.fetch(url+"/auth/v1/"+path,{
          method:body?"POST":"GET",body:JSON.stringify(body),
          headers:token?{Authorization:"Bearer "+token}:{}
        });
        return res.ok?{data:await res.json()}:{error:{status:res.status}};
      }
      return {auth:{
        onAuthStateChange(){},
        getSession:async()=>({data:{session:session()}}),
        getUser:token=>call("user",undefined,token),
        signInWithOtp:body=>call("otp",body),
        async verifyOtp(body) {
          const result=await call("verify",body);
          if (!result.error) localStorage.setItem(storage,JSON.stringify(result.data));
          return result;
        },
        async signOut(body) {
          const result=await call("logout",body,session()?.access_token);
          if (!result.error) localStorage.removeItem(storage);
          return result;
        }
      }};
    }};
    queueMicrotask(()=>node.onload());
  };
}

function service(baseURL) {
  const origin=new URL(baseURL).origin;
  const sessions=new Map();
  const state={files:new Map(),snapshots:new Map(),ops:[],errors:[]};
  state.route=async route=>{
    const request=route.request(), url=new URL(request.url()), path=url.pathname;
    const json=(json,status=200)=>route.fulfill({json,status});
    if(url.origin!==origin) return route.abort();
    if(path.endsWith("/assets/lab/config.js")) return route.fulfill({contentType:"text/javascript",
      body:'export const config='+JSON.stringify({url:origin,key:"sb_publishable_test",teamEmailOnly:true})});
    if(!/^\/(auth|storage|rest)\/v1\//.test(path)) return route.continue();
    if(path==="/auth/v1/settings") return json({external:{email:true}});
    if(path==="/auth/v1/otp") return json({});
    if(path==="/auth/v1/verify") {
      const {email,token}=request.postDataJSON();
      if(token!=="314159") return json({},403);
      const id={"alice@example.invalid":alice,"bob@example.invalid":bob}[email];
      assert.ok(id);
      const access_token="test."+Buffer.from(JSON.stringify({role:"authenticated",sub:id})).toString("base64url")+".test";
      const user={id,email};
      sessions.set("Bearer "+access_token,user);
      return json({user,access_token});
    }
    const user=sessions.get(request.headers().authorization);
    if(!user) return json({},401);
    if(path==="/auth/v1/user") return json({user});
    if(path==="/auth/v1/logout") {
      assert.deepEqual(request.postDataJSON(),{scope:"local"});
      return json({});
    }
    const owner=user.id, current=state.snapshots.get(owner);
    state.ops.push([owner,request.method(),path]);
    if(path==="/rest/v1/studio_snapshots"){
      assert.equal(url.searchParams.get("owner_id"),"eq."+owner);
      if(state.waitForRead) await state.waitForRead();
      return json(current?[current]:[]);
    }
    if(path==="/rest/v1/rpc/save_studio_snapshot"){
      const {p_owner,p_expected,p_data}=request.postDataJSON();
      assert.equal(p_owner,owner);
      assert.equal(p_expected,current?.revision??0);
      state.snapshots.set(owner,{revision:p_expected+1,data:p_data});
      return json(p_expected+1);
    }
    const key="lab-private/"+owner+"/"+saved+".media";
    if(path==="/storage/v1/object/"+key){
      assert.equal(request.method(),"POST");
      assert.equal(request.headers()["x-upsert"],"false");
      if(state.files.has(key)) return json({error:"Duplicate"},409);
      state.files.set(key,request.postDataBuffer());
      return json({Key:key});
    }
    if(path==="/storage/v1/object/authenticated/"+key){
      return route.fulfill({contentType:"audio/wav",body:state.files.get(key)});
    }
    state.errors.push("Unexpected endpoint "+path);
    return route.abort();
  };
  return state;
}

const local=(page,key)=>page.evaluate(key=>localStorage.getItem(key),key);
const download=async(page,selector)=>{
  const ready=page.waitForEvent("download");
  await page.click(selector);
  return readFile(await (await ready).path());
};
const go=async(page,hash)=> {
  await page.evaluate(hash=>{location.hash=hash;},hash);
  await page.waitForSelector('body[data-page="'+hash.split("/")[0]+'"]');
};
async function login(page,name,checkInvalid=false) {
  await page.click("#account button");
  await page.click("#sign-in");
  await page.fill("#auth-address",name+"@example.invalid");
  await page.click("#auth-email button");
  if(checkInvalid){
    await page.fill("#auth-code","111111");
    await page.click("#auth-verify [type=submit]");
    await page.getByText("That code is invalid",{exact:false}).waitFor();
  }
  await page.fill("#auth-code","314159");
  await page.click("#auth-verify [type=submit]");
  await page.waitForSelector("#sync-now");
  assert.match(await page.innerText("#account"),new RegExp(name));
}
async function logout(page) {
  await page.click("#account button");
  await page.click("#sign-out");
  await page.waitForSelector('[aria-label="Sign in or open guest settings"]');
}
async function rename(page,name) {
  await go(page,"studio");
  await page.click('[data-manage="v1-song"]');
  await page.fill("#name",name);
  await page.click("#name-form .primary");
  await page.getByText(name,{exact:true}).first().waitFor();
}
async function sync(page,result="success") {
  await go(page,"cloud");
  await page.click("#sync-now");
  await page.waitForSelector('.cloud-banner[data-state="'+result+'"]');
}
async function evictLocalMedia(page) {
  await page.evaluate(dbName=>new Promise((resolve,reject)=>{
    const request=indexedDB.deleteDatabase(dbName);
    request.onsuccess=()=>resolve();
    request.onblocked=()=>reject(new Error("Media database still open."));
    request.onerror=()=>reject(request.error);
  }),aliceDb);
}
async function replaceLocalFile(page,bytes) {
  await page.evaluate(({dbName,id,bytes})=>new Promise((resolve,reject)=>{
    const request=indexedDB.open(dbName);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction("files","readwrite");
      tx.objectStore("files").put(new Blob([new Uint8Array(bytes)],{type:"audio/wav"}),id);
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  }),{dbName:aliceDb,id:saved,bytes:[...bytes]});
}
async function reviewRecording(page,id) {
  await go(page,"studio");
  await page.click('[href="#take/'+id+'"]');
  assert.deepEqual(await download(page,"#take-export"),wav);
  if(id===journal) {
    await page.getByText(/Recording ended early/).waitFor();
  } else {
    await page.locator("audio").evaluate(media=>media.play());
    await page.waitForFunction(()=>document.querySelector("audio").currentTime>0);
    await page.click("#take-retake");
    await page.getByText(/Your recording is still here/).waitFor();
    assert.deepEqual(await download(page,"#take-export"),wav);
  }
}

await run(async({browser,baseURL})=>{
  const state=service(baseURL), contexts=[];
  async function device(){
    const context=await browser.newContext({reducedMotion:"reduce",serviceWorkers:"block"});
    contexts.push(context);
    await context.route("**/*",state.route);
    await context.addInitScript(fakeIdentityProvider);
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    page.on("pageerror",e=>state.errors.push(e.message));
    await page.goto(baseURL+"#studio");
    await page.waitForSelector('[data-page="studio"]');
    return page;
  }
  try {
    const first=await device();
    await seedGuest(first);
    await first.getByText("Archive <song>",{exact:true}).waitFor();
    assert.equal((await download(first,'[data-action="export-recovery"]')).toString(),JSON.stringify(guest));
    await first.click('[data-open="v1-song"]');
    assert.equal(await first.inputValue("#tone"),settings.tone);
    assert.equal(await first.inputValue("#rate"),String(settings.rate));
    await rename(first,"Earlier take settings");
    const renamed={...custom,name:"Earlier take settings"};
    const original=await local(first,guestKey);
    assert.deepEqual(JSON.parse(original),{...guest,versions:[unavailable,renamed]});
    await reviewRecording(first,journal);
    await reviewRecording(first,saved);
    assert.deepEqual(await first.evaluate(async ([id,saved])=>{
      const {mediaFor}=await import("./assets/lab/take-store.js");
      const media=mediaFor(), existing=await media.getTake(saved);
      const results=await Promise.allSettled([
        media.createDraft({id,title:"New take"}),
        media.mergeTakes([{...existing,id}])
      ]);
      return results.map(result=>result.reason?.code);
    },[orphan,saved]),["conflict","conflict"]);
    await login(first,"alice",true);
    assert.equal(await local(first,aliceKey),null);
    assert.equal(state.ops.length,0);
    await first.click("#import-guest");
    assert.equal(await first.isChecked("#include-takes"),false);
    await first.check("#include-takes");
    await first.check("#include-profile");
    await first.click("#import-confirm");
    await first.waitForSelector('.cloud-banner[data-state="success"]');
    const imported=await local(first,aliceKey);
    await first.click("#import-guest");
    await first.check("#include-takes");
    await first.click("#import-confirm");
    await first.waitForSelector('.cloud-banner[data-state="warning"]');
    assert.equal(await local(first,aliceKey),imported);
    assert.equal(await local(first,guestKey),original);
    assert.equal(state.ops.length,0);
    await go(first,"messages");
    await first.fill("#note","Account note");
    await sync(first);
    const uploaded=state.snapshots.get(alice);
    assert.equal(uploaded.revision,1);
    assert.deepEqual(uploaded.data.library,{versions:[renamed],recent:[custom],bookmarks:["sunroom"],
      history:[],profile:guest.profile,freeTone:guest.freeTone});
    assert.deepEqual(uploaded.data.takes.map(t=>t.id),[saved]);
    assert.deepEqual(uploaded.data.takes[0].session,session);
    const [file]=state.files.keys();
    assert.deepEqual(state.files.get(file),wav);
    assert.equal(JSON.parse(await local(first,aliceKey)).draft,"Account note");

    // A fresh device must reject damaged bytes before committing anything.
    const second=await device();
    await login(second,"alice");
    state.files.set(file,Buffer.alloc(wav.length));
    await sync(second,"error");
    assert.equal(await local(second,aliceKey),null);
    state.files.set(file,wav);
    await sync(second);

    // Keep the v1 checkpoint and library while losing only the media database.
    const initialCheckpoint=await local(second,checkpoint);
    await evictLocalMedia(second);
    await sync(second,"warning");
    assert.match(await second.innerText("#sheet"),/missing on this device/);
    assert.match(await second.innerText("#sheet"),/removes it from My Studio/);
    await second.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.equal(await local(second,checkpoint),initialCheckpoint);
    assert.equal(state.snapshots.get(alice),uploaded);
    assert.deepEqual(state.files.get(file),wav);
    await sync(second,"warning");
    await second.click("#resolve-cloud");
    await second.waitForSelector('.cloud-banner[data-state="success"]');
    await reviewRecording(second,saved);

    // The old hash is an expectation, not a substitute for re-reading local bytes.
    const restoredCheckpoint=await local(second,checkpoint);
    await replaceLocalFile(second,Buffer.alloc(wav.length));
    await sync(second,"error");
    assert.match(await second.innerText("#cloud-result"),/missing or damaged/);
    assert.equal(await local(second,checkpoint),restoredCheckpoint);
    assert.deepEqual(state.files.get(file),wav);
    await replaceLocalFile(second,wav);

    // Explicitly remove the reference on one client. Keep the object through
    // repeated syncs, then restore the reference from the other client.
    await evictLocalMedia(second);
    await sync(second,"warning");
    await second.click("#resolve-local");
    await second.getByText(/Cloud file deletion is paused/).waitFor();
    assert.deepEqual(state.snapshots.get(alice).data.takes,[]);
    assert.deepEqual(JSON.parse(await local(second,checkpoint)).pending,[saved]);
    await sync(second,"warning");
    assert.deepEqual(JSON.parse(await local(second,checkpoint)).pending,[saved]);
    assert.deepEqual(state.files.get(file),wav);
    await sync(first,"warning");
    assert.match(await first.innerText("#sheet"),/missing in cloud/);
    await first.getByRole("button",{name:"Cancel",exact:true}).click();
    await reviewRecording(first,saved);
    await sync(first,"warning");
    await first.click("#resolve-local");
    await first.waitForSelector('.cloud-banner[data-state="success"]');
    assert.deepEqual(state.snapshots.get(alice).data.takes.map(t=>t.id),[saved]);
    await sync(second);
    assert.deepEqual(JSON.parse(await local(second,checkpoint)).pending,[]);
    assert.equal(state.ops.some(([,method])=>method==="DELETE"),false);
    await reviewRecording(second,saved);
    await rename(second,"Tablet");
    await sync(second);
    await rename(first,"Laptop");
    await sync(first,"warning");
    await first.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.equal(state.snapshots.get(alice).data.library.versions[0].name,"Tablet");
    assert.equal(JSON.parse(await local(first,aliceKey)).versions[0].name,"Laptop");
    // The user approved a version choice only. Losing media while the dialog
    // is open must not silently broaden it into a recording deletion.
    await sync(first,"warning");
    await evictLocalMedia(first);
    await first.click("#resolve-local");
    await first.waitForSelector('.cloud-banner[data-state="error"]');
    assert.deepEqual(state.snapshots.get(alice).data.takes.map(t=>t.id),[saved]);
    assert.equal(state.snapshots.get(alice).data.library.versions[0].name,"Tablet");
    await sync(first,"warning");
    await first.click("#resolve-cloud");
    await first.waitForSelector('.cloud-banner[data-state="success"]');
    assert.equal(JSON.parse(await local(first,aliceKey)).versions[0].name,"Tablet");

    const current=state.snapshots.get(alice);
    const safe=await local(first,aliceKey);
    const incompatible=JSON.stringify({...JSON.parse(safe),versions:[renamed,unavailable]});
    const requests=state.ops.length;
    await first.evaluate(([key,raw])=>localStorage.setItem(key,raw),[aliceKey,incompatible]);
    await sync(first,"error");
    assert.equal(await local(first,aliceKey),incompatible);
    assert.equal(state.ops.length,requests);
    await first.evaluate(([key,raw])=>localStorage.setItem(key,raw),[aliceKey,safe]);
    current.data.library.versions.push(unavailable);
    await sync(first,"error");
    current.data.library.versions.pop();
    current.data.takes[0].session.extension="new setting";
    await sync(first,"error");
    delete current.data.takes[0].session.extension;
    assert.equal(await local(first,aliceKey),safe);
    assert.equal(state.snapshots.get(alice),current);
    // Even a stale import that races at transaction time may not replace a file.
    assert.equal(await first.evaluate(async ([id,owner])=>{
      const {getTake,mediaFor}=await import("./assets/lab/take-store.js");
      const existing=await getTake(id);
      try {
        await mediaFor(owner).mergeTakes([{...existing,blob:new Blob([new Uint8Array(existing.bytes)])}]);
      } catch (error) { return error.code; }
    },[saved,alice]),"conflict");
    await reviewRecording(first,saved);

    // Hold an account read through logout. New owners must never receive it.
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    state.waitForRead=()=>gate;
    await go(first,"cloud");
    const pending=first.waitForRequest(/\/rest\/v1\/studio_snapshots/);
    await first.click("#sync-now");
    await pending;
    await logout(first);
    await login(first,"bob");
    state.waitForRead=null;
    release();
    assert.equal(await local(first,guestKey+"."+bob),null);
    await sync(first);
    assert.deepEqual(state.snapshots.get(bob).data.library.versions,[]);
    assert.deepEqual(state.snapshots.get(bob).data.takes,[]);
    await logout(first);
    assert.equal(await local(first,aliceKey),safe);
    assert.equal(await local(first,guestKey),original);
    await reviewRecording(first,journal);

    await go(first,"explore");
    await first.evaluate(key=>{
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v) {
        if(k===key) throw new DOMException("Full","QuotaExceededError");
        return set.call(this,k,v);
      };
    },guestKey);
    await first.locator("[data-bookmark]").first().click();
    await first.getByText(/Changes will last only in this tab/).waitFor();
    assert.equal(await local(first,guestKey),original);
    await first.reload();
    const corrupt='{"versions":[';
    await first.evaluate(([key,raw])=>localStorage.setItem(key,raw),[guestKey,corrupt]);
    await first.goto(baseURL+"#explore");
    await first.reload();
    await first.locator("[data-bookmark]").first().click();
    assert.equal(await local(first,guestKey),corrupt);
    await go(first,"studio");
    assert.equal((await download(first,'[data-action="export-recovery"]')).toString(),corrupt);
    assert.deepEqual(state.errors,[]);
    console.log("PASS  v1 Studio recovery, WAV and journal export, mocked email login, explicit guest import, two-device sync, media loss review and recovery, digest checks, owner isolation and logout");
  } finally { await Promise.all(contexts.map(ctx=>ctx.close())); }
});
