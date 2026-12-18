import {openShare,mountShared,importShared} from "./sharing.js";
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
import {mountStudio} from "./studio.js";
import {privateNotes} from "./notes.js";
import { templates } from "./catalog.js";
import { createPreview } from "./preview.js?v=beat2";
import {beginPerformance,projectForRetake} from "./performance.js";
import { icon } from "./icons.js?v=studio-ui1";
import { mountTake, mountUnsaved } from "./takes.js?v=hold1";
import {tones, templateById, escapeHTML as esc, storageKey as guestKey, readLibrary, itemFor} from "./library.js";

const $ = s => document.querySelector(s);
const main = $("#content"), sheet = $("#sheet"), notice = $("#notice");
const router=createRouter();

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
let library=readLibrary(storageKey);
let dispose, noticeTimer, route = "", lastSection = "explore";
let unsaved=false,retake=null,reviewing="";
const temporary=new Map();
function protectTab(e){
  if(!temporary.size)return;
  e.preventDefault();e.returnValue=true;
}
const player = createPreview(playState, notify);
const work=workspace({storageKey,customKey,notify,go,library:()=>library,persist});
const mini=createMini({host:$("#mini"),player,play:work.play});
function context(){
  return {main,sheet,dialog,notify,storageKey,customKey,account,library,signal:routeLife.signal,
    temporary,saveVersion,persist,player,mini,render,go,repeatSession,back:router.back,...work,mood,preview:(p,opts)=>mini.preview(p,opts),
    share:p=>openShare(context(),p)};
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
function playState(key, step) {
  mini.update(key,step);
  document.dispatchEvent(new CustomEvent("gml-preview",{detail:{key,step}}));
}
function perform(free,sketch){
  const previous=retake;
  retake=null;
  dispose=beginPerformance({...context(),sketch},free?null:activeProject,previous,(media,stored)=>{
    if(!stored){
      temporary.set(media.id,media);
      window.addEventListener("beforeunload",protectTab);
    }
    go("take/"+media.id);
  });
}
function repeatSession(session){
  try{
    const project=projectForRetake(session);
    retake=session;
    if(project)work.play(project);else go("create/free");
  }catch{notify("This arrangement is unavailable. Your recording is still here.");}
}
function review(id) {
  document.title = "Recording · Gesture Music Lab";
  reviewing=id;
  const opts={signal:routeLife.signal,onRetake:repeatSession,notify,account,storageKey,
    back:()=>go("studio/recordings"),onStored(key){
      temporary.delete(key);
      if(!temporary.size)window.removeEventListener("beforeunload",protectTab);
    }};
  dispose=temporary.has(id)?mountUnsaved(main,temporary.get(id),opts):mountTake(main,id,opts);
}
function dialog(title, body) {
  sheet.innerHTML = `<div class="handle" aria-hidden="true"></div><div class="dialog-head"><h2 id="sheet-title">${esc(title)}</h2><button class="round" aria-label="Close" data-action="close">${icon("X")}</button></div>${body}`;
  modal.open();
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
  if(!account) return mountStudio(context(),"");
  document.title="Sync Studio · Gesture Music Lab";
  void cloudView(main,{account,key:storageKey,signal:routeLife.signal,dialog,sheet,
    refresh(){library=readLibrary(storageKey);}}).catch(()=>{
      if(route==="cloud") notify("Couldn’t open your private Studio. Please sign in again.");
    });
}
$('#sidebar [data-action="search"]').innerHTML = icon("Search", 21);
$("nav").insertAdjacentHTML("beforeend",sections.map(([id,symbol,label])=>
  `<a href="#${id}">${icon(symbol,21)}<span>${label}</span></a>`).join(""));
const nav=navigation($("nav"));
const switchPage=pageMotion(main,sections.map(([key])=>key));
const modal=sheetMotion(sheet);
let routeLife = new AbortController();
function render() {
  if(route==="take" && temporary.has(reviewing) && location.hash!=="#take/"+reviewing &&
    !confirm("This recording only exists in this tab. You can return through My Studio → Recordings until you close the tab. Leave the preview?")){
    retake=null;
    history.replaceState(null,"","#take/"+reviewing);
    return;
  }
  if(route && history.state?.path!==location.hash.slice(1)){
    clearTimeout(noticeTimer);
    notice.hidden=true;
  }
  const previous=route, previousId=activeProject?.song.id;
  // Hand off only the visible composer, never a stale draft from storage.
  const sketch=previous==="create" && main.querySelector("#progression")?.value.trim() ? {
    text:$("#progression").value, tone:$("#pad-tone").value,
    key:$("#pad-key").value, bpm:Number($("#pad-bpm").value)
  } : null;
  routeLife.abort(); routeLife = new AbortController();
  if (sheet.open) sheet.close();
  dispose?.(); dispose = null;
  const {page,id,y}=router.read();
  route=page;
  if(["perform","free","profile"].includes(route))player.release();
  else if(["edit","take"].includes(route)||!mini.project)player.stop();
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

    }catch{route="explore";notify("This arrangement isn’t available. Choose one from Explore.");}
  }
  if (sections.some(([key])=>key===route)) lastSection = route;
  nav(["take","profile","cloud"].includes(route) ? "studio" : route==="free" ? "create" :
      ["edit","perform"].includes(route) ? (id==="custom" && lastSection==="explore" ? "create" : lastSection) : route);
  const pages = {
    explore:()=>mountDiscovery(context(),page==="explore"?id:""),
    create:()=>mountCreation(context(),id),studio:()=>mountStudio(context(),id),profile,cloud:cloudPage,
    share:()=>mountShared(context(),id),take:()=>review(id),
    edit:()=>{mountEditor(context(),activeProject,tryProfile);tryProfile=null;},
    perform:()=>perform(false),free:()=>perform(true,sketch)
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
  switch(d.action) {
    case "preferences": preferences(); break;
    case "import": importShared(context());break;
    case "notes": privateNotes(context());break;
    case "close": modal.dismiss(); break;
    case "picker": picker();break;
  }
});
sheet.addEventListener("close",()=>{if(player.active?.startsWith("compare")) player.stop();});
window.addEventListener("hashchange",render);
window.addEventListener("pagehide",()=>{dispose?.();dispose=null;});
window.addEventListener("pageshow",e=>{if(e.persisted) render();});
window.addEventListener("storage",e=>{
  if(unsaved || sheet.open)return;
  if(route==="studio" && e.key?.startsWith(storageKey+".")){render();return;}
  if(e.key!==storageKey)return;
  library = readLibrary(storageKey);
  if(route==="studio") render();

});
render();
