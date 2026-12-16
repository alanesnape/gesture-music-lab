import { authEnabled, currentSession, signOut, showSignIn } from "./auth.js";
import { config } from "./config.js";
import { createCloud } from "./cloud.js";
import { syncStudio } from "./sync.js";
import { mediaFor } from "./take-store.js";
import { readLibrary, escapeHTML as esc, storageKey, tones } from "./library.js";
import { icon } from "./icons.js";

export function sidebar(account) {
  const label=account?account.email.split("@")[0]:authEnabled()?"Sign In":"Guest";
  return `<button data-action="preferences" aria-label="${account?"Account settings":authEnabled()?"Sign in or open guest settings":"Guest settings"}"><span class="avatar">${icon("UserRound",21)}</span>
    <span class="guest"><b>${esc(label)}</b><small>${account?"Private Studio":authEnabled()?"Guest mode":"On this device"}</small></span>${icon("Settings",19)}</button>`;
}

export function accountSettings({account,dialog,sheet,freeTone,chooseTone,notify,select}) {
  const $=s=>sheet.querySelector(s);
  dialog(account?"Account":"Guest Settings",`<p class="muted account-copy">${account ? esc(account.email)+" · Use Sync Studio to transfer changes between devices." :
    "Your music stays in this browser. Anyone using this browser profile can open guest recordings."}</p>
    ${!account && authEnabled()?'<button class="btn primary account-sign" id="sign-in">Sign In</button>':""}
    <a class="settings-link" href="#profile" data-action="close">${icon("AudioLines")}Music Profile${icon("ChevronRight",17)}</a>
    ${account?`<a class="settings-link" href="#cloud" data-action="close">${icon("Monitor")}Sync Studio${icon("ChevronRight",17)}</a>`:""}
    <label class="rule">Free Play sound${select("Free Play sound","preferred-tone",Object.entries(chooseTone.tones),freeTone)}</label>
    <div class="actions"><button class="btn primary" id="prefs-save">Done</button><a class="link" href="#studio" data-action="close">My Studio</a>
      ${account?'<button class="link danger" id="sign-out">Sign Out</button>':""}</div>`);
  $("#prefs-save").onclick=()=>{chooseTone.save($("#preferred-tone").value);sheet.close();};
  if($("#sign-in")) $("#sign-in").onclick=()=>{sheet.close();showSignIn();};
  if($("#sign-out")) $("#sign-out").onclick=async event=>{
    const button=event.currentTarget;button.disabled=true;
    try {await signOut();}
    catch {button.disabled=false;sheet.close();notify("Sign-out failed. Check the connection and try again.");}
  };
}

// A missing guest profile and the default Free Play sound do not represent
// explicit choices. Neither should clear an existing account preference.
export function guestPreferenceChanges(guest) {
  const changes={};
  if (guest.profile) changes.profile=guest.profile;
  if (guest.freeTone!=="warmSynth" && Object.hasOwn(tones,guest.freeTone)) changes.freeTone=guest.freeTone;
  return changes;
}

function mergeItems(current,incoming) {
  const seen=new Set(current.map(i=>i.uid));
  return [...current,...incoming.filter(i=>!seen.has(i.uid))].sort((a,b)=>b.savedAt-a.savedAt);
}
function when(n) {
  return new Date(n).toLocaleString("en",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
}
export async function cloudView(host,{account,key,signal,dialog,sheet,refresh}) {
  const $=s=>host.querySelector(s);
  const media=mediaFor(account.id), guestMedia=mediaFor();
  host.innerHTML=`<div class="back"><a class="link" href="#studio">${icon("ChevronLeft",18)}My Studio</a></div>
    <header class="top"><h1>Sync Studio</h1></header>
    <p class="local account-copy">Signed in as ${esc(account.email)}</p>
    <div class="sync-grid">
    <section class="panel"><h2>Private cloud</h2><p>Sync your music preferences, versions, saved templates, recent practice, recordings and finished drafts with this account. Message drafts stay here.</p>
      <b id="sync-state"></b><div class="actions"><button class="btn primary" id="sync-now">${icon("RotateCcw",18)}Sync Now</button>
      <a class="link" href="#studio">My Studio</a></div><p class="muted">Sync from each device to send and receive changes, including deletions.</p></section>
    <section class="panel"><h2>Guest music</h2><p>Your guest library is separate. Copy it to this account only if it belongs to you. The guest originals will remain on this device.</p>
      <b id="guest-count">Checking this browser…</b>
      <div class="actions"><button class="btn" id="import-guest" hidden>${icon("LibraryBig",18)}Copy Guest Music</button>
      <button class="link" id="skip-guest" hidden>Keep Separate</button></div></section></div>
    <p id="cloud-result" role="status" aria-live="polite"></p>`;
  const result=$("#cloud-result");
  const accountId=account.id;
  const freshToken=async()=>{
    const session=await currentSession();
    if(!session || session.user.id!==accountId || signal.aborted) throw new Error("Sign in again to sync.");
    return session.access_token;
  };
  const cloud=createCloud({...config,token:freshToken,userId:accountId,signal});
  function lastSync() {
    try {
      const latest=JSON.parse(localStorage.getItem(key+".sync.v1"));
      if(latest?.owner===accountId && latest.syncedAt) return "Last synced "+when(latest.syncedAt);
    } catch {}
    return "Not yet synced on this device";
  }
  $("#sync-state").textContent=lastSync();
  let busy=false;
  function lock(active) {
    busy=active;
    for(const b of host.querySelectorAll("button")) b.disabled=active;
  }
  async function sync(resolve,expectedRevision) {
    if (busy || signal.aborted) return;
    lock(true);result.textContent="Syncing your private Studio…";
    try {
      const r=await syncStudio({cloud,userId:accountId,key,media,signal,resolve,expectedRevision});
      if(signal.aborted) return;
      refresh();$("#sync-state").textContent=lastSync();
      result.textContent=`Synced. ${r.uploaded} recordings uploaded · ${r.downloaded} downloaded.`+
        (r.pending?" Some unused files couldn’t be removed. Sync again to retry.":"");
    } catch(e) {
      if(signal.aborted) return;
      if (e.code==="conflict" && e.conflicts?.length) {
        result.textContent="Sync paused for review.";
        dialog("Review changes",`<p>Both copies changed. Choose which edits to keep for the following items. Other changes will be combined.</p>
          <p class="muted conflict-copy">${e.conflicts.map(esc).join(" · ")}</p><div class="actions">
          <button id="resolve-local" class="btn">Keep This Device</button><button class="btn" id="resolve-cloud">Use Cloud</button>
          <button data-action="close" class="link">Cancel</button></div>`);
        for(const side of ["local","cloud"]) sheet.querySelector("#resolve-"+side).onclick=()=>{
          sheet.close();sync(side,e.revision);
        };
      } else result.textContent=e.code && typeof e.code==="string" ? e.message : "Couldn’t sync. Keep your local copy and try again.";
    } finally {if(!signal.aborted) lock(false);}
  }
  $("#sync-now").onclick=()=>sync();
  const copy=$("#import-guest"), skip=$("#skip-guest"), counts=$("#guest-count");
  let rows;
  try {rows=(await guestMedia.listTakes()).filter(t=>t.complete);}
  catch {counts.textContent="Allow browser storage to access guest music.";return;}
  if(signal.aborted) return;
  const guest=readLibrary(storageKey);
  const music=guest.versions.length+guest.bookmarks.length+guest.history.length+guest.recent.length;
  const changes=guestPreferenceChanges(guest);
  const fields=[];
  if(changes.profile) fields.push("Music Profile (voice range and playing preferences)");
  if(changes.freeTone) fields.push("Free Play sound ("+tones[changes.freeTone]+")");
  if(!music && !rows.length && !fields.length) {
    counts.textContent="No guest music on this device.";return;
  }
  counts.textContent=`${music} library items · ${rows.length} recordings and drafts${changes.profile?" · Music Profile":""}${changes.freeTone?" · Free Play sound":""}`;
  copy.hidden=skip.hidden=false;
  skip.onclick=()=>{location.hash="studio";};
  copy.onclick=()=>{
    dialog("Copy guest music?",`<p>Copy the guest library to ${esc(account.email)} on this device. Your guest originals will stay here. Use Sync Now afterwards to upload.</p>
      <div class="import-choices">
      ${music?'<label><input id="include-music" type="checkbox" checked> Templates, versions and practice</label>':""}
      ${rows.length?'<label><input id="include-takes" type="checkbox"> Recordings and finished drafts</label>':""}
      ${fields.length?`<label><input id="include-profile" type="checkbox"> Replace this account’s ${esc(fields.join(" and "))} with guest settings.</label>`:""}
      </div><div class="actions"><button class="btn primary" id="import-confirm">Copy Selected</button>
      <button data-action="close" class="link">Cancel</button></div>`);
    const checked=id=>sheet.querySelector("#include-"+id)?.checked;
    const confirm=sheet.querySelector("#import-confirm");
    const state=()=>{confirm.disabled=!sheet.querySelector("input:checked");};state();
    for(const checkbox of sheet.querySelectorAll("input")) checkbox.onchange=state;
    confirm.onclick=async()=>{
      if(busy || signal.aborted) return;
      const takes=checked("takes"), music=checked("music"), prefs=checked("profile");
      sheet.close();lock(true);result.textContent="Copying guest music…";
      try {
        if(takes) {
          const current=await media.listTakes(), seen=new Set(current.map(t=>t.id));
          const additions=[];
          for(const row of rows) {
            if(seen.has(row.id)) continue;
            const t=await guestMedia.getTake(row.id);
            if(!t?.complete || !t.blob?.size) throw Error();
            additions.push(t);
          }
          if(signal.aborted) return;
          await media.mergeTakes(additions,[],current);
        }
        if(signal.aborted) return;
        const next=readLibrary(key);
        if(music) {
          for(const k of ["versions","recent","history"]) next[k]=mergeItems(next[k],guest[k]);
          next.bookmarks=[...new Set([...next.bookmarks,...guest.bookmarks])];
        }
        if(prefs) Object.assign(next,changes);
        localStorage.setItem(key,JSON.stringify(next));
        refresh();
        result.textContent="Copied to this account on this device. Select Sync Now to upload.";
      } catch {result.textContent="Couldn’t copy every item. Your guest originals are still here. Check browser storage and retry.";}
      finally {if(!signal.aborted) lock(false);}
    };
  };
}
