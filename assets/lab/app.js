import {jamView,mountJam} from "./jam.js?v=beat2";
import {navigation, sheetMotion, pageMotion} from "./fluid.js?v=coda";
import { config } from "./config.js";
import { initAuth, currentSession } from "./auth.js";
import { sidebar, accountSettings, cloudView } from "./account.js?v=studio-ui1";
import { selectMediaOwner } from "./take-store.js";
import { musicProfile } from "./profile.js";
import { belongs, labels, changeFor, sameSettings, noteName, speeds } from "./preferences.js";
import { verifyProposal } from "./intent.js";
import { templates } from "./catalog.js";
import { arrange, customTemplate } from "./arrange.js?v=beat2";
import { createPreview } from "./preview.js?v=beat2";
import { mountStage } from "./stage.js?v=next1";
import { icon } from "./icons.js?v=studio-ui1";
import { mountRecording } from "./recording.js?v=next1";
import { mountTake, mountTakes, mountUnsaved } from "./takes.js?v=hold1";
import { tones, templateById, initial, chordText, signed, escapeHTML as esc, storageKey as guestKey,
  restoreSong, readLibrary, itemFor, matches } from "./library.js";

const $ = s => document.querySelector(s);
const main = $("#content"), sheet = $("#sheet"), notice = $("#notice");
const sections = [
  ["home","House","Home"], ["explore","Compass","Explore"], ["create","CirclePlus","Create"],
  ["studio","LibraryBig","My Studio"], ["messages","MessageCircle","Messages"]
];
const firstSong = templateById("blue-hour") || templates[0];
const defaults = () => ({query:"",style:"",level:""});
let session = await initAuth(next=>{
  if (next?.user.id===session?.user.id) {session=next;return;}
  // Start a clean runtime for each identity. Never relabel in-flight recordings,
  // audio, selected versions or transient data as belonging to the next user.
  routeLife.abort();dispose?.();player.stop();sheet.close();main.replaceChildren();
  history.replaceState(null,"",location.pathname+(next?"#cloud":"#studio"));
  location.reload();
});
const account=session?.user || null;
const storageKey=account ? guestKey+"."+account.id : guestKey;
const customKey=account ? "gml.chords."+account.id : "gml.chords";
selectMediaOwner(account?.id || "");
if(account && !location.hash) {
  try { if (!localStorage.getItem(storageKey+".sync.v1")) history.replaceState(null,"",location.pathname+"#cloud"); } catch {}
}
let tryProfile=null;
let collectionLayout="grid";
try { if(localStorage.getItem("gml.collection.view")==="list") collectionLayout="list"; } catch {}
let filters = defaults(), library = readLibrary(storageKey), song = firstSong, settings = initial(song), selected = 0;
let dispose, noticeTimer, customText = "", route = "", lastSection = "explore";
let lastEditor = "", unsaved = false, retake = null, unsavedTake = null;
let unmountList = null;
const player = createPreview(playState, notify);
let jamLife,updateJam;
function clearJam(){
  jamLife?.abort();jamLife=null;updateJam=null;
}
function bindJam(score,prefs){
  clearJam();
  jamLife=new AbortController();
  updateJam=mountJam(main.querySelector(".improv"),score,prefs,player,jamLife.signal);
}

function notify(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 3300);
}
function persist(success) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(library));
    unsaved = false;
    if (success) notify(success);
    return true;
  } catch {
    unsaved = true;
    notify("Storage unavailable. Changes will last only in this tab.");
    return false;
  }
}
function go(next) {
  if (location.hash === "#" + next) render();
  else location.hash = next;
}
function option(value, label, current) {
  return `<option value="${esc(value)}" ${String(value) === String(current) ? "selected" : ""}>${esc(label)}</option>`;
}
function select(label, id, entries, value) {
  return `<div class="picker"><select aria-label="${label}" id="${id}">${entries.map(([k,v]) => option(k,v,value)).join("")}</select>${icon("ChevronDown",16)}</div>`;
}
function heading(title, tools = "") {
  document.title = title + " · Gesture Music Lab";
  return `<header class="top"><h1>${esc(title)}</h1>${tools}</header>`;
}
function sectionHead(title, action = "") {
  return `<div class="section-head"><h2>${title}</h2>${action}</div>`;
}
function art(t, size = "") {
  if (t.id === "custom") return `<span class="cover custom ${size}">${icon("Music2",38)}</span>`;
  return `<span aria-hidden="true" class="cover album ${t.id} ${size}"></span>`;
}
function playIcon(playing = false) {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${playing ?
    '<rect x="5" y="5" width="14" height="14" rx="2.6"/>' : '<path d="M5.5 4.9c0-1.7 1.7-2.5 3.1-1.7l12 7.1c1.3.8 1.3 2.6 0 3.4l-12 7.1c-1.4.8-3.1 0-3.1-1.7z"/>'}</svg>`;
}
function playButton(t, type = "tile", key = t.id) {
  const active = player.active === key;
  return `<button class="${type === "tile" ? "disc" : "btn audition"}" data-preview="${key}" data-title="${esc(t.title)}" aria-label="${active ? "Stop" : "Preview"} ${esc(t.title)}" aria-pressed="${active}">${playIcon(active)}${type === "tile" ? "" : `<span>${active ? "Stop" : "Preview"}</span>`}</button>`;
}
function playState(key, step) {
  updateJam?.(key,step);
  for(const button of sheet.querySelectorAll("[data-audition]")) {
    const playing=key==="compare"+button.dataset.audition;
    button.setAttribute("aria-pressed",String(playing));
    button.innerHTML=playIcon(playing)+"<span>"+(playing?"Stop":"Play")+"</span>";
  }
  for (const b of main.querySelectorAll("[data-preview]")) {
    const active = b.dataset.preview === key;
    if (b.getAttribute("aria-pressed") === String(active)) continue;
    b.setAttribute("aria-pressed", String(active));
    b.setAttribute("aria-label", (active ? "Stop " : "Preview ") + b.dataset.title);
    b.innerHTML = playIcon(active) + (b.classList.contains("disc") ? "" : `<span>${active ? "Stop" : "Preview"}</span>`);
  }
  if ((key === "editor" || (key==="jam" && route==="edit")) && step) {
    selected = step.index;
    showPose();
  }
  for (const pad of main.querySelectorAll("[data-warmup]")) {
    const on = step?.index === Number(pad.dataset.warmup);
    pad.classList.toggle("sounding",on);
    pad.setAttribute("aria-pressed",String(on));
  }
  for (const pad of main.querySelectorAll("[data-add-chord]")) {
    pad.classList.toggle("sounding",pad.dataset.addChord===step?.chord);
  }
  const draftPlay = main.querySelector("[data-draft-play]");
  if (draftPlay) {
    const active = key==="draft";
    draftPlay.setAttribute("aria-pressed",String(active));
    draftPlay.innerHTML=playIcon(active)+(active?"Stop":"Preview");
  }
  for (const target of main.querySelectorAll("[data-chord-cue]")) {
    const t=templateById(target.dataset.chordCue);
    target.hidden = !step || key!==t.id;
    if(!target.hidden) target.textContent=step.colour?.label || step.chord;
  }
  for(const strip of main.querySelectorAll(".play-strip")) {
    strip.hidden=!(step && key===strip.dataset.key);
    if(!strip.hidden) {
      strip.querySelector("b").textContent=step.colour?.label || step.chord;
      for (const bar of strip.querySelectorAll("i")) bar.classList.toggle("heard",Number(bar.dataset.beat)<=step.index);
    }
  }
  const readout = $("#preview-status");
  if (readout) readout.textContent = key && step ? "Playing " + (step.colour?.label || step.chord) : "";
}
function saveControl(t) {
  const saved = library.bookmarks.includes(t.id);
  const label = (saved ? "Remove bookmark for " : "Bookmark ") + t.title;
  return `<button class="round save" aria-label="${esc(label)}" title="${esc(label)}" aria-pressed="${saved}" data-bookmark="${t.id}">${icon("Bookmark",20)}</button>`;
}
function card(t) {
  return `<article class="tile">
    <div class="sleeve"><a href="#edit/${t.id}" aria-label="Use ${esc(t.title)} template">${art(t)}</a><span class="tile-cue" data-chord-cue="${t.id}" hidden></span>${playButton(t)}</div>
    <div class="caption"><a href="#edit/${t.id}"><h3>${esc(t.title)}</h3><p>${t.style} · ${tones[t.tone]}</p></a>${saveControl(t)}</div>
  </article>`;
}
const grid = items => `<div class="grid">${items.map(card).join("")}</div>`;
function collectionTools() {
  return `<div class="collection-view" role="group" aria-label="Template layout">
    ${[["grid","LayoutGrid","Grid"],["list","List","List"]].map(([mode,mark,name])=>
      `<button data-layout="${mode}" aria-label="${name} view" aria-pressed="${collectionLayout===mode}" title="${name} view">${icon(mark,18)}</button>`).join("")}
  </div>`;
}
function trackList(items) {
  return `<div class="track-list">${items.map(t=>`<article class="track">
    <a class="track-title" href="#edit/${t.id}">${art(t,"thumb")}<span><h3>${esc(t.title)}</h3><small>${esc(t.style)} · ${esc(tones[t.tone])}</small></span></a>
    <span class="track-cue" data-chord-cue="${t.id}" hidden></span><span class="track-speed">${t.timing==="authored"?t.bpm+" BPM":"Self-paced"}</span>
    <span class="track-level">${esc(t.difficulty)}</span>
    ${playButton(t)}${saveControl(t)}
  </article>`).join("")}</div>`;
}
function explore() {
  main.innerHTML = heading("Explore",`<label class="search">${icon("Search",19)}
    <input type="search" id="search" placeholder="Search titles, sounds or chords" aria-label="Search templates" maxlength="120" value="${esc(filters.query)}"></label>`) +
    `<section class="shelf catalog">
      ${sectionHead('All templates',`<div class="filters">${collectionTools()}
      ${select("Style","style",[["","All styles"],...[...new Set(templates.map(t => t.style))].sort().map(s => [s,s])],filters.style)}
      ${select("Difficulty","level",[["","All levels"],["Easy","Easy"],["Intermediate","Intermediate"]],filters.level)}</div>`)}
      <div id="results"></div></section>`;
  for(const button of main.querySelectorAll("[data-layout]")) button.onclick=()=>{
    if(collectionLayout===button.dataset.layout) return;
    collectionLayout=button.dataset.layout;
    try{localStorage.setItem("gml.collection.view",collectionLayout);}catch{}
    for(const option of main.querySelectorAll("[data-layout]")) option.setAttribute("aria-pressed",String(option===button));
    filter();
  };
  $("#search").oninput = e => { filters.query = e.target.value; filter(); };
  for (const id of ["style","level"]) $("#"+id).onchange = e => { filters[id] = e.target.value; filter(); };
  filter();
}
function filter() {
  player.stop();
  const filtered = Boolean(filters.query.trim() || filters.style || filters.level);
  const results = templates.filter(t => matches(t, filters.query, filters.style, filters.level));
  const profile=library.profile;
  if(profile?.tone || profile?.style) {
    const score=t=>Number(t.tone===profile.tone)+Number(t.style===profile.style);
    results.sort((a,b)=>score(b)-score(a));
  }
  const title=main.querySelector(".shelf h2");
  title.setAttribute("aria-live","polite");
  title.textContent = results.length === 1 ? "1 template" : results.length + " templates";
  $("#results").innerHTML = (filtered ? '<button class="link" data-action="clear">Clear filters</button>' : "") +
    (results.length ? (collectionLayout==="list"?trackList(results):grid(results)) : '<p class="empty">No matching templates. Try a different title, instrument or style.</p>');
}
// Home is one playable session. Recents are created by entering the instrument,
// so browsing the catalogue never replaces a user's current practice piece.
function home() {
  document.title="Home · Gesture Music Lab";
  const item=library.recent[0];
  const track=item ? restoreSong(item) : firstSong;
  const prefs=item ? {...item.settings} : initial(track);
  const score=arrange(track,prefs);
  const opening=score.phrases[0].slice(0,4);
  const title=item?.name || track.title;
  const tempo=Math.round(track.bpm*prefs.rate)+" BPM";
  const previewKey=item ? "resume" : track.id;
  const label=item ? "Last played" : "Your first song";
  const credits=[track.style,tones[prefs.tone],tempo];
  if(prefs.shift) credits.push(signed(prefs.shift)+(Math.abs(prefs.shift)===1?" semitone":" semitones"));
  main.innerHTML=`<section class="slide practice-cover" aria-labelledby="practice-name" data-song="${track.id}">
      <div class="sky" aria-hidden="true">${track.id==="blue-hour"?'<div class="moon-art"></div>':art(track,"backdrop")}</div>
      <div class="lead">
        <div class="kicker">${icon(item?"RotateCcw":"AudioLines",19)}${label}</div>
        <h1 id="practice-name" class="${title.length>10?"long":""}">${esc(title)}</h1>
        <p class="credits">${credits.map(esc).join("<i></i>")}</p>
        <div class="actions">
          <button type="button" class="btn begin-session">${icon("Hand",19)}Gesture Rhythm</button>
          ${playButton(track,"lead",previewKey)}
        </div>
        <div class="play-strip" hidden data-key="${previewKey}" style="--beats:${score.steps.length}"><b></b><span>${score.steps.map(s=>`<i data-beat="${s.index}" style="flex:${s.beats}"></i>`).join("")}</span></div>
      </div>
    </section>
    ${jamView(score)}
    <section class="warmup" aria-labelledby="warm-heading">
      <div class="section-head"><h2 id="warm-heading">Try the opening</h2><button class="link" data-edit-session>Edit arrangement ${icon("ChevronRight",16)}</button></div>
      <p>Tap a chord to hear it. When you play, hold each shape for the beats shown.</p>
      <div class="warm-keys" data-size="${opening.length}" style="--count:${opening.length}">
        ${opening.map(step=>`<button class="warm-key" type="button" data-warmup="${step.index}" aria-pressed="false"
          aria-label="Hear ${esc(step.chord)}, ${step.beats} ${step.beats===1?"beat":"beats"}. Left hand, ${esc(step.left)}. Right hand, ${esc(step.right)}.">
          <span class="warm-note"><strong>${esc(step.chord)}</strong><small>${step.beats} ${step.beats===1?"beat":"beats"}</small></span>
          <span class="warm-hands" aria-hidden="true"><img class="${step.major?"":"minor"}" src="./assets/guide/${step.degree}.svg" alt=""><img src="./assets/guide/${step.voicing}.svg" alt=""></span>
          <span class="sound-mark">${icon("Volume2",18)}</span>
        </button>`).join("")}
      </div>
    </section>`;
  bindJam(score,prefs);
  function openSession(page) {
    song=track;settings={...prefs};selected=0;lastEditor=track.id;
    if (track.id==="custom") {customText=item.chords;cacheChords(customText);}
    go(page+"/"+track.id);
  }
  main.querySelector(".begin-session").onclick=()=>openSession("perform");
  main.querySelector("[data-edit-session]").onclick=()=>openSession("edit");
  for(const btn of main.querySelectorAll("[data-warmup]")) btn.onclick=()=>{
    const step=opening[Number(btn.dataset.warmup)];
    player.stop();
    player.play("opening",[{...step,durationMs:Math.min(1650,step.durationMs/prefs.rate)}],prefs.tone);
  };
}

// A draft is separate from the arrangement currently in the editor or on
// stage, including when someone opens an older custom version in My Studio.
const sketchKey=customKey+".sketch.v1";
let sketch={text:"",tone:library.profile?.tone || library.freeTone};
try {
  const draft=JSON.parse(sessionStorage.getItem(sketchKey));
  if(typeof draft?.text==="string" && draft.text.length<=4096 && Object.hasOwn(tones,draft.tone))
    sketch={text:draft.text,tone:draft.tone};
} catch {}
function create() {
  const pads=["C","Dm","Em","F","G","Am","G7","Cmaj7"];
  main.innerHTML='<div class="create-space">'+heading("Create")+`
    <form id="chords" class="composer">
      <section class="sound-bank">
        <div class="bank-heading"><h2>Chord pads</h2>${select("Pad sound","pad-tone",Object.entries(tones),sketch.tone)}</div>
        <p>Tap a pad to hear and add a chord.</p>
        <div class="sound-pads">${pads.map((name,i)=>`<button type="button" data-add-chord="${name}" aria-label="Add ${name}">
           <span>${name}</span><i aria-hidden="true">${[1,2,3,4,5].map((n)=>`<b style="--bar:${[4,7,12,9,5][(i+n)%5]}px"></b>`).join("")}</i>
        </button>`).join("")}</div>
      </section>
      <section class="composition">
        <div class="bank-heading"><h2><label for="progression">Your progression</label></h2>
          <button class="round" type="button" id="undo-chord" aria-label="Undo last edit" title="Undo last edit">${icon("RotateCcw",19)}</button>
        </div>
        <p>Use spaces between chords and a new line for each phrase.</p>
        <textarea id="progression" rows="3" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="Add your first chord" maxlength="4096">${esc(sketch.text)}</textarea>
        <div class="draft-tools"><span id="chord-count" role="status"></span>
          <button class="link" type="button" id="fill-example">Try C Am F G</button>
          <button class="link" type="button" id="clear-sketch">Clear</button>
        </div>
        <p class="error" role="alert"></p>
        <div class="actions"><button class="btn primary" id="arrange-draft">Open in Editor ${icon("MoveRight",17)}</button>
          <button class="btn" type="button" data-draft-play aria-pressed="false">${playIcon()}Preview</button></div>
      </section>
    </form>
    <a class="free-strip jam" href="#free"><span class="cover dream" aria-hidden="true"></span>
    <span><b>Free Play</b><small>Improvise with hand gestures or on-screen pads.</small></span>${icon("MoveRight",25)}</a></div>`;
  const input=$("#progression"), tone=$("#pad-tone"), error=main.querySelector(".error");
  const listen=main.querySelector("[data-draft-play]");
  const undo=[];
  function update() {
    const count=sketch.text.split(/[\s,，→|]+/).filter(Boolean).length;
    $("#chord-count").textContent=count+" "+(count===1?"chord":"chords");
    $("#fill-example").hidden=!!sketch.text.trim();
    $("#clear-sketch").hidden=!sketch.text.trim();
    $("#undo-chord").disabled=!undo.length;
    listen.disabled=$("#arrange-draft").disabled=!count;
    try {sessionStorage.setItem(sketchKey,JSON.stringify(sketch));}catch {}
  }
  function setText(value,remember=true) {
    if(value.length>input.maxLength){error.textContent="Try a shorter section of up to 128 chords.";return;}
    player.stop();error.textContent="";
    if(remember && value!==sketch.text){
      undo.push(sketch.text);
      if(undo.length>128) undo.shift();
    }
    sketch.text=value;
    if(input.value!==value){input.value=value;input.scrollTop=input.scrollHeight;}
    update();
  }
  input.oninput=()=>setText(input.value);
  tone.onchange=()=>{player.stop();sketch.tone=tone.value;update();};
  $("#fill-example").onclick=()=>{setText("C Am F G");input.focus();};
  $("#undo-chord").onclick=()=>{if(undo.length)setText(undo.pop(),false);};
  $("#clear-sketch").onclick=()=>{setText("");input.focus();};
  for(const pad of main.querySelectorAll("[data-add-chord]")) pad.onclick=()=>{
    const name=pad.dataset.addChord;
    const next=sketch.text+(!sketch.text || /[\s,，→|]$/.test(sketch.text)?"":" ")+name;
    if(next.length>4096 || next.split(/[\s,，→|]+/).filter(Boolean).length>128){
      error.textContent="Try a shorter section of up to 128 chords.";return;
    }
    setText(next);
    let chord;
    try{chord=arrange(customTemplate(next)).steps.at(-1);}
    catch{chord=arrange(customTemplate(name)).steps[0];}
    player.play("pad",[{...chord,durationMs:950}],sketch.tone);
  };
  function parse() {
    error.textContent="";
    try {return customTemplate(input.value);}
    catch(err){error.textContent=err.message;input.focus();return null;}
  }
  listen.onclick=()=>{
    const t=parse();
    if(t)player.play("draft",arrange(t).steps,sketch.tone);
  };
  $("#chords").onsubmit=e=>{
    e.preventDefault();
    const t=parse();
    if(!t)return;
    customText=input.value;cacheChords(customText);
    song=t;settings={...initial(t),tone:sketch.tone};selected=0;lastEditor=t.id;
    go("edit/custom");
  };
  update();
}
function profileSummary(){
  const p=library.profile;
  return !p?"Your voice, sound and hand preferences":
    [p.low!==null?noteName(p.low)+" – "+noteName(p.high):"",p.style,tones[p.tone],p.rate+"× practice"].filter(Boolean).join(" · ");
}
function historyRows() {
  const items = library.history.filter((v,i,all)=>all.findIndex(x=>x.id===v.id && x.chords===v.chords)===i);
  return '<div class="rows">'+items.map(v=>`<button class="row history-link" data-history-item="${v.uid}">${art(restoreSong(v),"thumb")}<span><b>${esc(restoreSong(v).title)}</b>
    <small>${esc(v.name)} · ${tones[v.settings.tone]} · ${signed(v.settings.shift)} semitones</small></span>${icon("ChevronRight",18)}</button>`).join("")+'</div>';
}
function clearHistory() {
  dialog("Clear arrangement history?",'<p>Saved versions and recordings will stay in My Studio. This removes the automatic comparison history.</p><div class="actions"><button data-action="close" class="btn">Cancel</button><button class="btn destructive" id="delete-history">Clear History</button></div>');
  $("#delete-history").onclick=()=>{library.history=[];sheet.close();persist("History cleared.");render();};
}
function historyForSong() {
  const items=[...library.history,...library.versions].filter(v=>belongs(v,song)).sort((a,b)=>b.savedAt-a.savedAt);
  return items.filter((v,i)=>!i || !sameSettings(items[i-1].settings,v.settings));
}
function rememberSettings(value,name) {
  const prior=library.history.find(v=>belongs(v,song));
  if (prior && sameSettings(prior.settings,value)) return prior;
  const entry=itemFor(song,value);entry.name=name.slice(0,100);
  library.history.unshift(entry);
  return entry;
}
function quickChanges() {
  const list=historyForSong();
  return `<section class="quick" aria-label="Arrangement options">
    <div class="quick-heading"><b>Quick changes</b>
    <button type="button" class="link" id="changes-history">${icon("RotateCcw",16)}Version History${list.length?" · "+list.length:""}</button></div>
    <div class="quick-picks">${Object.entries(labels).filter(([k])=>k!=="profile"||library.profile).map(([k,v])=>
      `<button type="button" data-edit-preset="${k}">${icon(({soft:"Waves",lower:"ChevronDown",cinema:"Headphones",simple:"Hand",profile:"AudioLines"})[k],17)}${v}</button>`).join("")}
      ${!library.profile?'<a class="link" href="#profile">Set preferences</a>':""}
      ${config.aiUrl && account?'<button type="button" id="ask-arranger">'+icon("Sparkles",17)+'Ask AI</button>':""}</div>
    <div id="change-notice" class="muted" role="status"></div></section>`;
}
function showChange(kind,profile=library.profile) {
  try {compare(changeFor(song,settings,kind,profile),labels[kind]);}
  catch(e){$("#change-notice").textContent=e.message;}
}
function describe(value) {
  return [tones[value.tone],signed(value.shift)+" semitones",["Low","Original","High"][value.octave+1]+" register",value.rate+"×",value.simplify?"Simplified":"",value.optimize?"Easier shapes":""].filter(Boolean).join(" · ");
}
function variant(v,label,i) {
  const score=arrange(song,v);
  return `<div class="variant"><div><b>${esc(label)}</b><p>${esc(describe(v))}</p>
    <small>${score.steps.slice(0,9).map(s=>s.chord).join(" ")}${score.steps.length>9?" …":""}</small></div>
    <button type="button" class="btn" data-audition="${i}" aria-label="Preview ${esc(label)}" aria-pressed="false">${playIcon()}<span>Play</span></button></div>`;
}
function compare(next,name,restoring=false){
  const original={...settings};
  player.stop();
  dialog(restoring?"Restore this version?":"Compare versions",
    '<p class="muted">'+esc(song.title)+'</p>'+variant(original,"Current",0)+variant(next,name,1)+
    `<div class="actions"><button class="btn primary" id="apply-change">${restoring?"Restore as New Version":"Apply Changes"}</button><button class="link" data-action="close">Keep Current</button></div>`);
  for(const button of sheet.querySelectorAll("[data-audition]")) button.onclick=()=>{
    const i=Number(button.dataset.audition), v=[original,next][i];
    player.play("compare"+i,arrange(song,v).steps,v.tone,v.rate);
  };
  $("#apply-change").onclick=()=>{
    rememberSettings(original,"Before changes");
    settings={...next};
    const applied=rememberSettings(settings,restoring?"Restored version":name);
    // Keep only an opaque reference on this navigation entry. A new visit still starts fresh.
    history.replaceState({applied:applied.uid},"");
    if(restoring) library.versions.unshift({...itemFor(song,settings),name:("Restored · "+song.title).slice(0,72)});
    sheet.close();selected=0;persist(restoring?"Restored as a new version.":"Applied and saved to history.");refreshEditor("#changes-history");
  };
}
function bindChanges(){
  for(const b of main.querySelectorAll("[data-edit-preset]")) b.onclick=()=>showChange(b.dataset.editPreset);
  $("#changes-history").onclick=()=>{
    player.stop();
    const list=historyForSong();
    dialog("Version History",`<p class="muted">${list.length?"Compare a version with your current sound. Restoring keeps the earlier versions.":"Apply a quick change or save a version to start your history."}</p>
    <div class="version-list">${list.map((v,i)=>`<button data-restore="${i}"><span><b>${esc(v.name)}</b><small>${esc(describe(v.settings))}</small><small>${new Date(v.savedAt).toLocaleString("en",{dateStyle:"medium",timeStyle:"short"})}</small></span>${icon("ChevronRight",17)}</button>`).join("")}</div>
    ${!list.length?'<div class="actions"><button id="first-version" class="btn primary">Save Version</button></div>':""}`);
    for(const b of sheet.querySelectorAll("[data-restore]")) b.onclick=()=>{const v=list[Number(b.dataset.restore)];compare(v.settings,v.name,true);};
    if($("#first-version")) $("#first-version").onclick=()=>editItem(itemFor(song,settings),true);
  };
  if($("#ask-arranger")) $("#ask-arranger").onclick=askArranger;
}
function askArranger(){
  player.stop();
  dialog("Ask AI",`<form id="arranger-form"><label for="arranger-prompt">How should this song feel?</label>
    <textarea rows="3" id="arranger-prompt" maxlength="600" required placeholder="A little lower and softer. Keep my right hand still."></textarea>
    <p class="muted">Your request, chart and settings go to the arrangement service. Your voice, range and recordings stay private.</p>
    ${library.profile?'<label class="ai-opt"><input type="checkbox" id="ai-prefs"> Include my playing preferences</label>':""}
    <p id="arranger-error" role="alert"></p><div class="actions"><button class="btn primary">Suggest Changes</button></div></form>`);
  const form=$("#arranger-form");
  const request=new AbortController();
  sheet.addEventListener("close",()=>request.abort(),{once:true});
  form.onsubmit=async e=>{
    e.preventDefault();
    const submit=form.querySelector("button"), err=$("#arranger-error");
    const prompt=$("#arranger-prompt").value.trim();
    if (!prompt) return;
    const {tone,style,gesture,rate,octave}=library.profile||{};
    const profile=$("#ai-prefs")?.checked ? {tone,style,gesture,rate,octave} : {};
    const original={...settings};
    const attempt=new AbortController();
    const cancel=()=>attempt.abort();
    request.signal.addEventListener("abort",cancel,{once:true});
    const timeout=setTimeout(cancel,35000);
    submit.disabled=true;submit.textContent="Arranging…";err.textContent="";
    try {
      const auth=await currentSession();
      if(auth?.user.id!==account.id) throw Error();
      const r=await fetch(config.aiUrl+"/v1/arrange",{method:"POST",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+auth.access_token},signal:attempt.signal,
        body:JSON.stringify({prompt,songId:song.id,chords:chordText(song),settings:original,profile})});
      const response=await r.json();
      if(!r.ok) {
        err.textContent=r.status===429?"Usage limit reached. Please try later.":r.status===422?String(response.error).slice(0,180):"Couldn’t arrange this song. Your current version is unchanged.";
        return;
      }
      const next=verifyProposal(song,original,response);
      if(!attempt.signal.aborted && form.isConnected && sheet.open && sameSettings(original,settings)) compare(next,"AI suggestion");
    } catch {err.textContent="Couldn’t verify a suggestion. Your current version is unchanged. Please try again.";}
    finally{clearTimeout(timeout);request.signal.removeEventListener("abort",cancel);submit.disabled=false;submit.textContent="Suggest Changes";}
  };
}
function editor() {
  const a = arrange(song, settings);
  const canOptimize = arrange(song,{...settings,optimize:true}).movementCost < arrange(song,{...settings,optimize:false}).movementCost;
  const timing = (song.timing === "preview" ? "Practice tempo" : "Original tempo") + " · " + song.bpm + " BPM";
  main.innerHTML = `<div class="back"><a class="link" href="#${lastSection}">${icon("ChevronLeft",18)}${sections.find(s=>s[0]===lastSection)?.[2]||"Explore"}</a></div>
    <div class="editor-title">${art(song,"small")}<div><p class="overline">${song.style} · ${song.difficulty}</p><h1>${esc(song.title)}</h1>
      <p>${esc(song.description)}</p></div></div>
    <div id="preview-status" role="status"></div><div class="edit-actions actions"><a class="btn primary" href="#perform/${song.id}">${icon("Hand",19)}Gesture Rhythm</a>
      ${playButton(song,"edit","editor")}<button class="btn" data-action="save">${icon("Bookmark",18)}Save Version</button></div>
    ${jamView(a)}
    ${quickChanges()}
    <div class="workbench">
      <section class="panel control-panel">${sectionHead("Personalize",'<button class="link" data-action="reset">Reset</button>')}
        <div class="pitch"><b>Singing pitch</b><div class="stepper">
          <button data-shift="-1" aria-label="Lower" ${settings.shift <= -12 ? "disabled":""}>${icon("Minus",16)}Lower</button>
          <output aria-label="Semitones">${signed(settings.shift)}</output>
          <button data-shift="1" aria-label="Higher" ${settings.shift >= 12 ? "disabled":""}>Higher${icon("Plus",16)}</button></div>
          <small>One step changes the pitch by one semitone.</small></div>
        <div class="rule">Sound${select("Sound","tone",Object.entries(tones),settings.tone)}</div>
        <div class="rule">Practice speed${select("Practice speed","rate",speeds.map(n=>[n,n+"×"]),settings.rate)}</div>
        <div class="rule">Accompaniment${select("Accompaniment","octave",[[-1,"Low"],[0,"Original"],[1,"High"]],settings.octave)}</div>
        ${a.canSimplify ? check("simplify","Simplify seventh chords") : ""}
        ${canOptimize ? check("optimize","Use easier hand shapes") : ""}
      </section>
      <section class="panel score">${sectionHead("Chords & Gestures",`<span class="muted">Hand map · ${a.mappingKey.replace("b","♭")}</span>`)}
        <p class="muted">Tap a chord to hear it and see both hands.</p>
        <div class="phrases">${a.phrases.map((p,i)=>`<div class="phrase"><span>Phrase ${i+1}</span><div>${p.map(step=>`<button data-step-index="${step.index}" aria-label="Hear ${step.chord}, phrase ${i+1}">${step.chord}</button>`).join("")}</div></div>`).join("")}</div>
        <div id="pose"></div>
      </section></div>
    <p class="source">${esc(song.source)}<br>${timing}</p>`;
  document.title = song.title + " · Gesture Music Lab";
  for (const k of ["tone","octave","rate","simplify","optimize"]) {
    const input = $("#"+k);
    if (input) input.onchange = () => {
      settings[k] = input.type === "checkbox" ? input.checked : k === "tone" ? input.value : Number(input.value);
      refreshEditor("#"+k);
    };
  }
  bindJam(a,settings);
  showPose();
  bindChanges();
  if(tryProfile) {
    const draft=tryProfile;tryProfile=null;
    showChange("profile",draft);
  }
}
function check(k,label) {
  return `<label class="rule">${label}<input type="checkbox" id="${k}" ${settings[k]?"checked":""}></label>`;
}
function showPose() {
  if (!$("#pose")) return;
  const step = arrange(song,settings).steps[selected];
  for (const el of main.querySelectorAll("[data-step-index]")) el.setAttribute("aria-pressed",Number(el.dataset.stepIndex)===selected);
  $("#pose").innerHTML = `<div class="hand-cue"><img src="./assets/guide/${step.degree}.svg" class="${step.major?"":"minor"}" alt="">
    <b>Left hand</b><span>${step.left}</span></div>
    <strong>${step.chord}</strong><div class="hand-cue right"><img src="./assets/guide/${step.voicing}.svg" alt="">
    <b>Right hand</b><span>${step.right}</span></div>`;
}
function refreshEditor(target) {
  const replay = player.active === "editor";
  const improvising=player.active==="jam", prior=player.current;
  player.stop();
  editor();
  $(target)?.focus({preventScroll:true});
  if (replay) preview("editor");
  else if(improvising)main.querySelectorAll("[data-jump]")[prior]?.click();
}
function preview(key) {
  if(key==="resume" && library.recent[0]) {
    const item=library.recent[0], {tone,rate}=item.settings;
    return player.play(key,arrange(restoreSong(item),item.settings).steps,tone,rate);
  }
  const t = templateById(key);
  const a = t ? arrange(t) : arrange(song,settings);
  player.play(key, a.steps, t ? t.tone : settings.tone, t ? 1 : settings.rate);
}
function perform(free) {
  const t = free ? "Free Play" : song.title;
  const back = `<a class="link return" href="#${free ? "create" : "edit/"+song.id}">${icon("ChevronLeft",18)}${free ? "Create" : "Edit Arrangement"}</a>`;
  main.innerHTML = heading(t,back) + '<div id="player"></div>';
  const previous = retake;
  retake = null;
  const score = free ? null : arrange(song,settings);
  const item = free ? null : itemFor(song,settings);
  dispose = mountStage($("#player"), score, {
    tone:previous?.tone || (free ? library.freeTone : settings.tone),
    rate:free ? 1 : settings.rate, key:previous?.key || "C",
    onRate:value=>{if(item){settings.rate=item.settings.rate=value;persist();}},
    onComplete:()=>notify("You played every chord."),
    onReady(controller) {
      if (previous?.guideMode) controller.guide.setMode(previous.guideMode);
      mountRecording(controller, {
        title:t, restore:previous?.record,
        session:()=>({
          free, songId: free ? null : song.id, chords:free ? "" : chordText(song),
          settings:free ? null : {...settings}, tone:$("#toneSelect").value,
          key:$("#keySelect").selectedOptions[0].dataset.note
        }),
        onResult(media, saved) {
          if (!saved) unsavedTake = media;
          go("take/"+media.id);
        }
      });
    }
  });
  if (!free) {
    library.recent = [item,...library.recent.filter(r=>r.id !== song.id || r.chords !== item.chords)].slice(0,8);
    persist();
    $("#toneSelect").addEventListener("change",e => { settings.tone = e.target.value; item.settings.tone = settings.tone; persist(); },{once:false,signal:routeLife.signal});
  }
}
function repeatSession(session) {
  try {
    if (!session.free) {
      const template = session.songId === "custom" ? customTemplate(session.chords) : templateById(session.songId);
      if (!template || chordText(template) !== session.chords || !Object.hasOwn(tones,session.tone)) {
        throw new Error("Unknown template version");
      }
      const restored = {...initial(template),...session.settings,tone:session.tone};
      if (session.rhythm && speeds.includes(session.speed)) restored.rate = session.speed;
      arrange(template,restored);
      song = template; settings = restored; selected = 0; lastEditor = template.id;
      if (song.id === "custom") {customText=session.chords;cacheChords(customText);}
    }
    retake = session;
    go(session.free ? "free" : "perform/"+song.id);
  } catch {
    notify("This arrangement is unavailable. Your recording is still here.");
  }
}
function review(id) {
  document.title = "Recording · Gesture Music Lab";
  const opts = {signal:routeLife.signal,onRetake:repeatSession,notify};
  dispose = unsavedTake?.id === id && unsavedTake ? mountUnsaved(main,unsavedTake,opts) : mountTake(main,id,opts);
}
function rows(items, editable = false) {
  return `<div class="rows">${items.map(r=>{
    const t = restoreSong(r);
    return `<div class="row"><button class="open-item" data-open="${r.uid}">${art(t,"thumb")}<span><b>${esc(r.name)}</b>
      <small>${tones[r.settings.tone]} · ${signed(r.settings.shift)} semitones · ${new Date(r.savedAt).toLocaleDateString("en",{month:"short",day:"numeric"})}</small></span></button>
      ${editable ? `<button class="round" data-manage="${r.uid}" aria-label="Manage ${esc(r.name)}">${icon("Ellipsis")}</button>` : icon("ChevronRight",18)}</div>`;
  }).join("")}</div>`;
}
function studio() {
  unmountList?.();
  main.innerHTML = heading("My Studio",`<a class="btn primary new-arrangement" href="#create">${icon("Plus",18)}Create</a>`) +
    `<p class="local studio-privacy">${account?"Private to your account. Use Sync Studio on each device.":"Saved in this browser. Export your music before clearing site data."}</p>
    <div class="studio-tools"><a class="profile-launch" href="#profile"><span class="pref-icon">${icon("AudioLines",25)}</span>
    <span><b>Music Profile</b><small>${profileSummary()}</small></span>${icon("ChevronRight",18)}</a>
    ${account?`<a href="#cloud" class="profile-launch"><span class="pref-icon">${icon("Cloud",25)}</span><span><b>Sync Studio</b><small>Sync your music across devices</small></span>${icon("ChevronRight",18)}</a>`:""}</div>
    <div id="recording-list"></div>` +
    (library.versions.length ? sectionHead("Saved Versions") + rows(library.versions,true) : "") +
    (library.history.length ? sectionHead("Arrangement History",'<button class="link" data-action="clear-history">Clear history</button>') + historyRows() : "") +
    (library.bookmarks.length ? sectionHead("Saved Templates") + grid(library.bookmarks.map(templateById)) : "") +
    (library.recent.length ? sectionHead("Recently Opened",'<button class="link" data-action="clear-recent">Clear history</button>') + rows(library.recent) : "") +
    (!library.versions.length && !library.bookmarks.length && !library.history.length ? `<div id="arrangement-empty"><section class="first-take">
    <div><h2>Make your first version</h2>
    <p>Pick a template, find your sound, then choose Save Version to keep it here.</p>
    <a class="btn" href="#explore">Browse Templates ${icon("MoveRight",18)}</a></div>
    <div class="jacket-stack" aria-hidden="true">${["blue-hour","sunroom","after-rain"].map(id=>art(templateById(id))).join("")}</div>
    </section>${sectionHead("Templates to try")}${grid(templates.slice(1,5))}</div>` : "");
  unmountList = mountTakes($("#recording-list"),{notify,signal:routeLife.signal});
}
function dialog(title, body) {
  sheet.innerHTML = `<div class="handle" aria-hidden="true"></div><div class="dialog-head"><h2 id="sheet-title">${esc(title)}</h2><button class="round" aria-label="Close" data-action="close">${icon("X")}</button></div>${body}`;
  modal.open();
}
function editItem(item, createNew) {
  dialog(createNew ? "Save to My Studio" : "Manage Version",`
    <form id="name-form"><label for="name">Version name</label><input required maxlength="72" id="name" value="${esc(item.name)}">
      <p class="muted">${account?"Private · Sync from My Studio":"Only on this device"} · ${tones[item.settings.tone]} · ${signed(item.settings.shift)} semitones</p>
      <div class="actions"><button class="btn primary">${createNew?"Save Privately":"Rename"}</button>
      ${createNew ? "" : '<button type="button" class="btn" data-action="export">Export Chords</button><button type="button" class="link danger" data-action="delete">Delete</button>'}</div>
    </form>`);
  $("#name").select();
  $("#name-form").onsubmit = e=>{
    e.preventDefault();
    const value = $("#name").value.trim();
    if (!value) return $("#name").focus();
    item.name = value;
    if (createNew) library.versions.unshift(item);
    sheet.close();
    persist(createNew?"Saved privately to My Studio.":"Version renamed.");
    if (!createNew) studio();
  };
  if (createNew) return;
  $('[data-action="export"]').onclick = ()=>{
    const a = arrange(restoreSong(item),item.settings);
    const data = [item.name,tones[item.settings.tone], "Hand map " + a.mappingKey,
      ...a.phrases.map(p=>p.map(step=>step.chord).join("  ")),restoreSong(item).source].join("\n");
    const url = URL.createObjectURL(new Blob([data],{type:"text/plain;charset=utf-8"}));
    const anchor = Object.assign(document.createElement("a"),{href:url,download:"gesture-lab-chords.txt"});
    anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
  };
  $('[data-action="delete"]').onclick = ()=>{
    dialog("Delete this version?",`<p>${esc(item.name)} will be removed from this browser.</p>
      <div class="actions"><button class="btn" data-action="close">Cancel</button><button class="btn destructive" id="confirm-delete">Delete Version</button></div>`);
    $("#confirm-delete").onclick = ()=>{
      library.versions = library.versions.filter(v=>v.uid !== item.uid);
      sheet.close(); persist("Version deleted."); studio();
    };
  };
}
function preferences() {
  accountSettings({account,dialog,sheet,freeTone:library.freeTone,select,notify,
    chooseTone:{tones,save(value){library.freeTone=value;persist("Free Play preference saved.");}}});
}
function profile() {
  document.title="Music Profile · Gesture Music Lab";
  musicProfile(main,{profile:library.profile,account,signal:routeLife.signal,notify,
    save(next) {
      library.profile=next;
      const stored=persist();
      render();
      $("#mp-result").textContent=stored?"Preferences saved. Choose My preferences in any arrangement to compare the changes.":"Storage unavailable. Changes only last in this tab.";
    },
    select(next) {
      dialog("Try on a song",'<p class="muted">Hear an arrangement before saving your preferences.</p><div class="song-choices">'+
        templates.map(t=>`<button data-try-song="${t.id}">${art(t,"thumb")}<span>${esc(t.title)}</span>${icon("ChevronRight",17)}</button>`).join("")+'</div>');
      for (const btn of sheet.querySelectorAll("[data-try-song]")) btn.onclick=()=>{
        tryProfile=next;sheet.close();lastEditor="";go("edit/"+btn.dataset.trySong);
      };
    },
    remove(){
      dialog("Delete preferences?",`<p>Your voice range and playing preferences will be removed from this device. ${account?"Use Sync Now to remove them from the cloud. ":""}Saved music and versions stay in your Studio.</p><div class="actions"><button data-action="close" class="btn">Cancel</button><button class="btn destructive" id="confirm-remove-profile">Delete</button></div>`);
      $("#confirm-remove-profile").onclick=()=>{
        library.profile=null;sheet.close();persist("Music preferences removed.");render();
      };
    }});
}
function cloudPage() {
  if(!account) return studio();
  document.title="Sync Studio · Gesture Music Lab";
  void cloudView(main,{account,key:storageKey,signal:routeLife.signal,dialog,sheet,
    refresh(){library=readLibrary(storageKey);lastEditor="";}}).catch(()=>{
      if(route==="cloud") notify("Couldn’t open your private Studio. Please sign in again.");
    });
}
function messages() {
  main.innerHTML = heading("Messages") + `<div class="messages">
    <section><span class="cover paper-moons" aria-hidden="true"></span><h2>Conversations</h2><p>No conversations yet. Private messaging isn’t connected yet.</p></section>
    <form id="compose"><h2>Share a chord progression</h2><p>Write a note and copy it to your messaging app. Your draft stays on this device.</p>
      <label for="note">Your note</label><textarea id="note" rows="5" maxlength="2000" placeholder="Want to play this together?">${esc(library.draft)}</textarea>
      <label for="attach">Add an original template</label>
      ${select("Add an original template","attach",[["","No attachment"],...templates.filter(t=>t.sourceKind==="original").map(t=>[t.id,t.title])],library.attachment)}
      <div id="attachment"></div><div class="actions"><button class="btn primary" type="submit">${icon("Copy",17)}Copy Message</button>
        ${navigator.share ? '<button class="btn" type="button" id="share-device">Share…</button>' : ""}
        <button type="button" class="link" id="clear-draft">Clear</button></div>
      <p id="feedback" role="status"></p></form></div>`;
  const note = $("#note"), attachment = $("#attach");
  function message() {
    const t = templateById(attachment.value);
    return [note.value.trim(), t && (t.title + " · " + tones[t.tone] + "\n" + chordText(t) + "\nGesture Music Lab")].filter(Boolean).join("\n\n");
  }
  function sync(write = true) {
    library.draft = note.value;
    library.attachment = attachment.value;
    $("#feedback").textContent = write && persist() ? "Draft saved on this device." : "";
    const t = templateById(attachment.value);
    $("#attachment").textContent = t ? chordText(t) : "";
    for (const button of $("#compose").querySelectorAll("button")) button.disabled = !message();
  }
  note.oninput = () => sync();
  attachment.onchange = () => sync();
  $("#clear-draft").onclick = ()=>{ note.value = attachment.value = ""; sync(); $("#feedback").textContent = "Draft cleared."; };
  $("#compose").onsubmit = async e=>{
    e.preventDefault();
    try { await navigator.clipboard.writeText(message()); $("#feedback").textContent = "Copied. Paste it into your messaging app."; }
    catch { dialog("Copy your message",`<textarea readonly rows="6">${esc(message())}</textarea>`); $("#sheet textarea").select(); }
  };
  if ($("#share-device")) $("#share-device").onclick = async ()=>{
    try { await navigator.share({text:message()}); }
    catch (e) { if (e.name!=="AbortError") notify("Sharing is unavailable. Try Copy Message."); }
  };
  sync(false);
}
function cacheChords(value) {
  try { sessionStorage.setItem(customKey, value); }
  catch { notify("This chord sheet is available until you reload."); }
}
function setSong(id) {
  if (lastEditor && lastEditor === id) return;
  const next = id === "custom" ? customTemplate(customText || sessionStorage.getItem(customKey)) : templateById(id);
  if (!next) throw new Error("Template unavailable");
  song = next;
  const applied=library.history.find(v=>v.uid===history.state?.applied && belongs(v,song));
  settings = applied ? {...applied.settings} : initial(song);
  selected = 0; lastEditor = id;
}
$("nav").insertAdjacentHTML("beforeend",sections.map(([id,symbol,label])=>
  `<a href="#${id}">${icon(symbol,21)}<span>${label}</span></a>`).join(""));
const nav=navigation($("nav"));
const switchPage=pageMotion(main,sections.map(([key])=>key));
const modal=sheetMotion(sheet);
let routeLife = new AbortController();
// Hash navigation replaces the whole score. Restore its originating shelf only
// when following the back link or browser history, not on an explicit tab tap.
if("scrollRestoration" in history)history.scrollRestoration="manual";
let origin=null;
function render() {
  const previous=route, previousId=song.id;
  clearJam();routeLife.abort(); routeLife = new AbortController();
  if (sheet.open) sheet.close();
  player.stop();
  dispose?.(); dispose = null;
  let [page,id] = location.hash.slice(1).split("/");
  route = page || "home";
  if (route === "content") {
    history.replaceState(null,"",location.pathname);
    route = "home";
  }
  if (route === "rhythm") {
    route = "perform";
    id ||= firstSong.id;
    history.replaceState(history.state,"","#perform/"+id);
  }
  if (["edit","perform"].includes(route)) {
    try { setSong(id); }
    catch { route = "explore"; notify("This template isn’t available. Choose one from Explore."); }
  }
  if (sections.some(([key])=>key===route)) lastSection = route;
  nav(["take","profile","cloud"].includes(route) ? "studio" : route==="free" ? "create" :
      ["edit","perform"].includes(route) ? (id==="custom" && lastSection==="explore" ? "create" : lastSection) : route);
  const pages = {home,explore,create,studio,messages,profile,cloud:cloudPage,take:()=>review(id),edit:editor,perform:()=>perform(false),free:()=>perform(true)};
  if (!Object.hasOwn(pages,route)) { route = "explore"; nav(route); }
  if(route==="edit" && sections.some(([key])=>key===previous)){
    origin={page:previous,song:id,y:scrollY};
  }
  const returning=previous==="edit" && origin?.page===route && origin.song===previousId;
  const top=returning ? origin.y : 0;
  if(sections.some(([key])=>key===route))origin=null;
  switchPage(previous,route,route==="edit"?id:previousId,()=>{
    document.body.dataset.page=route;
    pages[route]();
    if(scrollY!==top || scrollX)window.scrollTo({top,left:0,behavior:"instant"});
    main.focus({preventScroll:true});
  });
}
$("#account").innerHTML = sidebar(account);
$(".skip").onclick = e => {e.preventDefault(); main.focus();};
document.addEventListener("click",e=>{
  const el = e.target.closest("a,button");
  if (!el || el.disabled) return;
  const d = el.dataset;
  if (d.action==="search") {
    origin=null;filters=defaults();
    if(route==="explore"){ player.stop(); explore(); $("#search").focus(); }
    else {
      window.addEventListener("hashchange",()=>$("#search")?.focus(),{once:true});
      go("explore");
    }
    return;
  }
  if(el.matches("a[href]") && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey){
    const target=el.getAttribute("href");
    if(el.closest("#sidebar"))origin=null;
    if(target==="#"+route && sections.some(([key])=>key===route)){
      e.preventDefault();
      if(route==="home")player.stop();
      if(route==="explore" && Object.values(filters).some(Boolean)){filters=defaults();explore();}
      window.scrollTo({top:0,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
      return;
    }
  }
  if (d.preview) return preview(d.preview);
  if (d.bookmark) {
    const saved = library.bookmarks.includes(d.bookmark);
    if (saved) library.bookmarks = library.bookmarks.filter(v=>v!==d.bookmark);
    else library.bookmarks.unshift(d.bookmark);
    persist(saved?"Removed from My Studio.":"Template saved to My Studio.");
    if (route === "studio") { player.stop(); studio(); }
    else {
      for (const control of main.querySelectorAll('[data-bookmark="'+d.bookmark+'"]')) {
        const fresh=document.createElement("template");
        fresh.innerHTML=saveControl(templateById(d.bookmark));
        const replacement=fresh.content.firstElementChild;
        control.replaceWith(replacement);
        if(control===el) replacement.focus({preventScroll:true});
      }
    }
    return;
  }
  if (d.shift) {
    settings.shift = Math.min(12, Math.max(-12,settings.shift+Number(d.shift)));
    refreshEditor('[data-shift="'+d.shift+'"]'); return;
  }
  if (d.stepIndex !== undefined) {
    player.stop();
    selected = Number(d.stepIndex);
    showPose();
    player.play("chord-"+selected,[{...arrange(song,settings).steps[selected],durationMs:1350}],settings.tone);
    return;
  }
  if(d.historyItem) {
    const v=library.history.find(i=>i.uid===d.historyItem);
    if(!v) return;
    song=restoreSong(v);settings={...v.settings};selected=0;lastEditor=song.id;
    if(song.id==="custom"){customText=v.chords;cacheChords(customText);}
    go("edit/"+song.id);return;
  }
  if (d.open) {
    const item = [...library.versions,...library.recent].find(v=>v.uid===d.open);
    if (!item) return notify("This version is no longer available.");
    song = restoreSong(item); settings = {...item.settings}; selected = 0; lastEditor = song.id;
    if (song.id === "custom") {customText = item.chords; cacheChords(customText);}
    go("edit/"+song.id); return;
  }
  if (d.manage) {
    const item = library.versions.find(v=>v.uid===d.manage);
    return item ? editItem(item,false) : notify("This version is no longer available.");
  }
  switch(d.action) {
    case "clear": filters=defaults(); explore(); $("#search").focus(); break;
    case "preferences": preferences(); break;
    case "clear-history": clearHistory();break;
    case "close": modal.dismiss(); break;
    case "reset": history.replaceState(null,"");settings=initial(song);selected=0;refreshEditor('[data-action="reset"]');break;
    case "save": editItem(itemFor(song,settings),true); break;
    case "clear-recent": library.recent=[]; persist("History cleared."); studio(); break;
  }
});
sheet.addEventListener("close",()=>{if(player.active?.startsWith("compare")) player.stop();});
window.addEventListener("hashchange",render);
window.addEventListener("pagehide",()=>{dispose?.();dispose=null;});
window.addEventListener("pageshow",e=>{if(e.persisted) render();});
window.addEventListener("storage",e=>{
  if (e.key !== storageKey || unsaved || sheet.open) return;
  library = readLibrary(storageKey);
  if (route === "studio") {player.stop();studio();}
  if (route === "home") {player.stop();home();}
});
render();
