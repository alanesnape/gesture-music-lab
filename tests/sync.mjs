// Pure merge tests. Each synthetic device and cloud lives only in this test.
import test from "node:test";
import assert from "node:assert/strict";
import {guestPreferenceChanges} from "../assets/lab/account.js";
import {syncStudio} from "../assets/lab/sync.js";
import {itemFor,initial,templateById,normalizeLibrary,storageKey} from "../assets/lab/library.js";
import {defaultProfile} from "../assets/lab/preferences.js";

const userId = crypto.randomUUID(), key = storageKey+"."+userId;
const version = (name="Take 1")=>{
  const song=templateById("blue-hour");
  return {...itemFor(song,initial(song)),name};
};
function take(title="My sound") {
  const blob = new Blob([new Uint8Array([1,7,2,6])],{type:"audio/webm;codecs=opus"});
  return {id:crypto.randomUUID(),title,blob,mime:blob.type,bytes:blob.size,complete:true,
    mode:"audio",aspect:"16:9",createdAt:Date.now(),status:"draft",durationMs:850,
    session:{free:true,key:"C",tone:"guitar",record:{mode:"audio",aspect:"16:9",musicGain:1,vocalGain:1},guideMode:"free"}};
}
function isolatedCloud() {
  const files = new Map();
  return {
    revision:0,data:null,files,
    async read(){return structuredClone({revision:this.revision,data:this.data});},
    async write(expected,data){
      if(expected!==this.revision) throw Object.assign(new Error("stale"),{code:"conflict"});
      this.data=structuredClone(data);
      return {revision:++this.revision};
    },
    async upload(id,blob){files.set(id,blob);},
    async download(id){return files.get(id);},
    async remove(id){assert(!this.data.takes.some(t=>t.id===id));files.delete(id);}
  };
}
function device(cloud) {
  const db = new Map(), kv = new Map();
  const storage = {getItem:k=>kv.get(k)??null,setItem:(k,v)=>kv.set(k,v)};
  const media = {
    async listTakes(){return [...db.values()].map(({blob,...row})=>({...row}));},
    async getTake(id){return db.get(id);},
    async mergeTakes(rows,deletes,check) {
      assert.deepEqual(check,await this.listTakes());
      for (const id of deletes) db.delete(id);
      for (const row of rows) db.set(row.id,{...db.get(row.id),...row,complete:true});
    }
  };
  const library = ()=>JSON.parse(storage.getItem(key)) || normalizeLibrary(null);
  const edit = patch=>storage.setItem(key,JSON.stringify({...library(),...patch}));
  const sync = extra=>syncStudio({cloud,key,userId,storage,media,...extra});
  return {db,storage,media,library,edit,sync};
}
test("two devices share private versions, preferences, saves, history and real Blob bytes",async()=>{
  const cloud=isolatedCloud(),a=device(cloud),b=device(cloud);
  const file=take(), interrupted={...take("partial"),complete:false};
  a.db.set(file.id,file);a.db.set(interrupted.id,interrupted);
  const v=version(),profile={...defaultProfile(),low:44,high:68};
  a.edit({versions:[v],history:[version()],bookmarks:["blue-hour"],profile,
    recent:[version()],freeTone:"cello",draft:"never sync this",attachment:"blue-hour"});
  a.storage.setItem(storageKey,JSON.stringify({versions:[version("guest only")]}));
  assert.equal((await a.sync()).uploaded,1);
  assert.equal(cloud.files.size,1);
  assert(!/never sync|guest only|attachment|partial/.test(JSON.stringify(cloud.data)));
  const result = await b.sync();
  assert.equal(result.downloaded,1);
  assert.equal(b.library().versions[0].uid,v.uid);
  assert.deepEqual(b.library().profile,profile);
  assert.equal(b.library().draft,"");
  assert.equal(b.library().history.length,1);
  assert.equal(b.library().recent.length,1);
  assert.equal(b.library().freeTone,"cello");
  assert.deepEqual(await b.db.get(file.id).blob.arrayBuffer(),await file.blob.arrayBuffer());
  assert.equal((await b.sync()).revision,1);
  b.db.get(file.id).title="Renamed";
  b.db.get(file.id).status="saved";
  b.edit({profile:null,bookmarks:[],versions:[]});
  await b.sync();
  const pulled = await a.sync();
  assert.equal(pulled.downloaded,0);
  assert.equal(pulled.revision,2);
  assert.equal(a.db.get(file.id).title,"Renamed");
  assert.equal(a.db.get(file.id).status,"saved");
  assert.equal(a.db.get(file.id).blob,file.blob);
  assert(a.db.has(interrupted.id));
  assert.deepEqual(a.library().bookmarks,[]);
  assert.equal(a.library().profile,null);
  assert.deepEqual(a.library().versions,[]);
  assert.equal(a.library().draft,"never sync this");
  assert.equal(a.library().attachment,"blue-hour");
});
test("nonoverlapping offline edits merge, conflict resolution keeps new items on both devices",async()=>{
  const cloud=isolatedCloud(),a=device(cloud),b=device(cloud);
  const v=version();
  a.edit({versions:[v]});await a.sync();await b.sync();
  a.edit({versions:[{...v,name:"A edited"},version("Only A")]});
  b.edit({versions:[{...v,name:"B edited"},version("Only B")]});
  await a.sync();
  await assert.rejects(b.sync(),e=>e.code==="conflict" && e.conflicts.length===1 && e.revision===2);
  assert.equal(b.library().versions[0].name,"B edited");
  assert.equal(cloud.revision,2);
  a.edit({bookmarks:["remember-me"]});await a.sync();
  await assert.rejects(b.sync({resolve:"cloud",expectedRevision:2}),{code:"conflict"});
  await b.sync({resolve:"local",expectedRevision:3});
  await a.sync();
  assert.deepEqual(a.library().bookmarks,["remember-me"]);
  assert.deepEqual(a.library().versions.map(v=>v.name).sort(),["B edited","Only A","Only B"]);
  a.edit({profile:{...defaultProfile(),tone:"cello"}});
  b.edit({profile:{...defaultProfile(),tone:"guitar"}});
  await a.sync();
  await assert.rejects(b.sync(),e=>e.conflicts[0]==="Music Profile");
  await b.sync({resolve:"cloud",expectedRevision:cloud.revision});
  assert.equal(b.library().profile.tone,"cello");
});
test("deletion propagates only from a synced id, retries cleanup and protects edits",async()=>{
  const cloud=isolatedCloud(),a=device(cloud),b=device(cloud);
  const file=take(),neverSeen=take("Local only");
  a.db.set(file.id,file);
  await a.sync();await b.sync();
  b.db.set(neverSeen.id,neverSeen);
  b.db.get(file.id).title="B edited";
  a.db.delete(file.id);
  const remove=cloud.remove;
  cloud.remove=async()=>{throw Error("offline");};
  assert.equal((await a.sync()).pending,1);
  assert(cloud.files.has(file.id));
  assert.equal(cloud.data.takes.length,0);
  await assert.rejects(b.sync(),e=>e.conflicts[0].includes("B edited"));
  assert(b.db.has(file.id));
  cloud.remove=remove;
  assert.equal((await a.sync()).pending,0);
  assert(!cloud.files.has(file.id));
  await b.sync({resolve:"cloud",expectedRevision:cloud.revision});
  assert(!b.db.has(file.id));
  assert(b.db.has(neverSeen.id));
  assert(cloud.files.has(neverSeen.id));
  await a.sync();
  assert(a.db.has(neverSeen.id));
});
test("bad download, stale writes, sign-out and modified local data never replace originals",async()=>{
  const cloud=isolatedCloud(),a=device(cloud),b=device(cloud);
  const file=take();
  a.db.set(file.id,file);
  a.edit({bookmarks:["blue-hour"]});await a.sync();
  cloud.files.set(file.id,new Blob(["oops"],{type:file.mime}));
  await assert.rejects(b.sync(),{code:"missing"});
  assert.equal(b.db.size,0);
  assert.equal(b.storage.getItem(key),null);
  cloud.files.set(file.id,file.blob);
  const get=cloud.download;
  cloud.download=async id=>{b.edit({draft:"parallel"});return get.call(cloud,id);};
  await assert.rejects(b.sync(),{code:"conflict"});
  assert.equal(b.db.size,0);
  assert.equal(b.library().draft,"parallel");
  cloud.download=get;
  await assert.rejects(b.sync({signal:AbortSignal.abort()}),{code:"auth"});
  await assert.rejects(b.sync({key:storageKey}),{code:"auth"});
  await assert.rejects(b.sync({userId:crypto.randomUUID()}),{code:"auth"});
  await b.sync();
  b.edit({freeTone:"cello"});
  const save=cloud.write;
  cloud.write=async (rev,data)=>{cloud.revision++;return save.call(cloud,rev,data);};
  await assert.rejects(b.sync(),{code:"conflict"});
  assert.equal(b.library().freeTone,"cello");
  assert.equal(cloud.data.library.freeTone,"warmSynth");
  for (const raw of ["corrupt","null","{}"]) {
    b.storage.setItem(key,raw);
    await assert.rejects(b.sync(),{code:"invalid"});
  }
  assert.equal(cloud.revision,2);
});
test("no silent drop on incompatible remote data, incomplete local take or divergent bytes",async()=>{
  const cloud=isolatedCloud(),a=device(cloud),b=device(cloud);
  const file=take();
  a.db.set(file.id,file);await a.sync();
  b.db.set(file.id,{...file,complete:false});
  await assert.rejects(b.sync(),{code:"conflict"});
  assert.equal(b.db.get(file.id).complete,false);
  b.db.set(file.id,{...file,blob:new Blob(["diff"],{type:file.mime})});
  await assert.rejects(b.sync(),{code:"missing"});
  cloud.data.library.versions=[{uid:"broken"}];
  await assert.rejects(a.sync(),{code:"invalid"});
  cloud.data.library={};
  await assert.rejects(a.sync(),{code:"invalid"});
  assert.equal(cloud.revision,1);
});

test("copying guest preferences preserves account fields missing from the guest library through the next sync",async()=>{
  const cloud=isolatedCloud(),a=device(cloud),b=device(cloud);
  const profile={...defaultProfile(),low:45,high:69,tone:"guitar"};
  const guestProfile={...defaultProfile(),low:49,high:72,tone:"warmSynth"};
  a.edit({profile,freeTone:"retroSynth"});
  await a.sync();await b.sync();
  const copy = guest=>a.edit(guestPreferenceChanges(normalizeLibrary(guest)));
  copy({freeTone:"cello"});
  await a.sync();await b.sync();
  assert.deepEqual(b.library().profile,profile);
  assert.equal(b.library().freeTone,"cello");
  copy({profile:guestProfile});
  await a.sync();await b.sync();
  assert.deepEqual(b.library().profile,guestProfile);
  assert.equal(b.library().freeTone,"cello");
  assert.deepEqual(guestPreferenceChanges(normalizeLibrary(null)),{});
  assert.deepEqual(guestPreferenceChanges(normalizeLibrary({profile,freeTone:"guitar"})),
    {profile,freeTone:"guitar"});
});
