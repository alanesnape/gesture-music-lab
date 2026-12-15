import { templates } from "./catalog.js";
import { arrange, customTemplate } from "./arrange.js";
import { createPreview } from "./preview.js";
import { mountStage } from "./stage.js";
import { icon } from "./icons.js";
import { mountRecording } from "./recording.js";
import { mountTake, mountTakes, mountUnsaved } from "./takes.js";
import { tones, templateById, initial, chordText, signed, escapeHTML as esc, storageKey,
  restoreSong, readLibrary, itemFor, matches } from "./library.js";

const $ = s => document.querySelector(s);
const main = $("#content"), sheet = $("#sheet"), notice = $("#notice");
const sections = [
  ["home","House","Home"], ["explore","Compass","Explore"], ["create","CirclePlus","Create"],
  ["studio","LibraryBig","My Studio"], ["messages","MessageCircle","Messages"]
];
const artIds = ["blue-hour","sunroom","night-drive","after-rain","sunday-coffee","paper-moons","tidal-glass","electric-bloom"];
const feature = templates[0];
const defaults = () => ({query:"",style:"",level:""});
let filters = defaults(), library = readLibrary(), song = feature, settings = initial(song), selected = 0;
let dispose, noticeTimer, customText = "", tab = "for-you", route = "", lastSection = "explore";
let lastEditor = "", unsaved = false, retake = null, unsavedTake = null;
let unmountList = null;
const player = createPreview(playState, notify);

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
  const i = artIds.indexOf(t.id);
  return `<span aria-hidden="true" class="cover ${i < 0 ? "guitar" : "album"} ${size}" style="--x:${(i % 4) * 100 / 3}%;--y:${i >= 4 ? 100 : 0}%"></span>`;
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
  for (const b of document.querySelectorAll("[data-preview]")) {
    const active = b.dataset.preview === key;
    if (b.getAttribute("aria-pressed") === String(active)) continue;
    b.setAttribute("aria-pressed", String(active));
    b.setAttribute("aria-label", (active ? "Stop " : "Preview ") + b.dataset.title);
    b.innerHTML = playIcon(active) + (b.classList.contains("disc") ? "" : `<span>${active ? "Stop" : "Preview"}</span>`);
  }
  if (key === "editor" && step) {
    selected = step.index;
    showPose();
  }
  const readout = $("#preview-status");
  if (readout) readout.textContent = key && step ? "Playing " + step.chord : "";
}
function saveControl(t) {
  const saved = library.bookmarks.includes(t.id);
  const label = (saved ? "Remove bookmark for " : "Bookmark ") + t.title;
  return `<button class="round save" aria-label="${esc(label)}" title="${esc(label)}" aria-pressed="${saved}" data-bookmark="${t.id}">${icon("Bookmark",20)}</button>`;
}
function card(t) {
  return `<article class="tile">
    <div class="sleeve"><a href="#edit/${t.id}" aria-label="Use ${esc(t.title)} template">${art(t)}</a>${playButton(t)}</div>
    <div class="caption"><a href="#edit/${t.id}"><h3>${esc(t.title)}</h3><p>${t.style} · ${tones[t.tone]}</p></a>${saveControl(t)}</div>
  </article>`;
}
const grid = items => `<div class="grid">${items.map(card).join("")}</div>`;
function hero() {
  return `<section class="hero" aria-label="Featured template">
    <div class="hero-copy"><div class="eyebrow">Featured template</div>
    <h2>Remember Me</h2><p>Nylon Guitar<span>·</span>4 phrases<span>·</span>Self-paced</p>
    <div class="actions"><a class="btn white" href="#edit/remember-me">Use Template</a>${playButton(feature,"hero")}</div></div>
    ${saveControl(feature)}</section>`;
}
function explore() {
  main.innerHTML = heading("Explore",`<label class="search">${icon("Search",19)}
    <input type="search" id="search" placeholder="Search templates, styles, sounds" aria-label="Search templates" maxlength="120" value="${esc(filters.query)}"></label>`) +
    `<div id="feature">${hero()}</div><section class="shelf">
      ${sectionHead('Official Templates',`<div class="filters">
      ${select("Style","style",[["","All styles"],...[...new Set(templates.map(t => t.style))].sort().map(s => [s,s])],filters.style)}
      ${select("Difficulty","level",[["","All levels"],["Easy","Easy"],["Intermediate","Intermediate"]],filters.level)}</div>`)}
      <div id="results"></div></section>`;
  $("#search").oninput = e => { filters.query = e.target.value; filter(); };
  for (const id of ["style","level"]) $("#"+id).onchange = e => { filters[id] = e.target.value; filter(); };
  filter();
}
function filter() {
  player.stop();
  const filtered = Boolean(filters.query.trim() || filters.style || filters.level);
  $("#feature").hidden = filtered;
  const results = (filtered ? templates : templates.slice(1)).filter(t => matches(t, filters.query, filters.style, filters.level));
  $(".shelf h2").textContent = filtered ? (results.length === 1 ? "1 template" : results.length + " templates") : "Official Templates";
  $("#results").innerHTML = (filtered ? '<button class="link" data-action="clear">Clear filters</button>' : "") +
    (results.length ? grid(results) : '<p class="empty">No matching templates. Try a different title, instrument or style.</p>');
}
function home() {
  const recent = library.recent.slice(0,3);
  const preferred = new Set([library.freeTone, ...library.versions.map(v=>v.settings.tone),
    ...library.bookmarks.map(id=>templateById(id).tone)]);
  const easy = templates.slice(1).filter(t => t.difficulty === "Easy")
    .sort((a,b)=>Number(preferred.has(b.tone))-Number(preferred.has(a.tone))).slice(0,4);
  main.innerHTML = heading("Home") + `<div class="tabs">${[["for-you","For You"],["following","Following"]].map(([id,label]) =>
    `<button data-tab="${id}" aria-pressed="${id===tab}">${label}</button>`).join("")}</div>` +
    (tab === "following" ? `<div class="empty"><h2>No followed creators</h2><p>Following and community posts need a connected account. You can play the official collection as a guest.</p><a href="#explore" class="btn primary">Explore Templates</a></div>` :
    `${recent.length ? sectionHead("Continue playing") + rows(recent) : hero()}
    ${sectionHead("Easy to play",'<a class="link" href="#explore">Explore all</a>')}${grid(easy)}
    <div class="empty"><h2>Community</h2><p>No public performances here yet. Start with a template or play a chord of your own.</p><a href="#free" class="btn">Open Free Play</a></div>`);
}
function create() {
  main.innerHTML = heading("Create") + `
    <div class="create-pair">
      <a class="create-option" href="#explore">${icon("ListMusic",30)}<h2>Use a template</h2><p>Pick a song and make it yours.</p></a>
      <a class="create-option night" href="#free">${icon("AudioLines",30)}<h2>Free Play</h2><p>Play with your hands or tap a chord.</p></a>
    </div>
    <form id="chords" class="panel">${sectionHead("Enter your chords")}
      <label for="progression">Separate chords with spaces. Start each phrase on a new line.</label>
      <textarea id="progression" rows="3" spellcheck="false" placeholder="C Am&#10;F G7 C" maxlength="4096">${esc(customText)}</textarea>
      <p class="error" role="alert"></p><div class="actions"><button class="btn primary">Make Arrangement</button>
      <button class="link" type="button" data-action="example">Try an example</button></div>
    </form>${sectionHead("Start with a sound")}${grid(templates.slice(1,5))}`;
  $("#chords").onsubmit = e => {
    e.preventDefault();
    customText = $("#progression").value;
    try {
      const t = customTemplate(customText);
      cacheChords(customText);
      song = t;
      lastEditor = "";
      go("edit/custom");
    } catch (err) { $(".error").textContent = err.message; }
  };
}
function editor() {
  const a = arrange(song, settings);
  const canOptimize = arrange(song,{...settings,optimize:true}).movementCost < arrange(song,{...settings,optimize:false}).movementCost;
  const timing = song.timing === "preview" ? "Preview rhythm only. Play at your own pace." : "Original tempo · " + song.bpm + " BPM";
  main.innerHTML = `<div class="back"><a class="link" href="#${lastSection}">${icon("ChevronLeft",18)}${sections.find(s=>s[0]===lastSection)?.[2]||"Explore"}</a></div>
    <div class="editor-title">${art(song,"small")}<div><p class="overline">${song.style} · ${song.difficulty}</p><h1>${esc(song.title)}</h1>
      <p>${esc(song.description)}</p></div></div>
    <div id="preview-status" role="status"></div><div class="edit-actions actions"><a class="btn primary" href="#perform/${song.id}">${icon("Hand",19)}Start Playing</a>
      ${playButton(song,"edit","editor")}<button class="btn" data-action="save">${icon("Bookmark",18)}Save Version</button></div>
    <div class="workbench">
      <section class="panel control-panel">${sectionHead("Personalize",'<button class="link" data-action="reset">Reset</button>')}
        <div class="pitch"><b>Singing pitch</b><div class="stepper">
          <button data-shift="-1" aria-label="Lower" ${settings.shift <= -12 ? "disabled":""}>${icon("Minus",16)}Lower</button>
          <output aria-label="Semitones">${signed(settings.shift)}</output>
          <button data-shift="1" aria-label="Higher" ${settings.shift >= 12 ? "disabled":""}>Higher${icon("Plus",16)}</button></div>
          <small>One step changes the pitch by one semitone.</small></div>
        <div class="rule">Sound${select("Sound","tone",Object.entries(tones),settings.tone)}</div>
        <div class="rule">Preview speed${select("Preview speed","rate",[.5,.75,1,1.25,1.5].map(n=>[n,n+"×"]),settings.rate)}</div>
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
  showPose();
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
  player.stop();
  editor();
  $(target)?.focus({preventScroll:true});
  if (replay) preview("editor");
}
function preview(key) {
  const t = templateById(key);
  const a = t ? arrange(t) : arrange(song,settings);
  player.play(key, a.steps, t ? t.tone : settings.tone, t ? 1 : settings.rate);
}
function perform(free) {
  const t = free ? "Free Play" : song.title;
  main.innerHTML = heading(t) + `<div id="player"></div>
    <a class="link return" href="#${free ? "create" : "edit/"+song.id}">${icon("ChevronLeft",18)}${free ? "Create" : "Edit Arrangement"}</a>`;
  const previous = retake;
  retake = null;
  const score = free ? null : arrange(song,settings);
  dispose = mountStage($("#player"), score, {
    tone:previous?.tone || (free ? library.freeTone : settings.tone),
    rate:free ? 1 : settings.rate, key:previous?.key || "C",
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
    const item = itemFor(song,settings);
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
  main.innerHTML = heading("My Studio") + '<p class="local">Private to this browser. Clearing site data removes your saved music.</p><div id="recording-list"></div>' +
    (library.versions.length ? sectionHead("Saved Versions") + rows(library.versions,true) : "") +
    (library.bookmarks.length ? sectionHead("Saved Templates") + grid(library.bookmarks.map(templateById)) : "") +
    (library.recent.length ? sectionHead("Recently Opened",'<button class="link" data-action="clear-recent">Clear history</button>') + rows(library.recent) : "") +
    (!library.versions.length && !library.bookmarks.length ? `<div id="arrangement-empty"><div class="empty"><h2>Save your first arrangement</h2>
    <p>Choose a template, adjust the sound and select Save Version to keep it here.</p>
    <a class="btn primary" href="#create">Create Music</a></div>${sectionHead("Templates to try")}${grid(templates.slice(1,5))}</div>` : "");
  unmountList = mountTakes($("#recording-list"),{notify,signal:routeLife.signal});
}
function dialog(title, body) {
  sheet.innerHTML = `<div class="dialog-head"><h2 id="sheet-title">${esc(title)}</h2><button class="round" aria-label="Close" data-action="close">${icon("X")}</button></div>${body}`;
  if (!sheet.open) sheet.showModal();
}
function editItem(item, createNew) {
  dialog(createNew ? "Save to My Studio" : "Manage Version",`
    <form id="name-form"><label for="name">Version name</label><input required maxlength="72" id="name" value="${esc(item.name)}">
      <p class="muted">Only on this device · ${tones[item.settings.tone]} · ${signed(item.settings.shift)} semitones</p>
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
  dialog("Guest Settings",`<p>Templates, versions, recordings and drafts stay in this browser. Anyone using this browser profile can open them.</p>
    <label class="rule">Free Play sound${select("Free Play sound","preferred-tone",Object.entries(tones),library.freeTone)}</label>
    <div class="actions"><button class="btn primary" id="prefs-save">Done</button><a class="link" href="#studio" data-action="close">My Studio</a></div>`);
  $("#prefs-save").onclick = () => {
    library.freeTone = $("#preferred-tone").value;
    sheet.close(); persist("Free Play preference saved.");
  };
}
function messages() {
  main.innerHTML = heading("Messages") + `<div class="messages">
    <section><h2>Conversations</h2><p>No conversations yet. In-app messaging is unavailable in guest mode.</p></section>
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
  try { sessionStorage.setItem("gml.chords", value); }
  catch { notify("This chord sheet is available until you reload."); }
}
function setSong(id) {
  if (lastEditor && lastEditor === id) return;
  const next = id === "custom" ? customTemplate(customText || sessionStorage.getItem("gml.chords")) : templateById(id);
  if (!next) throw new Error("Template unavailable");
  song = next;
  settings = initial(song); selected = 0; lastEditor = id;
}
function nav(section) {
  $("nav").innerHTML = sections.map(([id,symbol,label])=>
    `<a href="#${id}" ${id===section?'aria-current="page"':""}>${icon(symbol,22)}${label}</a>`).join("");
}
let routeLife = new AbortController();
function render() {
  routeLife.abort(); routeLife = new AbortController();
  if (sheet.open) sheet.close();
  player.stop();
  dispose?.(); dispose = null;
  const [page,id] = location.hash.slice(1).split("/");
  route = page || "explore";
  if (route === "content") {
    history.replaceState(null,"",location.pathname);
    route = "explore";
  }
  if (["edit","perform"].includes(route)) {
    try { setSong(id); }
    catch { route = "explore"; notify("This template isn’t available. Choose one from Explore."); }
  }
  if (sections.some(([key])=>key===route)) lastSection = route;
  nav(route === "take" ? "studio" : ["edit","perform","free"].includes(route) ? "create" : route);
  const pages = {home,explore,create,studio,messages,take:()=>review(id),edit:editor,perform:()=>perform(false),free:()=>perform(true)};
  if (!Object.hasOwn(pages,route)) { route = "explore"; nav(route); }
  pages[route]();
  window.scrollTo(0,0);
  main.focus({preventScroll:true});
}
$("#account").innerHTML = `<button data-action="preferences" aria-label="Guest settings"><span class="avatar">${icon("UserRound",21)}</span>
 <span class="guest"><b>Guest</b><small>On this device</small></span>${icon("Settings",19)}</button>`;
$(".skip").onclick = e => {e.preventDefault(); main.focus();};
document.addEventListener("click",e=>{
  const el = e.target.closest("a,button");
  if (!el || el.disabled) return;
  const d = el.dataset;
  if (el.getAttribute("href") === "#explore" && route === "explore") { filters=defaults(); explore(); }
  if (d.preview) return preview(d.preview);
  if (d.tab) { tab = d.tab; player.stop(); home(); main.querySelector('[data-tab="'+tab+'"]').focus({preventScroll:true}); return; }
  if (d.bookmark) {
    const saved = library.bookmarks.includes(d.bookmark);
    if (saved) library.bookmarks = library.bookmarks.filter(v=>v!==d.bookmark);
    else library.bookmarks.unshift(d.bookmark);
    persist(saved?"Removed from My Studio.":"Template saved to My Studio.");
    if (route === "studio") { player.stop(); studio(); }
    else {
      el.outerHTML = saveControl(templateById(d.bookmark));
      $('[data-bookmark="'+d.bookmark+'"]')?.focus({preventScroll:true});
    }
    return;
  }
  if (d.shift) {
    settings.shift = Math.min(12, Math.max(-12,settings.shift+Number(d.shift)));
    refreshEditor('[data-shift="'+d.shift+'"]'); return;
  }
  if (d.stepIndex !== undefined) {
    selected = Number(d.stepIndex);
    showPose();
    player.play("chord-"+selected,[{...arrange(song,settings).steps[selected],durationMs:1350}],settings.tone);
    return;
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
    case "close": sheet.close(); break;
    case "example": $("#progression").value="C Am\nF G7 C"; $("#progression").focus(); break;
    case "reset": settings=initial(song);selected=0;refreshEditor('[data-action="reset"]');break;
    case "save": editItem(itemFor(song,settings),true); break;
    case "clear-recent": library.recent=[]; persist("History cleared."); studio(); break;
  }
});
window.addEventListener("hashchange",render);
window.addEventListener("pagehide",()=>{dispose?.();dispose=null;});
window.addEventListener("pageshow",e=>{if(e.persisted) render();});
window.addEventListener("storage",e=>{
  if (e.key !== storageKey || unsaved || sheet.open) return;
  library = readLibrary();
  if (route === "studio") {player.stop();studio();}
});
render();
