import { authEnabled, currentSession, signOut, showSignIn } from "./auth.js";
import { config } from "./config.js";
import { createCloud } from "./cloud.js";
import { syncStudio } from "./sync.js";
import { mediaFor } from "./take-store.js";
import { readLibrary, escapeHTML as esc, storageKey, tones } from "./library.js";
import { icon } from "./icons.js?v=studio-ui1";

export function sidebar(account) {
  const label=account?account.email.split("@")[0]:authEnabled()?"Sign In":"Guest";
  return `<button data-action="preferences" aria-label="${account?"Account settings":authEnabled()?"Sign in or open guest settings":"Guest settings"}"><span class="avatar ${account?"member":""}">${account?esc(Array.from(label)[0]?.toUpperCase() || "♪"):icon("UserRound",21)}</span>
    <span class="guest"><b>${esc(label)}</b><small>${account?"Private Studio":authEnabled()?"Guest mode":"On this device"}</small></span>${icon("Settings",19)}</button>`;
}

export function accountSettings({account,dialog,sheet,freeTone,chooseTone,notify,select}) {
  const $=s=>sheet.querySelector(s);
  dialog(account?"Account Settings":"Guest Settings",`<p class="muted account-copy">${account ? esc(account.email)+" · Use Sync Studio to transfer changes between devices." :
    "Your music stays in this browser. Anyone using this browser profile can open guest recordings."}</p>
    ${!account && authEnabled()?'<button class="btn primary account-sign" id="sign-in">Sign In</button>':""}
    <a class="settings-link" href="#profile" data-action="close">${icon("AudioLines")}Music Preferences${icon("ChevronRight",17)}</a>
    ${account?`<a class="settings-link" href="#cloud" data-action="close">${icon("Cloud")}Cloud Sync${icon("ChevronRight",17)}</a>`:""}
    <label class="rule">Appearance${select("Appearance","appearance",[["auto","Automatic"],["light","Light"],["dark","Dark"]],document.documentElement.dataset.appearance)}</label>
    <label class="rule">Free Play sound${select("Free Play sound","preferred-tone",Object.entries(chooseTone.tones),freeTone)}</label>
    <button type="button" class="settings-link" data-action="import">${icon("Music2")}Open shared arrangement${icon("ChevronRight",17)}</button>
    <a class="settings-link" href="./credits.html" target="_blank" rel="noopener">${icon("CircleHelp")}About &amp; licenses${icon("ChevronRight",17)}</a>
    <details class="rule-help"><summary>Help</summary><p>Choose Play This, enable sound, then tap a chord or use your camera. Follow the next hand pose as the beat fills. Record a take and find it under My Studio → Recordings.</p></details>
    <div class="actions"><button class="btn primary" id="prefs-save">Done</button><a class="link" href="#studio" data-action="close">My Studio</a>
      ${account?'<button class="link danger" id="sign-out">Sign Out</button>':""}</div>`);
  $("#appearance").onchange=e=>{
    try{
      localStorage.setItem("gml.appearance",e.target.value);
      window.dispatchEvent(new Event("appearancechange"));
    }catch{
      e.target.value=document.documentElement.dataset.appearance;
      notify("Could not save your appearance preference.");
    }
  };
  $("#prefs-save").onclick=()=>{
    if($("#preferred-tone").value!==freeTone)chooseTone.save($("#preferred-tone").value);
    sheet.close();
  };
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
// The five cutouts echo the app mark. The illustration never encodes sync progress.
function cloudArt() {
  const lines=Array.from({length:35},(_,n)=>
    `<path d="M-10 ${140+n*2} C170 ${215-n*4} 223 ${-140+n*9} 389 ${155+n*1.6} S580 ${115-n*6} 810 ${85+n*3}"/>`).join("");
  return `<svg viewBox="0 0 760 300" fill="none" focusable="false">
    <defs>
      <linearGradient id="ribbon" x1="0" x2="1"><stop stop-color="#91ecff" stop-opacity="0"/><stop offset=".36" stop-color="#98ecff"/><stop offset=".75" stop-color="#ebdbff"/><stop offset="1" stop-color="#bddeff"/></linearGradient>
      <linearGradient id="mist" x2=".24" y2="1"><stop stop-color="white"/><stop offset="1" stop-color="#c3e4ff"/></linearGradient>
      <mask id="mark-cut"><rect width="760" height="300" fill="white"/>
        <path d="M466 140v12m15-23v34m15-48v62m15-48v34m15-23v12" stroke="black" stroke-linecap="round" stroke-width="8"/>
      </mask>
    </defs>
    <g stroke="url(#ribbon)" stroke-width="1.15" opacity=".54">${lines}</g>
    <path class="cloud-shape" mask="url(#mark-cut)" fill="url(#mist)" d="M443 205a46 46 0 0 1-3-92 61 61 0 0 1 116 6 43 43 0 0 1-4 86Z"/>
    </svg>`;
}
export async function cloudView(host,{account,key,signal,dialog,sheet,refresh}) {
  const $=s=>host.querySelector(s);
  const media=mediaFor(account.id), guestMedia=mediaFor();
  host.innerHTML=`<div class="studio-cloud">
    <div class="back"><a class="link" href="#studio">${icon("ChevronLeft",18)}My Studio</a></div>
    <header class="top"><h1>Sync Studio</h1></header>
    <section class="cloud-banner" aria-labelledby="cloud-title">
      <div class="cloud-art" aria-hidden="true">${cloudArt()}</div>
      <div class="cloud-copy">
        <h2 id="cloud-title">Private cloud</h2>
        <p class="account-copy">${esc(account.email)}</p>
        <div class="sync-line">
          <button class="btn" id="sync-now">${icon("RotateCcw",17)}<span>Sync Now</span></button>
          <span id="sync-state"></span>
        </div>
        <p id="cloud-result" role="status" aria-live="polite" aria-atomic="true"></p>
      </div>
    </section>
    <div class="cloud-options">
      <section class="cloud-row guest-files" aria-labelledby="guest-heading">
        <span class="option-symbol">${icon("LibraryBig",23)}</span>
        <div><h2 id="guest-heading">Guest music</h2>
          <p id="guest-count">Checking this browser…</p>
          <p id="guest-note" hidden>Copy only your own music. The originals stay in this browser.</p>
          <div class="actions"><button class="btn" id="import-guest" hidden>${icon("Plus",18)}Copy Guest Music</button>
          <button class="link" id="skip-guest" hidden>Keep Separate</button></div>
        </div>
      </section>
      <details class="sync-help"><summary class="cloud-row"><span class="option-symbol">${icon("Monitor",23)}</span>
        <span><strong>Sync across devices</strong><span>Use Sync Now on each device to share changes, including deletions.</span></span>
        ${icon("ChevronDown",20)}</summary>
        <div class="sync-details"><p>After making changes, sync here first. Then sign in to the same account on your other device and sync again.</p>
        <p>Private sync includes recordings, saved templates, basic versions, history and music preferences. Project drafts, new arrangement details, playback activity and private notes stay on this device.</p></div>
      </details>
    </div></div>`;
  const result=$("#cloud-result"), banner=$(".cloud-banner");
  function feedback(state,message) {
    banner.dataset.state=state;
    result.textContent=message;
  }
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
    $("#sync-now").setAttribute("aria-busy",String(active && banner.dataset.state==="syncing"));
    $("#sync-now span").textContent=active && banner.dataset.state==="syncing"?"Syncing…":"Sync Now";
    for(const b of host.querySelectorAll("button")) b.disabled=active;
  }
  async function sync(resolve,expectedRevision,expectedReview) {
    if (busy || signal.aborted) return;
    feedback("syncing","");lock(true);
    try {
      const r=await syncStudio({cloud,userId:accountId,key,media,signal,resolve,expectedRevision,expectedReview});
      if(signal.aborted) return;
      refresh();$("#sync-state").textContent=lastSync();
      const transfers=[r.uploaded && r.uploaded+" uploaded", r.downloaded && r.downloaded+" downloaded"].filter(Boolean);
      const message=transfers.length ? "Recordings · "+transfers.join(" · ")+".":"Sync complete. No recordings to transfer.";
      feedback(r.pending?"warning":"success",message+(r.pending?" Some removed files may remain in private cloud storage.":""));
    } catch(e) {
      if(signal.aborted) return;
      if (e.code==="conflict" && e.conflicts?.length) {
        feedback("warning","Sync paused for review.");
        const guidance=e.missing?.length
          ? "Your choice applies to all items below. Choose the side with the recording to restore it. Choosing the side where it’s missing removes it from My Studio on this device and in the cloud. Cancel keeps both copies unchanged."
          : "Both copies changed. Choose which edits to keep for the following items. Other changes will be combined.";
        dialog("Review changes",`<p>${guidance}</p>
          <p class="muted conflict-copy">${e.conflicts.map(esc).join("<br>")}</p><div class="actions">
          <button id="resolve-local" class="btn">Keep This Device</button><button class="btn" id="resolve-cloud">Use Cloud</button>
          <button data-action="close" class="link">Cancel</button></div>`);
        for(const side of ["local","cloud"]) sheet.querySelector("#resolve-"+side).onclick=()=>{
          sheet.close();sync(side,e.revision,e.review);
        };
      } else feedback("error",e.code && typeof e.code==="string" ? e.message : "Couldn’t sync. Keep your local copy and try again.");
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
  copy.hidden=skip.hidden=$("#guest-note").hidden=false;
  skip.onclick=()=>{location.hash="studio";};
  copy.onclick=()=>{
    dialog("Copy guest music?",`<p>Copy guest recordings, saved templates, basic versions and history to ${esc(account.email)} on this device. Your guest originals will stay here. Use Sync Now afterwards to upload.</p>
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
      sheet.close();lock(true);feedback("copying","Copying guest music…");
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
        feedback("success","Copied to this account on this device. Select Sync Now to upload.");
      } catch {feedback("error","Couldn’t copy every item. Your guest originals are still here. Check browser storage and retry.");}
      finally {if(!signal.aborted) lock(false);}
    };
  };
}
