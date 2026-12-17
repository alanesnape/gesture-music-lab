// Explicit, per-account three-way sync. Browser credentials, chat drafts and
// incomplete media never enter the wire format. There is no guest fallback.
import { normalizeLibrary, storageKey, tones } from "./library.js";
import { speeds } from "./preferences.js";

const validId = id => typeof id==="string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const object = x => x && typeof x==="object" && !Array.isArray(x);
const equal = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const positive = x => Number.isFinite(x) && x>0;
const mime = s => s?.split?.(";")[0].toLowerCase();
function fail(code,extra={}) {
  const text = {
    auth:"The active account changed. Open your Studio again.",
    invalid:"This Studio contains incompatible data. Keep your copies and check for an app update.",
    conflict:"This Studio changed. Review both copies before syncing again.",
    missing:"A recording is missing or damaged. Your original files have not been replaced.",
    limit:"Your browser couldn’t store the sync details. Free some space and try again."
  };
  throw Object.assign(new Error(text[code]),{code,...extra});
}
function parse(raw) {
  try { return raw===null ? null : JSON.parse(raw); }
  catch { fail("invalid"); }
}
function save(storage,key,value) {
  try { storage.setItem(key,JSON.stringify(value)); }
  catch { fail("limit"); }
}
// Reject unknown formats or dropped rows, rather than treating corruption as a deletion.
function cleanLibrary(input,full=false) {
  if (full && (!object(input) || !["bookmarks","versions","recent","history","profile","freeTone"]
    .every(k=>Object.hasOwn(input,k) && (k==="profile" || input[k]!=null)))) fail("invalid");
  const {draft,attachment,...library} = normalizeLibrary(input);
  if (input!=null) {
    if (!object(input) || (input.profile!=null && !library.profile) ||
        (input.freeTone!=null && input.freeTone!==library.freeTone)) fail("invalid");
    for (const name of ["bookmarks","versions","history","recent"]) {
      const rows = input[name] ?? [];
      if (!Array.isArray(rows) || library[name].length!==rows.length ||
          new Set(rows.map(row=>name==="bookmarks"?row:row.uid)).size!==rows.length) fail("invalid");
    }
  }
  return library;
}

const modes = ["audio","camera","starfield"];
const ratios = ["16:9","1:1","9:16"];
function sessionFor(value) {
  if (value==null) return null;
  const {free,songId,chords,settings,tone,key,guideMode,record}=value;
  if (typeof free!=="boolean" || !Object.hasOwn(tones,tone) || !/^[A-G]b?$/.test(key) ||
      !["free","self","guided"].includes(guideMode) || !modes.includes(record?.mode) ||
      !ratios.includes(record.aspect) ||
      ![record.musicGain,record.vocalGain].every(x=>Number.isFinite(x) && x>=0 && x<=1.5)) fail("invalid");
  const result = {free,songId:null,chords:"",tone,key,guideMode,settings:null,
    record:{mode:record.mode,aspect:record.aspect,musicGain:record.musicGain,vocalGain:record.vocalGain}};
  if (!free) {
    if (typeof songId!=="string" || !/^[a-z0-9-]{1,100}$/.test(songId) ||
        typeof chords!=="string" || chords.length>4096 || !object(settings)) fail("invalid");
    const {shift,tone,octave,rate,simplify,optimize}=settings;
    if (!Number.isInteger(shift) || Math.abs(shift)>12 || !Object.hasOwn(tones,tone) ||
        ![-1,0,1].includes(octave) || !speeds.includes(rate) || typeof simplify!=="boolean" ||
        typeof optimize!=="boolean") fail("invalid");
    Object.assign(result,{songId,chords,settings:{shift,tone,octave,rate,simplify,optimize}});
    if(value.rhythm===true && songId!=="custom" && record.mode==="starfield"){
      Object.assign(result,{rhythm:true,level:value.level==="melody"?"melody":"beat",
        speed:speeds.includes(value.speed)?value.speed:1,metronome:value.metronome!==false});
    }
  }
  return result;
}
function cleanTake(t) {
  if (!object(t) || !validId(t.id) || !positive(t.bytes) || !Number.isSafeInteger(t.bytes) ||
      typeof t.title!=="string" || !t.title.trim() || t.title.length>100 ||
      !positive(t.createdAt) || !Number.isFinite(t.durationMs) || t.durationMs<0 ||
      !modes.includes(t.mode) || !["draft","saved"].includes(t.status) ||
      (t.mode!=="audio" && !ratios.includes(t.aspect)) || typeof t.mime!=="string" ||
      t.mime.length>200 || !/^(?:audio\/(?:webm|mp4|ogg|wav|x-wav|mpeg)|video\/(?:webm|mp4|quicktime))(?:;[ -~]*)?$/i.test(t.mime) ||
      (t.mode==="audio")!==mime(t.mime).startsWith("audio/") || t.complete===false ||
      (t.sha256!=null && !/^[0-9a-f]{64}$/.test(t.sha256))) fail("invalid");
  return {id:t.id,title:t.title,status:t.status,mode:t.mode,aspect:ratios.includes(t.aspect)?t.aspect:"16:9",
    createdAt:t.createdAt,durationMs:t.durationMs,bytes:t.bytes,mime:t.mime,interrupted:!!t.interrupted,silent:!!t.silent,
    session:sessionFor(t.session),sha256:t.sha256??null};
}
function contents(data) {
  if (!data) return {library:cleanLibrary(null),takes:[]};
  if (data.schema!==1 || !object(data.library) || !Array.isArray(data.takes) ||
      !Number.isFinite(data.updatedAt)) fail("invalid");
  const takes = data.takes.map(cleanTake);
  if (takes.length!==new Set(takes.map(t=>t.id)).size) fail("invalid");
  return {library:cleanLibrary(data.library,true),takes};
}
const byId = rows => new Map(rows.map(t=>[t.id,t]));
async function digest(blob) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer()));
  return Array.from(bytes,n=>n.toString(16).padStart(2,"0")).join("");
}
async function verify(t,blob) {
  if (!(blob instanceof Blob) || blob.size!==t.bytes || mime(blob.type)!==mime(t.mime)) fail("missing");
  const hash = await digest(blob);
  if (t.sha256 && t.sha256!==hash) fail("missing");
  t.sha256=hash;
}

// An absent recording may mean the browser evicted its database. Never
// propagate the absence of a previously synced take without review.
async function merge(base,local,remote,resolve,revision,review) {
  const conflicts = [], missing = [];
  function pick(label,b,l,r,absent=false) {
    if (!absent) {
      if (equal(l,r) || equal(b,r)) return l;
      if (equal(b,l)) return r;
    }
    if (resolve==="cloud") return r;
    if (resolve!=="local") conflicts.push(label);
    return l;
  }
  function rows(groups,id,label,recordings=false) {
    const [b,l,r] = groups.map(list=>new Map(list.map(item=>[id(item),item])));
    const out = [];
    for (const key of new Set([...l.keys(),...r.keys()])) {
      const x=b.get(key), y=l.get(key), z=r.get(key);
      const name = label+" · "+(y?.name || z?.name || y?.title || z?.title || key);
      const absent = recordings && b.has(key) && l.has(key)!==r.has(key);
      if (absent) missing.push({id:key,side:y?"cloud":"local"});
      const note = absent ? (y?" · missing in cloud":" · missing on this device") : "";
      const result = pick(name+note,x,y,z,absent);
      if (result!==undefined) out.push(result);
    }
    return out;
  }
  const libs = [base.library,local.library,remote.library];
  const latest = (a,b)=>b.savedAt-a.savedAt || a.uid.localeCompare(b.uid);
  const items = (name,label)=>rows(libs.map(lib=>lib[name]),item=>item.uid,label).sort(latest);
  const seen = new Set();
  const recent = items("recent","Recently opened").filter(r=>{
    const id=r.id+"/"+r.chords;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  }).slice(0,8);
  const library = {
    bookmarks:rows(libs.map(lib=>lib.bookmarks),id=>id,"Bookmark").sort(),
    versions:items("versions","Arrangement"),recent,
    freeTone:pick("Free Play sound",...libs.map(lib=>lib.freeTone)),
    profile:pick("Music Profile",...libs.map(lib=>lib.profile)),
    history:items("history","Arrangement history")
  };
  const takes = rows([base.takes,local.takes,remote.takes],t=>t.id,"Recording",true)
    .sort((a,b)=>b.createdAt-a.createdAt || a.id.localeCompare(b.id));
  if (conflicts.length) fail("conflict",{conflicts,revision,missing,review:await review()});
  return {library,takes};
}

export async function syncStudio({cloud,userId,key,media,signal,resolve,expectedRevision,expectedReview,storage=localStorage}) {
  if (!validId(userId) || key!==storageKey+"."+userId) fail("auth");
  const checkpoint = key+".sync.v1";
  const raw = storage.getItem(key);
  let saved = storage.getItem(checkpoint);
  const state = parse(saved);
  if (saved!==null && (!object(state) || state.owner!==userId || !Number.isSafeInteger(state.revision) || state.revision<1 ||
      !Array.isArray(state.pending) || !state.pending.every(validId) || !state.data)) fail("invalid");
  function check() {
    if (signal?.aborted) fail("auth");
    if (raw!==storage.getItem(key) || saved!==storage.getItem(checkpoint)) fail("conflict");
  }
  check();
  const localInput = parse(raw);
  const {draft,attachment} = normalizeLibrary(localInput);
  if (raw!==null && !object(localInput)) fail("invalid");
  const local = {library:cleanLibrary(localInput,raw!==null && !!state),takes:[]};
  const source = await media.listTakes();
  const incomplete = new Set(source.filter(t=>!t.complete).map(t=>t.id));
  // The library and media database can be evicted separately.
  const base = contents(state?.data);
  if (raw===null) base.library=cleanLibrary(null);
  const prior = byId(base.takes);
  const current = await cloud.read();
  if (!Number.isSafeInteger(current.revision) || current.revision<0 || (current.revision===0)!==(current.data===null)) fail("invalid");
  if (current.revision<(state?.revision||0) ||
      (expectedRevision!==undefined && current.revision!==expectedRevision)) fail("conflict");
  const remote = contents(current.data);
  const online = byId(remote.takes);
  // The confirmation applies only to the exact snapshots the user reviewed.
  // A second tab can change either local store without changing the cloud revision.
  const review = () => digest(new Blob([JSON.stringify([key,raw,saved,source,current])]));
  if (resolve!==undefined && (!["local","cloud"].includes(resolve) ||
      expectedRevision!==current.revision || !expectedReview || expectedReview!==await review())) fail("conflict");
  check();
  for (const row of source) {
    check();
    if (!row.complete) {
      if (online.has(row.id) || prior.has(row.id)) fail("conflict");
      continue;
    }
    const t = cleanTake(row);
    const old = prior.get(t.id);
    if (old && (old.bytes!==t.bytes || mime(old.mime)!==mime(t.mime))) fail("missing");
    // A previous digest is an expectation, not evidence the bytes still exist.
    if (old?.sha256) t.sha256 = old.sha256;
    await verify(t,(await media.getTake(t.id))?.blob);
    const other = online.get(t.id);
    if (other) {
      if (!other.sha256 || !cloud.probe) await verify(other,await cloud.download(t.id));
      else await cloud.probe(t.id,other);
      if (other.sha256!==t.sha256) fail("missing");
    }
    local.takes.push(t);
  }
  const localById = byId(local.takes);
  const merged = await merge(base,local,remote,resolve,current.revision,review);
  const keep = byId(merged.takes);
  const additions = [], uploads = [];
  let downloaded = 0;
  for (const t of merged.takes) {
    check();
    if (incomplete.has(t.id)) fail("conflict");
    const here = localById.get(t.id);
    if (!here) {
      const blob = await cloud.download(t.id);
      await verify(t,blob);
      const old = prior.get(t.id);
      if (old?.sha256 && old.sha256!==t.sha256) fail("missing");
      additions.push({...t,blob:blob.slice(0,blob.size,t.mime)});
      downloaded++;
    } else if (!equal(t,here)) additions.push(t);
    if (!online.has(t.id)) uploads.push(t);
  }
  const removeIds = [...localById.keys()].filter(id=>prior.has(id) && !keep.has(id));
  const pending = new Set([...(state?.pending||[]),...prior.keys()].filter(id=>!keep.has(id)));
  for (const t of uploads) {
    check();
    const blob = (await media.getTake(t.id))?.blob;
    await verify(t,blob);
    await cloud.upload(t.id,blob);
  }
  check();
  if (!equal(await media.listTakes(),source)) fail("conflict");
  check();
  const changed = !current.data || !equal(merged,remote);
  const data = {schema:1,updatedAt:changed?Date.now():current.data.updatedAt,...merged};
  const {revision} = changed ? await cloud.write(current.revision,data) : current;
  check();
  // IndexedDB rechecks the original list inside its write transaction.
  if (additions.length || removeIds.length) await media.mergeTakes(additions,removeIds,source);
  check();
  const library = {...merged.library,draft,attachment};
  const syncedAt = Date.now();
  const next = {owner:userId,revision,data,syncedAt,pending:[...pending]};
  save(storage,key,library);
  save(storage,checkpoint,next);
  saved = JSON.stringify(next);
  // Never retry old pending deletes without a current, explicit decision.
  // Keep the IDs as a recovery record until restored or separately reviewed.
  const committed = JSON.stringify(library);
  let removed = 0;
  for (const id of next.pending) {
    if (!resolve || !prior.has(id) || localById.has(id)===online.has(id)) continue;
    if (signal?.aborted || storage.getItem(checkpoint)!==saved || storage.getItem(key)!==committed) break;
    try { await cloud.remove(id); pending.delete(id); removed++; } catch { /* retry later */ }
  }
  if (removed && storage.getItem(checkpoint)===saved) save(storage,checkpoint,{...next,pending:[...pending]});
  if (signal?.aborted) fail("auth");
  return {library,revision,uploaded:uploads.length,downloaded,removed,pending:pending.size,updatedAt:data.updatedAt,syncedAt};
}
