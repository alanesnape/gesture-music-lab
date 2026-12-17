import {workspace} from "./workspace.js";
import {mountDiscovery,searchAll,mood} from "./discovery.js";
import {createMini} from "./mini-player.js";
import {sections,createRouter} from "./router.js";
import {mountCreation} from "./creation.js";
import {mountEditor} from "./editor.js";
import {makeProject} from "./projects.js";
import {select,art} from "./components.js";
import {navigation, sheetMotion, pageMotion} from "./fluid.js?v=coda";
import { initAuth } from "./auth.js";
import { sidebar, accountSettings, cloudView } from "./account.js?v=studio-ui1";
import { selectMediaOwner } from "./take-store.js";
import { musicProfile } from "./profile.js";
import {noteName,speeds} from "./preferences.js";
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
const router=createRouter();
const firstSong = templateById("blue-hour") || templates[0];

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
let tryProfile=null,activeProject;
let library = readLibrary(storageKey), song = firstSong, settings = initial(song);
let dispose, noticeTimer, route = "", lastSection = "explore";
let unsaved = false, retake = null, unsavedTake = null;
let unmountList = null;
const player = createPreview(playState, notify);
const work=workspace({storageKey,customKey,notify,go,library:()=>library,persist});
const mini=createMini({host:$("#mini"),player,play:work.play});
function context(){
  return {main,sheet,dialog,notify,storageKey,customKey,account,library,signal:routeLife.signal,
    saveVersion,persist,player,mini,render,go,back:router.back,...work,mood,preview:(p,opts)=>mini.preview(p,opts),
    share:p=>navigator.share?.({title:p.name,url:location.href.split("#")[0]+"#perform/"+p.song.id})};
}
function saveVersion(project,name){
  const item=itemFor(project.song,project.settings);
  item.name=(name.trim()||project.name).slice(0,100);
  const copy=makeProject(project.song,project.settings,{
    kind:"version",uid:item.uid,name:item.name,parentId:project.uid,
    rootId:project.rootId,guide:project.guide,theme:project.theme
  });
  const saved=work.projects.put(copy);
  if(!saved)return null;
  library.versions.unshift(item);
  if(!persist())notify("Saved on this device. Sync copy unavailable.");
  return saved;
}
function picker(){
  dialog("Start from a template",'<div class="song-choices">'+templates.map(t=>
    `<button data-pick="${t.id}">${art(t,"thumb")}<span>${esc(t.title)}<small>${esc(t.style)} · ${t.difficulty}</small></span>${icon("ChevronRight",17)}</button>`
  ).join("")+"</div>");
  for(const b of sheet.querySelectorAll("[data-pick]")){
    b.onclick=()=>{sheet.close();work.remix(work.template(templateById(b.dataset.pick)));};
  }
}

function notify(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 3300);
}
function persist(success) {
  try {
    const raw=localStorage.getItem(storageKey);
    if(raw && !localStorage.getItem(storageKey+".before-v2")){
      // Preserve unrecognized v1 fields before the first write by this build.
      const before=JSON.parse(raw);
      if(!before||typeof before!=="object"||Array.isArray(before))throw Error("Invalid library");
      localStorage.setItem(storageKey+".before-v2",raw);
    }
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
function heading(title, tools = "") {
  document.title = title + " · Gesture Music Lab";
  return `<header class="top"><h1>${esc(title)}</h1>${tools}</header>`;
}
function sectionHead(title, action = "") {
  return `<div class="section-head"><h2>${title}</h2>${action}</div>`;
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
  mini.update(key,step);
  document.dispatchEvent(new CustomEvent("gml-preview",{detail:{key,step}}));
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
function perform(free) {
  const t = free ? "Free Play" : activeProject.name;
  const back = `<a class="link return" href="#${free ? "create" : "edit/"+activeProject.uid}">${icon("ChevronLeft",18)}${free ? "Create" : "Edit Arrangement"}</a>`;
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
      activeProject=makeProject(template,restored);
    }
    retake = session;
    if(session.free)go("create/free");else work.play(activeProject);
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
        tryProfile=next;sheet.close();go("edit/"+btn.dataset.trySong);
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
    refresh(){library=readLibrary(storageKey);}}).catch(()=>{
      if(route==="cloud") notify("Couldn’t open your private Studio. Please sign in again.");
    });
}
$("nav").insertAdjacentHTML("beforeend",sections.map(([id,symbol,label])=>
  `<a href="#${id}">${icon(symbol,21)}<span>${label}</span></a>`).join(""));
const nav=navigation($("nav"));
const switchPage=pageMotion(main,sections.map(([key])=>key));
const modal=sheetMotion(sheet);
let routeLife = new AbortController();
function render() {
  const previous=route, previousId=song.id;
  routeLife.abort(); routeLife = new AbortController();
  if (sheet.open) sheet.close();
  dispose?.(); dispose = null;
  const {page,id,y}=router.read();
  route=page;
  if(["perform","free","edit","take"].includes(route)||!mini.project)player.stop();
  if (["edit","perform"].includes(route)) {
    try {
      activeProject=work.restore(id);
      if(route==="edit"){
        if(templateById(id)||activeProject.kind==="version"||id==="custom"){
          const original=activeProject;
          activeProject=makeProject(original.song,original.settings,{
            name:original.name,guide:original.guide,theme:original.theme,
            parentId:original.uid,rootId:original.rootId
          });
          // Keep the same history entry when turning an immutable source into a draft.
          if(work.projects.put(activeProject)){
            const path="edit/"+activeProject.uid;
            history.replaceState({...history.state,path},"","#"+path);
          }
        }
        work.projects.markOpened(activeProject);
      }
      song=activeProject.song;settings=activeProject.settings;
    }catch{route="explore";notify("This arrangement isn’t available. Choose one from Explore.");}
  }
  if (sections.some(([key])=>key===route)) lastSection = route;
  nav(["take","profile","cloud"].includes(route) ? "studio" : route==="free" ? "create" :
      ["edit","perform"].includes(route) ? (id==="custom" && lastSection==="explore" ? "create" : lastSection) : route);
  const pages = {
    explore:()=>mountDiscovery(context(),page==="explore"?id:""),
    create:()=>mountCreation(context(),id),studio,profile,cloud:cloudPage,
    take:()=>review(id),
    edit:()=>{mountEditor(context(),activeProject,tryProfile);tryProfile=null;},
    perform:()=>perform(false),free:()=>perform(true)
  };
  if (!Object.hasOwn(pages,route)) { route = "explore"; nav(route); }
  const top=y;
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
  if(d.action==="search"){
    searchAll();
    if(location.hash==="#explore/templates"){render();$("#search")?.focus();}
    else {window.addEventListener("hashchange",()=>$("#search")?.focus(),{once:true});go("explore/templates");}
    return;
  }
  if(el.matches("a[href]") && el.getAttribute("href")===location.hash && !e.metaKey && !e.ctrlKey){
    e.preventDefault(); scrollTo({top:0}); return;
  }
  if (d.preview) return mini.preview(work.template(templateById(d.preview)));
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
  if(d.historyItem||d.open) {
    const v=[...library.history,...library.versions,...library.recent].find(i=>i.uid===(d.historyItem||d.open));
    if(v)work.edit(work.legacy(v));
    return;
  }
  if (d.manage) {
    const item = library.versions.find(v=>v.uid===d.manage);
    return item ? editItem(item,false) : notify("This version is no longer available.");
  }
  switch(d.action) {

    case "preferences": preferences(); break;
    case "clear-history": clearHistory();break;
    case "close": modal.dismiss(); break;
    case "picker": picker();break;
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
  if(route==="studio") render();

});
render();
