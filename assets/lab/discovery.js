import { templates, newestFirst } from "./catalog.js";
import { arrange } from "./arrange.js";
import { cueImage, cues } from "./cues.js";
import { icon } from "./icons.js?v=studio-ui1";
import { art, subnav, select, empty } from "./components.js";
import { escapeHTML as esc, tones, matches, templateById } from "./library.js";
import { mountPerformances } from "./performances.js";

const moods={
  sunroom:"Peaceful","blue-hour":"Dreamy","night-drive":"Late Night","after-rain":"Cinematic",
  "sunday-coffee":"Nostalgic","paper-moons":"Romantic","tidal-glass":"Melancholic","electric-bloom":"Energetic",
  "first-light":"Peaceful","citrus-club":"Sunny","rose-window":"Romantic","cloud-drift":"Dreamy",
  "neon-steps":"Energetic","slow-orbit":"Cinematic","velvet-room":"Late Night","ember-train":"Energetic",
  "snow-globe":"Nostalgic","palm-radio":"Sunny","tape-loop":"Melancholic",sandcastle:"Peaceful"
};
export const mood=song=>moods[song.id]||song.mood||song.style;
const seconds=s=>Math.round(60*s.beats.flat().reduce((a,b)=>a+b,0)/s.bpm);
const length=s=>seconds(s)<12?"Under 12s":seconds(s)<16?"12–15s":"16s or more";
const facets={Mood:mood,Genre:s=>s.style,Instrument:s=>tones[s.tone],Difficulty:s=>s.difficulty,Duration:length};
export const filters={query:"",Mood:"",Genre:"",Instrument:"",Difficulty:"",Duration:"",layout:"grid"};
try {if(localStorage.getItem("gml.collection.view")==="list")filters.layout="list";} catch {}
function filterBy(facet,value){
  for(const k of ["query",...Object.keys(facets)])filters[k]=k===facet?value:"";
}

function detailActions(p,ctx){
  const key=esc(p.uid), saved=ctx.saved(p);
  return `<button class="btn primary" data-start="${key}">${icon("Hand",19)}Play This</button>
    <button class="btn" data-listen="${key}" aria-pressed="false">Preview</button>
    <button class="btn" data-remix="${key}">${icon("Remix",18)}Remix</button>
    <button class="btn" data-favorite="${key}" aria-pressed="${saved}">${icon("Bookmark",17)}<span data-save-label>${saved?"Saved":"Save"}</span></button>
    <button class="btn" data-send="${key}">${icon("Share2",16)}Share</button>`;
}
function card(p,ctx){
  const s=p.song,k=esc(p.uid),title=esc(p.name);
  return `<article class="album-card">
    <div class="album-image">
      <button data-info="${k}" aria-label="About ${title}">${art(s)}</button>
      <button data-listen="${k}" class="listen-circle" aria-pressed="false" aria-label="Preview ${title}">${icon("Play")}</button>
    </div>
    <div class="album-copy"><h3><button data-info="${k}">${title}</button></h3>
      <p>${esc(s.style)} · ${esc(tones[p.settings.tone])}</p>
      <p>${esc(s.difficulty)} · ${Math.round(seconds(s)/p.settings.rate)}s</p></div>
    <div class="album-ctas"><button class="link" data-start="${k}">${icon("Hand",17)}Play This</button>
      <button data-remix="${k}">${icon("Remix",16)}Remix</button>
      <button data-favorite="${k}" aria-pressed="${ctx.saved(p)}" aria-label="Save ${title}" title="Save to My Studio">${icon("Bookmark",20)}</button></div>
  </article>`;
}
function group(title,html,link=""){
  return `<section class="collection-group"><div class="section-head"><h2>${title}</h2>${link}</div>${html}</section>`;
}
const albums=(items,ctx)=>`<div class="album-grid">${items.map(p=>card(p,ctx)).join("")}</div>`;
function feature(p,score){
  const s=p.song,key=esc(p.uid),name=esc(p.name);
  return `<section class="overture" aria-label="Featured arrangement">
    <div class="overture-copy">
      <button class="featured-details" data-info="${key}" aria-haspopup="dialog" aria-label="About ${name}, ${esc(s.style)}, ${esc(s.difficulty)}" title="Details and remix">
        ${icon("AudioLines",18)}<b>${name}</b><span>· ${esc(s.style)} · ${esc(s.difficulty)}</span>${icon("ChevronRight",16)}
      </button>
      <h1>Your hands are<br>the instrument.</h1>
      <div class="album-actions">
        <button class="btn primary" data-start="${key}">${icon("Hand",19)}Play ${name}</button>
        <button class="btn" data-listen="${key}" aria-pressed="false">Preview</button>
      </div>
      <a class="open-free" href="#create/free">Free Play ${icon("MoveRight",18)}</a>
    </div>
    <div class="pose-demo">
      <div id="featured-pose" role="img"><img alt=""><img alt=""></div>
      <div class="pose-keys" role="group" aria-label="Play a chord">${score.steps.slice(0,4).map((step,i)=>{
        const chord=esc(step.chord), voicing=esc(step.colour?.label||step.chord);
        return `<button data-demo="${i}" title="${voicing}" aria-label="${chord===voicing?chord:chord+", "+voicing}" aria-pressed="false">${chord}</button>`;
      }).join("")}</div>
      <small>Tap a chord to try it. No camera needed.</small>
    </div>
  </section>`;
}
function resume(projects){
  return `<div class="resume-tracks">${projects.map(p=>`<button data-resume="${esc(p.uid)}">${art(p.song,"thumb")}<span><b>${esc(p.name)}</b><small>${esc(tones[p.settings.tone])} · ${Math.round(p.song.bpm*p.settings.rate)} BPM</small></span>${icon("ChevronRight",18)}</button>`).join("")}</div>`;
}
export function mountDiscovery(ctx,tab=""){
  const {main,sheet,signal,player,mini,projects}=ctx;
  const preference=ctx.library.profile;
  const rank=s=>(s.style===preference?.style?2:0)+(s.tone===preference?.tone?1:0);
  const list=(tab==="templates"?newestFirst:templates).map(ctx.template).sort((a,b)=>rank(b.song)-rank(a.song));
  const featured=list.find(p=>p.uid==="blue-hour");
  const score=arrange(featured.song);
  const lineup=new Map(list.map(p=>[p.uid,p]));
  const get=k=>lineup.get(k);
  document.title="Explore · GestureLab";
  main.innerHTML=(tab?'<h1 class="screen-name">Explore</h1>':"")+subnav("explore",tab)+'<div id="discover"></div>';
  const host=main.querySelector("#discover");
  if(tab==="performances")return mountPerformances(host,ctx);
  if(!tab){
    const recent=projects.list().filter(p=>p.kind!=="version").slice(0,3);
    const versions=ctx.library.versions.slice(0,3-recent.length).map(ctx.legacy);
    const continuing=recent.concat(versions.filter(p=>!recent.some(q=>p.uid===q.uid)));
    continuing.forEach(p=>lineup.set(p.uid,p));
    const arrivals=["first-light","citrus-club","velvet-room","slow-orbit"].map(get);
    const picks=list.filter(p=>p!==featured && !arrivals.includes(p));
    const easy=picks.filter(p=>p.song.difficulty==="Easy").slice(0,4);
    const more=picks.filter(p=>!easy.includes(p)).slice(0,4);
    host.innerHTML=feature(featured,score)+
      (continuing.length?group("Continue Creating",resume(continuing),'<a class="link" href="#studio">My Studio</a>'):"")+
      group("New Arrivals",albums(arrivals,ctx),`<a class="link" href="#explore/templates" data-all>All ${list.length} Templates</a>`)+
      group("Easy to Play",albums(easy,ctx),'<a class="link" href="#explore/templates" data-easy>See All</a>')+
      group("Featured Templates",albums(more,ctx),'<a class="link" href="#explore/templates" data-all>All Templates</a>')+
      '<div id="made-here"></div>'+group("Discover by Mood",`<div class="mood-rail">${[...new Set(Object.values(moods))].map(m=>`<button class="btn" data-mood="${m}">${m}</button>`).join("")}</div>`);
    mountPerformances(host.querySelector("#made-here"),ctx,true);
  }else{
    host.innerHTML=`<div class="find-songs">
      <div class="search-box">${icon("Search",19)}<input type="search" aria-label="Search templates" placeholder="Songs, sounds or chords" value="${esc(filters.query)}" id="search"></div>
      <button class="round" id="view-mode"></button></div>
      <div class="facets">${Object.entries(facets).map(([label,f])=>select(label,"facet-"+label,[["",label],...[...new Set(templates.map(f))].map(value=>[value,value])],filters[label])).join("")}
      <button class="link" id="reset-filters">Reset</button></div>
      <div id="album-count" role="status"></div><div id="results"></div>`;
    const search=host.querySelector("#search"),toggle=host.querySelector("#view-mode");
    function paint(){
      const items=list.filter(({song})=>matches(song,filters.query,"","") &&
        Object.entries(facets).every(([key,read])=>!filters[key]||read(song)===filters[key]));
      toggle.innerHTML=icon(filters.layout==="grid"?"List":"LayoutGrid");
      toggle.setAttribute("aria-label",filters.layout==="grid"?"Show list":"Show grid");
      host.querySelector("#album-count").textContent=items.length+" template"+(items.length===1?"":"s");
      host.querySelector("#results").className=filters.layout==="list"?"as-tracks":"";
      host.querySelector("#results").innerHTML=items.length?albums(items,ctx):empty("No matches","Try another sound or reset the filters.");
      update();
    }
    search.oninput=()=>{filters.query=search.value;paint();};
    for(const key in facets)host.querySelector("#facet-"+key).onchange=e=>{filters[key]=e.target.value;paint();};
    host.querySelector("#reset-filters").onclick=()=>{
      filterBy();search.value="";for(const s of host.querySelectorAll("select"))s.value="";paint();search.focus();
    };
    toggle.onclick=()=>{filters.layout=filters.layout==="grid"?"list":"grid";
      try{localStorage.setItem("gml.collection.view",filters.layout);}catch{}paint();};
    paint();
  }
  function update(){
    const now=mini.project?.uid;
    for(const b of document.querySelectorAll("[data-listen]")){
      const active=now===b.dataset.listen&&!mini.paused, label=active?"Pause":"Preview";
      const short=b.classList.contains("listen-circle");
      if(b.dataset.label!==label)b.innerHTML=icon(active?"Pause":short?"Play":"Headphones",short?21:18)+(short?"":label);
      b.dataset.label=label;b.setAttribute("aria-pressed",active);
      b.setAttribute("aria-label",label+" "+get(b.dataset.listen)?.name);
    }
    const pose=host.querySelector("#featured-pose");
    if(pose){
      const step=now===featured.uid?score.steps[player.current]:player.active==="sample"?score.steps[Number(host.dataset.note)]:null;
      const shown=step||score.steps[0];
      if(pose.dataset.index!==String(shown.index)){
        const hint=cues(shown);
        pose.setAttribute("aria-label",(shown.colour?.label||shown.chord)+". Left hand, "+hint.left+". Right hand, "+hint.right+".");
        // Use the original vector cues at device resolution. Only the tile changes.
        pose.children[0].src=cueImage(shown,"left");
        if(!pose.children[1].src)pose.children[1].src=cueImage(shown,"right");
        pose.dataset.index=String(shown.index);
      }
      for(const b of host.querySelectorAll("[data-demo]"))b.setAttribute("aria-pressed",Number(b.dataset.demo)===step?.index);
    }
  }
  function action(e){
    const button=e.target.closest("button,a");
    if(!button)return;
    const d=button.dataset;
    if(d.info){
      const p=get(d.info),s=p.song;
      ctx.dialog(p.name,`<div class="track-detail">${art(s)}<p>${esc(s.description)}</p>
      <p class="muted">${esc(s.style)} · ${esc(tones[p.settings.tone])} · ${esc(s.difficulty)} · ${s.bpm} BPM</p>
      <div class="album-actions">${detailActions(p,ctx)}</div><small>${esc(s.source)}</small></div>`);
      update();
    }else if(d.listen)ctx.preview(get(d.listen));
    else if(d.start)ctx.play(get(d.start));
    else if(d.remix)ctx.remix(get(d.remix));
    else if(d.send)ctx.share(get(d.send));
    else if(d.resume)ctx.edit(get(d.resume));
    else if(d.favorite)ctx.save(get(d.favorite),button);
    else if(d.demo!==undefined){
      const step=score.steps[Number(d.demo)];
      host.dataset.note=d.demo;
      player.play("sample",[step],featured.settings.tone,1,{restart:true});
    }else if(d.mood){filterBy("Mood",d.mood);ctx.go("explore/templates");}
    else if(d.easy!==undefined)filterBy("Difficulty","Easy");
    else if(d.all!==undefined)filterBy();
  }
  host.addEventListener("click",action,{signal});
  sheet.addEventListener("click",action,{signal});
  document.addEventListener("gml-preview",update,{signal});
  update();
}
export function searchAll(){filterBy();}

