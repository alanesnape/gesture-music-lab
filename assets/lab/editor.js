import { cueImage, cues } from "./cues.js";
import { arrange } from "./arrange.js";
import { currentSession } from "./auth.js";
import { art, select } from "./components.js";
import { config } from "./config.js";
import { icon } from "./icons.js?v=studio-ui1";
import { verifyProposal } from "./intent.js";
import { jamView, mountJam } from "./jam.js?v=beat2";
import { chordText, escapeHTML as esc, initial, signed, tones } from "./library.js";
import { belongs, changeFor, sameSettings, speeds } from "./preferences.js";

const keys = ["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"];
const guides = {guided:"Guided", assisted:"Assisted", free:"Freestyle"};
const changes = {
  soft:["Softer","Waves"], cinema:["Cinematic","Headphones"], simple:["Easier","Hand"],
  emotional:["More emotional","Music"], slow:["Slow down","Disc3"], sound:["Switch instrument","Guitar"],
  profile:["My preferences","AudioLines"]
};
const pitch = key => key.replace("b","♭");
const bpm = p => Math.round(p.song.bpm * p.settings.rate);
const describe = p => [
  tones[p.settings.tone], pitch(arrange(p.song,p.settings).mappingKey), bpm(p)+" BPM",
  ["Low","Original","High"][p.settings.octave+1]+" register",
  p.settings.simplify && "Simplified", p.settings.optimize && "Shorter hand movements", guides[p.guide]
].filter(Boolean).join(" · ");

function controls(p) {
  const row = (label,id,options) => `<label class="rule">${label}${select(label,id,options,p.settings[id])}</label>`;
  return `<section class="arr-controls control-panel" aria-label="Arrangement settings">
    <div class="arr-row"><h2>Arrangement</h2><button class="link" id="arr-reset">Reset</button></div>
    ${row("Instrument","tone",Object.entries(tones))}
    ${row("Key","key",keys.map(k=>[k,pitch(k)]))}
    <label class="rule">Tempo <span class="arr-bpm"><input id="bpm" type="number" inputmode="numeric" aria-label="Tempo in BPM" min="30" max="240" step="1" required> BPM</span></label>
    ${row("Gesture Guide","guide",Object.entries(guides))}
    <details><summary>Advanced settings</summary>
      <div class="pitch"><b>Transpose</b>
        <div class="stepper">
          <button data-shift="-1" aria-label="Lower one semitone">${icon("Minus",16)} Lower</button>
          <output aria-label="Semitones"></output>
          <button data-shift="1" aria-label="Raise one semitone">Higher ${icon("Plus",16)}</button>
        </div>
      </div>
      ${row("Practice speed","rate",speeds.map(r=>[r,r+"×"]))}
      ${row("Accompaniment","octave",[[-1,"Low"],[0,"Original"],[1,"High"]])}
      ${row("Visual theme","theme",[["starfield","Starfield"],["camera","Camera"]])}
      <label class="rule">Simplify seventh chords <input type="checkbox" id="simplify"></label>
      <label class="rule">Shorter hand movements <input type="checkbox" id="optimize"></label>
      <a class="link" href="#profile">${icon("AudioLines",17)} Music Preferences</a>
    </details>
  </section>`;
}

function layout(ctx,p) {
  const song=p.song;
  return `<div class="arrangement">
    <div class="arr-row arr-toolbar">
      <button class="link" id="arr-back">${icon("ChevronLeft",17)} Back</button>
      <small id="arr-saved" role="status"></small>
      <button class="link" id="changes-history">${icon("RotateCcw",17)} Version History</button>
      <button class="round" id="arr-share" aria-label="Share arrangement" title="Share arrangement">${icon("Share2",19)}</button>
    </div>
    <header class="arr-hero">
      ${art(song,"small")}
      <div><p class="arr-meta"></p><h1>${esc(p.name)}</h1><p>${esc(song.description)}</p></div>
      <div class="arr-actions">
        <button class="btn primary" id="arr-play">${icon("Hand",18)} Start Playing</button>
        <button class="btn" id="arr-preview"></button>
        <button class="btn" id="arr-save">${icon("Save",17)} Save Version</button>
      </div>
    </header>
    <section class="arr-quick">
      <h2>Quick changes</h2>
      <div class="quick-picks">
        ${Object.entries(changes).filter(([id])=>id!=="profile"||ctx.library.profile).map(([id,[name,glyph]])=>
          `<button data-edit-preset="${id}">${icon(glyph,17)}${name}</button>`).join("")}
        ${config.aiUrl && ctx.account?'<button id="ask-arranger">'+icon("Sparkles",17)+'Ask AI</button>':""}
      </div>
    </section>
    <div class="arr-body">
      ${controls(p)}
      <div class="arr-music">
        <div id="arr-jam"></div>
        <details class="arr-score">
          <summary>Chords &amp; gestures</summary>
          <div id="pose"></div><div class="phrases"></div>
        </details>
      </div>
    </div>
    <p class="source">${esc(song.source)}</p>
  </div>`;
}

function variation(p,kind,profile) {
  const next=structuredClone(p), s=next.settings;
  if(kind==="emotional"){
    s.tone=s.tone==="cello"?"warmSynth":"cello";
    s.octave=0;
    s.rate=Math.min(s.rate,.75);
  }else if(kind==="slow"){
    if(s.rate>.5)s.rate=speeds[speeds.indexOf(s.rate)-1];
    else next.song.bpm=Math.max(30,Math.round(p.song.bpm*.85));
  }else if(kind==="sound"){
    const names=Object.keys(tones);
    s.tone=names[(names.indexOf(s.tone)+1)%names.length];
  }else {
    next.settings=changeFor(p.song,s,kind,profile);
    if(kind==="simple")next.guide="guided";
  }
  if(sameSettings(next.settings,p.settings) && next.song.bpm===p.song.bpm && next.guide===p.guide)
    throw Error("This arrangement already uses those settings.");
  return next;
}

function variant(p,label,index) {
  const {steps}=arrange(p.song,p.settings);
  return `<div class="variant"><div><b>${esc(label)}</b><p>${esc(describe(p))}</p>
    <small>${esc(steps.slice(0,9).map(s=>s.chord).join(" "))}${steps.length>9?" …":""}</small></div>
    <button class="btn" data-audition="${index}" aria-label="Preview ${esc(label)}" aria-pressed="false">${icon("Play",16)} Play</button></div>`;
}

export function mountEditor(ctx,project,tryProfile) {
  const { main, sheet, player, signal, projects, dialog, notify, library }=ctx;
  const $=s=>main.querySelector(s), modal=s=>sheet.querySelector(s);
  let score, selected=0, jam, jamLife;
  const originalBpm=project.originalBpm??project.song.bpm;
  document.title=project.name+" · Arrangement Editor · GestureLab";
  main.innerHTML=layout(ctx,project);

  function showStep(index){
    const step=score.steps[index];
    if(!step)return;
    selected=index;
    for(const button of main.querySelectorAll("[data-step-index]"))
      button.setAttribute("aria-pressed",Number(button.dataset.stepIndex)===selected);
    if(!$(".arr-score")?.open)return;
    const hint=cues(step);
    $("#pose").innerHTML=`<div class="hand-cue"><img src="${cueImage(step,"left")}" alt="">
      <b>Left hand</b><span>${esc(hint.left)}</span></div>
      <strong>${esc(step.chord)}</strong>
      <div class="hand-cue right"><img src="${cueImage(step,"right")}" alt="">
      <b>Right hand</b><span>${esc(hint.right)}</span></div>`;
  }
  function previewState(key,step){
    jam?.(key,step);
    const preview=$("#arr-preview");
    const on=key==="editor";
    if(preview.getAttribute("aria-pressed")!==String(on)){
      preview.setAttribute("aria-pressed",on);
      preview.innerHTML=on?icon("Square",16)+" Stop":icon("Play",17)+" Preview";
    }
    if((on||key==="jam") && step)showStep(step.index);
    for(const button of sheet.querySelectorAll("[data-audition]")){
      const playing=key==="compare"+button.dataset.audition;
      button.setAttribute("aria-pressed",playing);
      button.innerHTML=playing?icon("Square",15)+" Stop":icon("Play",16)+" Play";
    }
  }
  const audition=(p,key)=>player.play(key,arrange(p.song,p.settings).steps,p.settings.tone,p.settings.rate);
  function refresh(){
    const {song,settings}=project;
    const playing=player.active, prior=player.current;
    jamLife?.abort();
    player.stop();
    score=arrange(song,settings);
    $(".arr-meta").textContent=[song.style,song.difficulty,pitch(score.mappingKey),bpm(project)+" BPM"].join(" · ");
    for(const k of ["tone","rate","octave"])$("#"+k).value=settings[k];
    $("#key").value=score.mappingKey;
    $("#bpm").value=song.bpm;
    $("#guide").value=project.guide;
    $("#theme").value=project.theme;
    $(".stepper output").textContent=signed(settings.shift);
    for(const b of main.querySelectorAll("[data-shift]"))b.disabled=Math.abs(settings.shift+Number(b.dataset.shift))>12;
    const easier=arrange(song,{...settings,optimize:true}).movementCost < arrange(song,{...settings,optimize:false}).movementCost;
    for(const [id,available] of [["simplify",score.canSimplify],["optimize",easier]]){
      const input=$("#"+id);
      input.checked=settings[id];
      input.parentElement.hidden=!available && !input.checked;
    }
    $("#arr-jam").innerHTML=jamView(score);
    jamLife=new AbortController();
    jam=mountJam($(".improv"),score,settings,player,jamLife.signal);
    if(!jam)$(".arr-score").open=true;
    $(".phrases").innerHTML=score.phrases.map((row,i)=>`<div class="phrase"><span>Phrase ${i+1}</span><div>${row.map(step=>
      `<button data-step-index="${step.index}" aria-label="Hear ${esc(step.chord)}, phrase ${i+1}">${esc(step.chord)}</button>`).join("")}</div></div>`).join("");
    showStep(Math.min(selected,score.steps.length-1));
    previewState(null);
    if(playing==="editor")audition(project,"editor");
    else if(playing==="jam")main.querySelectorAll("[data-jump]")[prior]?.click();
  }
  function persist(){
    project.originalBpm=originalBpm;
    const draft=projects.put(project);
    $("#arr-saved").textContent=draft?"Saved locally":"Changes not saved";
    if(draft)project.savedAt=draft.savedAt;
    return !!draft;
  }
  function changed(){
    persist();
    refresh();
  }
  function saveVersion(){
    player.stop();
    dialog("Save Version",`<form id="name-form"><label for="name">Version name</label>
      <input id="name" required maxlength="72" value="${esc(project.name.slice(0,72))}">
      <p class="muted">Private in My Studio · ${esc(describe(project))}</p>
      <p role="alert"></p><div class="actions"><button class="btn primary">Save Version</button></div></form>`);
    modal("#name").select();
    modal("#name-form").onsubmit=e=>{
      e.preventDefault();
      const name=modal("#name").value.trim();
      if(!name){modal("[role=alert]").textContent="Give this version a name.";return;}
      if(!ctx.saveVersion(project,name)){modal("[role=alert]").textContent="Couldn’t save this version. Check local storage.";return;}
      sheet.close();
      notify("Version saved to My Studio.");
    };
  }

  // Automatic comparisons belong to this draft. Older synced settings and
  // explicitly saved arrangements remain separate and are never overwritten.
  function remember(p,name){
    const edits=project.edits??=[];
    const previous=edits[0];
    if(previous && sameSettings(previous.settings,p.settings) && previous.bpm===p.song.bpm &&
       previous.guide===p.guide && previous.theme===p.theme)return;
    edits.unshift({name,settings:{...p.settings},bpm:p.song.bpm,guide:p.guide,theme:p.theme,savedAt:Date.now()});
    project.edits=edits.slice(0,24);
  }
  function compare(next,name,restore=false){
    player.stop();
    dialog("Compare versions",variant(project,"Current",0)+variant(next,name,1)+
      `<p role="alert"></p><div class="actions"><button class="btn primary" id="apply-change">${restore?"Restore as New Version":"Apply Changes"}</button>
      <button class="link" data-action="close">Keep Current</button></div>`);
    for(const button of sheet.querySelectorAll("[data-audition]")){
      const index=button.dataset.audition;
      button.onclick=()=>audition(index==="0"?project:next,"compare"+index);
    }
    modal("#apply-change").onclick=()=>{
      const updated={...project,song:structuredClone(next.song),settings:{...next.settings},guide:next.guide,theme:next.theme};
      if(restore && !ctx.saveVersion(updated,("Restored · "+name).slice(0,72))){
        modal("[role=alert]").textContent="Couldn’t create a version. Your current arrangement is unchanged.";
        return;
      }
      remember(project,"Before changes");
      remember(updated,name);
      Object.assign(project,{...updated,edits:project.edits});
      selected=0;
      sheet.close();
      changed();
    };
  }
  function history(){
    player.stop();
    const versions=projects.list().filter(p=>p.kind==="version");
    const saved=versions.filter(p=>p.rootId===project.rootId);
    const seen=new Set(versions.map(v=>v.uid));
    const previous=[...library.history,...library.versions].filter(v=>belongs(v,project.song)&&!seen.has(v.uid)).map(ctx.legacy);
    const comparisons=(project.edits||[]).map(e=>({...e,song:{...project.song,bpm:e.bpm}}));
    const entries=[...saved,...previous,...comparisons].sort((a,b)=>b.savedAt-a.savedAt);
    dialog("Version History",entries.length?
      `<p class="muted">Choose a version to compare. Restoring creates a separate copy.</p>
        <div class="version-list">${entries.map((v,i)=>`<button data-restore="${i}"><span>
          <b>${esc(v.name)}</b><small>${esc(describe(v))}</small>
          <small>${new Date(v.savedAt).toLocaleString("en",{dateStyle:"medium",timeStyle:"short"})}</small></span>${icon("ChevronRight",17)}</button>`).join("")}</div>`:
      '<p class="muted">Apply a quick change or save a version to start your history.</p><div class="actions"><button id="first-version" class="btn primary">Save Version</button></div>');
    for(const b of sheet.querySelectorAll("[data-restore]"))b.onclick=()=>{
      const p=entries[Number(b.dataset.restore)];
      compare(p,p.name,true);
    };
    if(modal("#first-version"))modal("#first-version").onclick=saveVersion;
  }
  function propose(kind,profile=library.profile){
    try{compare(variation(project,kind,profile),changes[kind][0]);}
    catch(error){notify(error.message);}
  }
  $("#arr-back").onclick=()=>ctx.back("studio");
  $("#arr-play").onclick=()=>ctx.play(project);
  $("#arr-preview").onclick=()=>audition(project,"editor");
  $("#arr-share").onclick=()=>{player.stop();ctx.share(project);};
  $("#arr-save").onclick=saveVersion;
  $("#changes-history").onclick=history;
  $("#arr-reset").onclick=()=>{
    project.settings=initial(project.song);
    project.song.bpm=originalBpm;
    changed();
  };
  for(const b of main.querySelectorAll("[data-edit-preset]"))b.onclick=()=>propose(b.dataset.editPreset);
  for(const b of main.querySelectorAll("[data-shift]"))b.onclick=()=>{
    project.settings.shift+=Number(b.dataset.shift);
    changed();
  };
  $(".arr-controls").onchange=e=>{
    const input=e.target, id=input.id;
    const s=project.settings;
    if(id==="bpm"){
      if(!input.validity.valid){
        input.value=project.song.bpm;
        notify("Choose a whole number between 30 and 240 BPM.");
        return;
      }
      project.song.bpm=input.valueAsNumber;
    }else if(id==="key"){
      // Prefer the nearest register within the instrument's one-octave range.
      const delta=keys.indexOf(input.value)-keys.indexOf(score.mappingKey);
      const offsets=[delta,delta+12,delta-12].filter(d=>Math.abs(s.shift+d)<=12);
      s.shift+=offsets.sort((a,b)=>Math.abs(a)-Math.abs(b))[0];
    }else if(id==="guide"||id==="theme"){
      project[id]=input.value;
      persist();
      return;
    }else s[id]=input.type==="checkbox"?input.checked:id==="tone"?input.value:Number(input.value);
    changed();
  };
  $(".arr-score").ontoggle=()=>showStep(selected);
  $(".phrases").onclick=e=>{
    const b=e.target.closest("[data-step-index]");
    if(!b)return;
    showStep(Number(b.dataset.stepIndex));
    const step=score.steps[selected];
    player.play("chord-"+selected,[{...step,durationMs:Math.min(1800,step.durationMs/project.settings.rate)}],project.settings.tone,1,{restart:true});
  };
  if($("#ask-arranger"))$("#ask-arranger").onclick=()=>askArranger(ctx,project,compare);
  document.addEventListener("gml-preview",e=>previewState(e.detail.key,e.detail.step),{signal});
  signal.addEventListener("abort",()=>jamLife?.abort(),{once:true});
  refresh();
  if(tryProfile)propose("profile",tryProfile);
}

function askArranger(ctx,project,compare){
  const {player,dialog,sheet,library,account,signal}=ctx;
  const {song,settings}=project;
  const $=s=>sheet.querySelector(s);
  player.stop();
  dialog("Ask AI",`<form id="arranger-form"><label for="arranger-prompt">How should this song feel?</label>
    <textarea rows="3" id="arranger-prompt" maxlength="600" required placeholder="A little lower and softer. Keep my right hand still."></textarea>
    <p class="muted">Your request, chart and settings go to the arrangement service. Your voice, range and recordings stay private.</p>
    ${library.profile?'<label class="ai-opt"><input type="checkbox" id="ai-prefs"> Include my playing preferences</label>':""}
    <p id="arranger-error" role="alert"></p><div class="actions"><button class="btn primary">Suggest Changes</button></div></form>`);
  const form=$("#arranger-form");
  const request=new AbortController();
  signal.addEventListener("abort",()=>request.abort(),{once:true,signal:request.signal});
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
      if(!attempt.signal.aborted && form.isConnected && sheet.open && sameSettings(original,settings)) compare({...project,settings:next},"AI suggestion");
    } catch {err.textContent="Couldn’t verify a suggestion. Your current version is unchanged. Please try again.";}
    finally{clearTimeout(timeout);request.signal.removeEventListener("abort",cancel);submit.disabled=false;submit.textContent="Suggest Changes";}
  };
}
