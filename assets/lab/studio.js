import { arrange } from "./arrange.js";
import { art, empty, select, subnav } from "./components.js";
import { icon } from "./icons.js?v=studio-ui1";
import { chordText, escapeHTML as esc, templateById, tones } from "./library.js";
import { listTakes, getTake, updateTake, deleteTake } from "./take-store.js";

const kinds = {draft:"Draft",project:"Project",remix:"Remix",version:"Version"};
const dates = new Intl.DateTimeFormat("en",{month:"short",day:"numeric",year:"numeric"});
const duration = ms => {
  const seconds=Math.round(ms/1000);
  return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
};
const mode = take => take.rhythm===true || take.session?.rhythm===true ? "Rhythm game" :
  take.mode==="audio"?"Audio":take.mode==="camera"?"Camera video":"Visualizer video";

function arrangement(p,label=kinds[p.kind],date=p.savedAt,editable=false) {
  const detail=[label,tones[p.settings.tone],Math.round(p.song.bpm*p.settings.rate)+" BPM"].join(" · ");
  return {p,name:p.name,detail,date,editable,search:[p.name,detail,p.song.title,p.song.style,chordText(p.song)].join(" ")};
}
function clip(take) {
  const status=!take.complete?"Recoverable draft":take.status==="saved"?"Private":"Draft";
  const detail=[status,mode(take),take.durationMs && duration(take.durationMs)].filter(Boolean).join(" · ");
  return {take,name:take.title,detail,date:take.createdAt,
    search:[take.title,detail,tones[take.session?.tone]].join(" ")};
}
function projectSections(ctx,takes) {
  const {projects,library}=ctx;
  const all=projects.list(), stored=new Map(all.map(p=>[p.uid,p]));
  // Old cloud versions and their local, richer snapshots share one UID.
  for(const v of library.versions)if(!stored.has(v.uid))stored.set(v.uid,ctx.legacy(v));
  const current=[], versions=[];
  for(const p of stored.values()){
    (p.kind==="version"?versions:current).push(arrangement(p,kinds[p.kind],p.savedAt,true));
  }
  const previous=library.history.filter(v=>!stored.has(v.uid)).map(v=>arrangement(ctx.legacy(v),"Earlier edit"));
  const opened=projects.opened(), played=projects.played();
  // V1 recorded a visit before the first note. Only V2 has audible evidence.
  const earlier=library.recent.filter(v=>![...opened,...played].some(p=>
    p.song.id===v.id && chordText(p.song)===v.chords));
  const visit=(p,stamp)=>arrangement(stored.get(p.uid)||p,templateById(p.uid)?"Template":kinds[p.kind],stamp);
  return [
    ["In progress",current],["Versions",versions],["Arrangement history",previous,true],
    ["Recently Opened",opened.map(p=>visit(p,p.openedAt)).concat(earlier.map(v=>arrangement(ctx.legacy(v),"Earlier visit"))),true],
    ["Recently Played",played.map(p=>visit(p,p.playedAt)),true],
    ["Recently Recorded",takes.slice(0,3).map(clip),true]
  ];
}

function row(item,index) {
  const {p,take,name,date,detail}=item;
  const text=`<span class="st-copy"><b>${esc(name)}</b><small>${esc(detail)}</small></span>`;
  const title=esc(name);
  const href=take?"#take/"+encodeURIComponent(take.id):"";
  const content=take?
    `<a class="st-open st-review" href="${href}"><span class="st-icon">${icon(take.mode==="audio"?"AudioLines":"Play",24)}</span>${text}</a>`:
    `<button data-studio-preview aria-label="Preview ${title}" class="st-cover">${art(p.song,"thumb")}<i></i></button>
     <button class="st-open" data-studio-open>${text}</button>`;
  return `<article class="st-track" data-studio-id="${index}">
    ${content}<small class="st-date">${date?dates.format(date):""}</small>
    ${take?`<a class="link st-continue" href="${href}">Review</a>`:'<button class="link st-continue" data-studio-play>Play This</button>'}
    <button class="round" data-studio-more aria-label="More options for ${title}">${icon("Ellipsis")}</button>
  </article>`;
}
function blank(tab) {
  if(tab==="saved")return empty("Nothing saved yet","Use the bookmark on a template or save a performance to find it here.",
    '<a class="btn primary" href="#explore">Explore music</a>');
  if(tab==="recordings")return empty("Ready for a first take?","Record a performance to play it back, trim it or export a copy.",
    '<a class="btn primary" href="#create/free">Open Free Play</a>');
  return `<section class="first-take"><div><h2>Make your first arrangement</h2>
    <p>Remix a template or start with a few chords. Your drafts and saved versions will appear here.</p>
    <a class="btn" href="#explore/templates">Browse Templates ${icon("MoveRight",18)}</a></div>
    <div class="jacket-stack">${["blue-hour","sunroom","after-rain"].map(id=>art(templateById(id))).join("")}</div></section>`;
}

function download(blob,name) {
  const a=document.createElement("a");
  a.download=name.replace(/[\\/:*?"<>|\x00-\x1f]/g,"_");
  a.href=URL.createObjectURL(blob);
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function exportChords(p) {
  const score=arrange(p.song,p.settings);
  const content=[p.name,tones[p.settings.tone],"Hand map "+score.mappingKey,
    Math.round(p.song.bpm*p.settings.rate)+" BPM","",
    ...score.phrases.map(row=>row.map(step=>step.chord+" ("+step.beats+")").join("  ")),"",p.song.source];
  download(new Blob([content.join("\n")],{type:"text/plain;charset=utf-8"}),p.name+" chords.txt");
}
async function exportTake(take,signal) {
  const media=await getTake(take.id);
  if(signal.aborted)return;
  if(!media?.blob?.size)throw Error();
  const mime=(media.mime||media.blob.type).split(";")[0];
  const suffix={"video/mp4":"mp4","audio/mp4":"m4a","audio/wav":"wav","audio/ogg":"ogg"}[mime]||"webm";
  download(media.blob,take.title+"."+suffix);
}

// Write the legacy mirror first. If the local score write fails, roll back
// the mirror so a later sync cannot silently lose a still-present version.
function changeProject(ctx,p,name) {
  const {library,projects}=ctx;
  const local=projects.get(p.uid), versions=library.versions;
  const mirrored=versions.some(v=>v.uid===p.uid);
  if(!local && !mirrored)return false;
  if(mirrored) {
    library.versions=name?versions.map(v=>v.uid===p.uid?{...v,name}:v):versions.filter(v=>v.uid!==p.uid);
    if(!ctx.persist()){library.versions=versions;return false;}
  }
  const ok=name?(!local || projects.put({...local,name})):projects.remove(p.uid);
  if(!ok && mirrored){library.versions=versions;ctx.persist();}
  if(ok && !name)ctx.forget?.(p.uid);
  return !!ok;
}

export function mountStudio(ctx,tab="") {
  const {main,signal,sheet,library,notify,dialog,mini,player}=ctx;
  const $=s=>main.querySelector(s);
  const modal=s=>sheet.querySelector(s);
  document.title="My Studio · GestureLab";
  main.innerHTML=subnav("studio",tab,"My Studio");
  if(tab==="published"){
    main.insertAdjacentHTML("beforeend",empty("Publishing isn’t connected",
      "Your recordings stay private. Open one to export or share a file directly.",
      '<a class="btn primary" href="#studio/recordings">View Recordings</a>'));
    return;
  }
  const favoriteKey=ctx.storageKey+".favoriteTakes";
  const temporary=tab==="recordings"&&ctx.temporary?.size?[...ctx.temporary]:[];
  const title=tab==="saved"?"Saved":tab==="recordings"?"Recordings":"Projects";
  main.insertAdjacentHTML("beforeend",`<div class="st-head">
      <label class="st-search">${icon("Search",18)}
        <input id="studio-search" type="search" aria-label="Search ${title}" placeholder="Search ${title.toLowerCase()}">
      </label>
      ${select("Sort by","studio-sort",[["recent","Newest first"],["oldest","Oldest first"],["title","Title A–Z"]],"recent")}
      ${!tab?'<a class="btn primary" href="#create">'+icon("Plus",17)+' New project</a>':""}
    </div>
    <div class="st-privacy"><span>Private in this browser</span>
      ${ctx.account?'<a href="#cloud">Cloud Sync</a>':""}
      ${!tab?'<button class="link" data-action="notes">'+icon("NotebookPen",16)+' Private notes</button>':""}
    </div>
    ${temporary.length?`<section class="st-recovery"><h2>Only in this tab</h2>
      <p>These recordings couldn’t be stored. Save or export them before closing this tab.</p>
      ${temporary.map(([id,t])=>`<a class="link" href="#take/${encodeURIComponent(id)}">Recover ${esc(t.title||"recording")} ${icon("ChevronRight",17)}</a>`).join("")}</section>`:""}
    <p id="st-warning" role="status"></p><div id="st-library" aria-busy="true"></div>`);
  const host=$("#st-library"),search=$("#studio-search"),sort=$("#studio-sort");
  let takes=[], items=[], loadId=0, groups=[], failed=false;
  function favorites(){
    const values=JSON.parse(localStorage.getItem(favoriteKey)??"[]");
    if(!Array.isArray(values)||values.some(value=>typeof value!=="string"))throw Error();
    return new Set(values);
  }
  function favoriteTake(t,enabled){
    const ids=favorites();
    if(enabled)ids.add(t.id);else ids.delete(t.id);
    localStorage.setItem(favoriteKey,JSON.stringify([...ids]));
  }
  function rebuild(){
    let unreadable=false;
    if(tab==="recordings")groups=[["Recently Recorded",takes.map(clip)]];
    else if(tab==="saved"){
      const templates=library.bookmarks.map(templateById).filter(Boolean).map(t=>arrangement(ctx.template(t),"Template",0));
      const saved=[];
      let ids=new Set();
      try{ids=favorites();}catch{unreadable=true;}
      try{
        for(const p of ctx.favorites()){
          try{
            arrange(p.song,p.settings);
            saved.push(arrangement(ctx.projects.get(p.uid)||p,"Arrangement"));
          }catch{unreadable=true;}
        }
      }catch{unreadable=true;}
      groups=[["Templates",templates],["Favorite arrangements",saved],
        ["Performances",takes.filter(t=>ids.has(t.id)).map(clip)]];
    }else groups=projectSections(ctx,takes);
    $("#st-warning").textContent=failed?"Recording storage is unavailable. Check browser permissions.":
      unreadable?"Some saved items could not be read. The original data is still in this browser.":"";
    paint();
  }
  function paint(){
    const query=search.value.trim().toLowerCase();
    const order=sort.value;
    const open=new Set(Array.from(host.querySelectorAll("details[open]"),e=>e.dataset.section));
    const regular=groups.some(([,rows,fold])=>!fold && rows.length);
    const populated=groups.some(([,rows])=>rows.length);
    items=[];
    let html="";
    for(const [name,rows,fold] of groups){
      const matches=rows.filter(item=>item.search.toLowerCase().includes(query));
      if(!matches.length)continue;
      if(order==="title")matches.sort((a,b)=>a.name.localeCompare(b.name,"en",{sensitivity:"base",numeric:true}));
      else {
        matches.sort((a,b)=>b.date-a.date);
        if(order==="oldest")matches.reverse();
      }
      const list=matches.map(item=>row(item,items.push(item)-1)).join("");
      const heading=`${name} <small>${matches.length}</small>`;
      html+=fold?`<details class="st-section" data-section="${name}" ${query||!regular||open.has(name)?"open":""}>
        <summary>${heading}</summary>${list}</details>`:
        `<section class="st-section"><h2>${heading}</h2>${list}</section>`;
    }
    $(".st-head").hidden=!populated && !query;
    host.innerHTML=html||(query?empty("No matches","Try a different title or instrument.",
      '<button class="btn" id="st-clear">Clear search</button>'):temporary.length||failed?"":blank(tab));
    host.setAttribute("aria-busy","false");
    if($("#st-clear"))$("#st-clear").onclick=()=>{search.value="";paint();search.focus();};
    updatePreview();
  }
  function updatePreview(){
    for(const b of host.querySelectorAll("[data-studio-preview]")){
      const {p}=items[b.closest("[data-studio-id]").dataset.studioId];
      const on=mini.project?.uid===p.uid&&!mini.paused;
      if(b.getAttribute("aria-pressed")===String(on))continue;
      b.setAttribute("aria-pressed",on);
      b.setAttribute("aria-label",(on?"Pause ":"Preview ")+p.name);
      b.querySelector("i").innerHTML=icon(on?"Pause":"Play",16);
    }
  }
  async function refresh(){
    const serial=++loadId;
    try{
      const rows=await listTakes();
      if(signal.aborted||serial!==loadId)return;
      takes=rows.filter(t=>!ctx.temporary?.has(t.id));
      failed=false;
    }catch{
      if(signal.aborted||serial!==loadId)return;
      failed=true;
    }
    rebuild();
  }

  function manage(item,rename){
    const {p,take,name}=item;
    const kind=take?"recording":p.kind==="version"?"version":"project";
    dialog(rename?"Rename "+kind:"Delete "+kind+"?",`<form id="st-manage">
      ${rename?`<label for="name">Name</label><input required id="name" value="${esc(name)}" maxlength="100">`:
        `<p>“${esc(name)}” will be removed from this browser. ${take?"This includes the recorded file.":"Other versions and recordings will be kept."}</p>`}
      <p role="alert"></p>
      <div class="actions"><button type="submit" class="btn ${rename?"primary":"destructive"}" id="${rename?"confirm-rename":"confirm-delete"}">${rename?"Rename":"Delete"}</button>
      <button type="button" class="link" data-action="close">Cancel</button></div>
    </form>`);
    if(rename)modal("#name").select();
    const form=modal("#st-manage");
    form.onsubmit=async event=>{
      event.preventDefault();
      const value=rename?modal("#name").value.trim():null;
      if(rename&&!value){modal("#name").focus();return;}
      if(event.submitter)event.submitter.disabled=true;
      try{
        if(take){
          if(rename)await updateTake(take.id,{title:value});
          else {
            await deleteTake(take.id);
            try{favoriteTake(take,false);}catch{/* A stale favorite cannot recreate the file. */}
          }
        }else if(!changeProject(ctx,p,value))throw Error();
        if(signal.aborted)return;
        if(!rename && p && mini.project?.uid===p.uid)player.stop();
        if(form.isConnected)sheet.close();
        notify(rename?"Name updated.":"Deleted from this browser.");
        if(take)refresh();else rebuild();
      }catch{
        if(event.submitter)event.submitter.disabled=false;
        form.querySelector("[role=alert]").textContent="Couldn’t update this item. Check your browser storage.";
      }
    };
  }

  function menu(item){
    const {p,take,name,editable}=item;
    const button=(id,label,glyph)=>`<button data-studio-action="${id}">${icon(glyph,19)}${label}</button>`;
    let saved;
    try{saved=take?favorites().has(take.id):ctx.saved(p);}catch{saved=null;}
    dialog(name,`<div class="st-menu">
      ${take?`<a href="#take/${encodeURIComponent(take.id)}">${icon("Play",19)} Open recording</a>`:
        button("play","Play This","Hand")+button("edit",templateById(p.uid)?"Remix":"Edit arrangement","SlidersHorizontal")}
      ${take||editable?button("rename","Rename","Pencil"):""}
      ${p?button("duplicate","Duplicate","Copy"):""}
      ${saved!==null && (!take || (take.complete && take.status==="saved"))?button("favorite",saved?"Remove from Saved":"Add to Saved","Bookmark"):""}
      ${p?button("share","Share arrangement","Share2"):""}
      ${button("export",take?"Export recording":"Export chords","Download")}
      ${take||editable?button("delete","Delete","Trash2"):""}
    </div>`);
    modal(".st-menu").onclick=async event=>{
      const b=event.target.closest("[data-studio-action]");
      if(!b)return;
      const action=b.dataset.studioAction;
      if(action==="rename"||action==="delete")return manage(item,action==="rename");
      sheet.close();
      try{
        if(action==="play")ctx.play(p);
        if(action==="edit")templateById(p.uid)?ctx.remix(p):ctx.edit(p);
        if(action==="duplicate"){
          if(ctx.projects.duplicate(p)){notify("Copy added to Projects.");rebuild();}
        }
        if(action==="favorite"){
          if(take)favoriteTake(take,!saved);
          else ctx.save(p);
          rebuild();
        }
        if(action==="share")await ctx.share(p);
        if(action==="export")take?await exportTake(take,signal):exportChords(p);
      }catch(error){if(!signal.aborted && error.name!=="AbortError")notify("Couldn’t complete this action. Please try again.");}
    };
  }
  host.onclick=event=>{
    const b=event.target.closest("button[data-studio-preview],button[data-studio-play],button[data-studio-open],button[data-studio-more]");
    if(!b)return;
    const item=items[b.closest("[data-studio-id]").dataset.studioId];
    if(b.hasAttribute("data-studio-preview"))ctx.preview(item.p);
    else if(b.hasAttribute("data-studio-play"))ctx.play(item.p);
    else if(b.hasAttribute("data-studio-open"))templateById(item.p.uid)?ctx.play(item.p):ctx.edit(item.p);
    else menu(item);
  };
  search.oninput=sort.onchange=paint;
  document.addEventListener("gml-preview",updatePreview,{signal});
  window.addEventListener("gesturelab:takes",refresh,{signal});
  if(!tab)rebuild();
  refresh();
}
