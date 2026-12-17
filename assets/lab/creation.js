import { MAJOR_SCALE } from "../music.js";
import { arrange, customTemplate } from "./arrange.js";
import { art, select, subnav } from "./components.js";
import { accompaniment, chordFor, genreNames, keys, localProvider, moodNames } from "./generator.js";
import { icon } from "./icons.js?v=studio-ui1";
import { escapeHTML as esc, initial, tones } from "./library.js";
import { makeProject } from "./projects.js";

const examples = [
  ["Rainy walk","A nostalgic cello arrangement for walking home on a rainy afternoon."],
  ["Morning sun","Bright acoustic guitar for a happy morning, 112 BPM."],
  ["Midnight swing","Romantic jazz at night, with a warm synth and intermediate chords."]
];
const covers = { Acoustic:"sunroom", Cinematic:"after-rain", Jazz:"sunday-coffee",
  Ambient:"blue-hour", Electronic:"night-drive", Pop:"electric-bloom" };
const clock = seconds => Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
const read = key => { try { return JSON.parse(sessionStorage.getItem(key)) || {}; } catch { return {}; } };
function cache(key,value) {
  try { sessionStorage.setItem(key,JSON.stringify(value)); } catch { /* Session storage can be disabled. */ }
}
function field(label,id,options,current) {
  return `<div><label for="${id}">${label}</label>${select(label,id,options,current)}</div>`;
}
function briefField(label,id,options) {
  return field(label,id,[["","Auto"],...options.map(v=>Array.isArray(v) ? v : [v,v])],"");
}
function previewButton() {
  return '<button type="button" class="btn" data-audition-creation aria-pressed="false">'+icon("Headphones",17)+'Preview</button>';
}
function watchPreview(ctx, getProject) {
  const update = event => {
    const project = getProject();
    const selected = project && ctx.mini.project?.uid === project.uid;
    const playing = !!selected && !ctx.mini.paused;
    const button = ctx.main.querySelector("[data-audition-creation]");
    if (!button) return;
    const state = playing ? "Pause" : selected ? "Resume" : "Preview";
    if (button.dataset.transport !== state) {
      button.setAttribute("aria-pressed",playing);
      button.dataset.transport = state;
      button.innerHTML = icon(playing ? "Pause" : selected ? "Play" : "Headphones",17)+state;
    }
    for (const chip of ctx.main.querySelectorAll("[data-step]")) {
      chip.classList.toggle("on",!!selected && ctx.player.current===Number(chip.dataset.step));
    }
    const note = playing || event?.detail?.key==="pad" ?
      event?.detail?.step?.chord?.replace("♭","b").replace("♯","#") : null;
    for (const pad of ctx.main.querySelectorAll("[data-add-chord]")) {
      pad.classList.toggle("sounding",pad.dataset.addChord===note);
    }
  };
  document.addEventListener("gml-preview",update,{signal:ctx.signal});
  update();
  return update;
}

function generator(ctx, provider) {
  const { main, signal } = ctx;
  const storage = ctx.storageKey+".generate.v1";
  const snapshot = read(storage);
  const $ = s=>main.querySelector(s);
  main.insertAdjacentHTML("beforeend",`
    <section class="creation-music">
      <form id="brief">
        <div class="brief-source">${icon("AudioLines",18)}${esc(provider.label)}</div>
        <h2><label for="music-prompt">What would you like to play?</label></h2>
        <textarea id="music-prompt" rows="3" maxlength="600" placeholder="Describe the music you want to play..."></textarea>
        <div class="music-examples">${examples.map(([name],index)=>`<button type="button" data-example="${index}">${name}</button>`).join("")}</div>
        <details class="music-options"><summary>${icon("SlidersHorizontal",17)} Music settings ${icon("ChevronDown",16)}</summary>
          <div class="creation-settings">
            ${briefField("Mood","mood",moodNames)}
            ${briefField("Genre","genre",genreNames)}
            ${briefField("Instrument","instrument",Object.entries(tones))}
            <div><label for="bpm">Tempo (BPM)</label><input id="bpm" type="number" min="48" max="160" inputmode="numeric" placeholder="Auto"></div>
            ${briefField("Difficulty","difficulty",["Easy","Intermediate"])}
            ${briefField("Duration","length",[[15,"15 sec"],[30,"30 sec"],[45,"45 sec"],[60,"1 min"]])}
          </div>
        </details>
        <p id="brief-error" class="error" role="alert"></p>
        <button class="btn primary" type="submit">${icon("Music2",18)}Generate Arrangement</button>
      </form>
      <section id="generated" aria-label="Generated arrangement"></section>
    </section>`);
  const fields = {prompt:"#music-prompt",mood:"#mood",genre:"#genre",tone:"#instrument",bpm:"#bpm",difficulty:"#difficulty",duration:"#length"};
  for (const [key,id] of Object.entries(fields)) $(id).value = snapshot.brief?.[key] || "";
  const brief = () => Object.fromEntries(Object.entries(fields).map(([key,id])=>[key,$(id).value]));
  let project = null, iteration = 0, generatedFrom = "";
  const update = watchPreview(ctx,()=>project);
  function persist() { cache(storage,{brief:brief(),project,iteration,generatedFrom}); }
  function render() {
    const host = $("#generated");
    if (!project) {
      host.innerHTML = `<div class="creation-inspiration">${art({id:"blue-hour"})}
        <div><p>Try a mood, an instrument or a moment.</p>
        <button class="example-quote" data-example="0">“${examples[0][1]}” ${icon("MoveRight",19)}</button></div></div>`;
      return;
    }
    const {song,settings} = project;
    const score = arrange(song,settings);
    const duration = Math.round(score.steps.reduce((sum,s)=>sum+s.durationMs,0)/settings.rate/1000);
    const name = tones[settings.tone];
    const unsupported = /piano|钢琴/i.test(JSON.parse(generatedFrom).prompt);
    host.innerHTML = `<div class="creation-result">
      <header>${art({id:covers[song.style] || "custom"})}<div>
        <small>${esc(song.mood)} · ${esc(song.style)} · ${esc(song.difficulty)}</small>
        <h2 tabindex="-1">${esc(project.name)}</h2>
        <p>${esc(score.mappingKey)} major · ${Math.round(song.bpm*settings.rate)} BPM · ${clock(duration)}</p>
      </div></header>
      <div class="generated-steps" aria-label="Chord progression">${score.steps.map(step=>
        `<span data-step="${step.index}">${esc(step.chord)} <small>${step.beats}×</small></span>`).join("")}</div>
      <p>${esc(name)} · ${esc(accompaniment(song.style))}<br>Guided gestures · Starfield</p>
      ${unsupported ? `<p class="muted">Piano is unavailable. This arrangement uses ${esc(name)}.</p>` : ""}
      <div class="creation-actions">
        ${previewButton()}<button class="btn primary" id="play-created">${icon("Play",16)}Play Now</button>
        <button class="btn" id="customize-created">Customize</button>
        <button class="btn" id="save-created">${project.kind==="project"?"Saved":"Save"}</button>
        <button class="link" id="generate-again">${icon("RotateCcw",16)}Generate Again</button>
      </div></div>`;
    $("[data-audition-creation]").onclick = ()=>ctx.preview(project);
    $("#play-created").onclick = ()=>ctx.play(project);
    $("#customize-created").onclick = ()=>ctx.edit(project);
    $("#generate-again").onclick = ()=>$("#brief").requestSubmit();
    const save = $("#save-created");
    save.disabled = project.kind==="project";
    save.onclick = ()=>{
      const stored = ctx.projects.put({...project,kind:"project"});
      if (!stored) return;
      project = stored;
      persist();
      save.textContent = "Saved";
      save.disabled = true;
      ctx.notify("Saved to My Studio.");
    };
    update();
  }
  if (snapshot.project && snapshot.generatedFrom) {
    try {
      arrange(snapshot.project.song,snapshot.project.settings);
      JSON.parse(snapshot.generatedFrom);
      project = snapshot.project;
      generatedFrom = snapshot.generatedFrom;
      iteration = snapshot.iteration || 0;
      // Returning from Customize must never overwrite that editor's draft.
      const edited = ctx.projects.get(project.uid);
      if (edited && (JSON.stringify(edited.song)!==JSON.stringify(project.song) ||
          JSON.stringify(edited.settings)!==JSON.stringify(project.settings) || edited.name!==project.name ||
          edited.theme!==project.theme || edited.guide!==project.guide)) {
        project=makeProject(project.song,project.settings);
        persist();
      } else if (project.kind==="project" && !edited) project.kind="draft";
    } catch { project=null; }
  }
  main.addEventListener("click",e=>{
    const button = e.target.closest("[data-example]");
    if (!button) return;
    $("#music-prompt").value = examples[button.dataset.example][1];
    $("#music-prompt").focus();
    persist();
  },{signal});
  $("#brief").oninput = persist;
  $("#brief").onsubmit = async e=>{
    e.preventDefault();
    const submit = $("#brief [type=submit]");
    if (submit.disabled) return;
    submit.disabled = true;
    $("#brief-error").textContent = "";
    try {
      const input = brief(), signature = JSON.stringify(input);
      const next = generatedFrom===signature ? iteration+1 : 0;
      const song = await provider.generate(input,next);
      if (signal.aborted) return;
      const result = makeProject(song,initial(song));
      arrange(song,result.settings);
      if (project && ctx.mini.project?.uid===project.uid) ctx.player.stop();
      generatedFrom = signature;
      iteration = next;
      project = result;
      persist();
      render();
      $(".creation-result h2").focus({preventScroll:true});
      $("#generated").scrollIntoView({block:"nearest"});
    } catch (err) {
      if (!signal.aborted) $("#brief-error").textContent = err.message;
    } finally { submit.disabled = false; }
  };
  render();
}

function composer(ctx) {
  const { main, signal, player, customKey } = ctx;
  const $ = s=>main.querySelector(s);
  const key = customKey+".sketch.v1";
  const draft = read(key);
  if(typeof draft.text!=="string"){
    try{
      const text=sessionStorage.getItem(customKey);
      if(text && text.length<=4096)draft.text=text;
    }catch{}
  }
  let sketch = {
    text: typeof draft.text==="string" && draft.text.length<=4096 ? draft.text : "",
    tone: Object.hasOwn(tones,draft.tone) ? draft.tone : ctx.library.profile?.tone || ctx.library.freeTone || "warmSynth",
    bpm: Number.isInteger(draft.bpm) && draft.bpm>=30 && draft.bpm<=240 ? draft.bpm : 88,
    key: keys.includes(draft.key) ? draft.key : "C",
    name: typeof draft.name==="string" ? draft.name.slice(0,100) : ""
  };
  // Keep the transport attached when switching tabs mid-preview. A change to
  // the score detaches it, so a subsequent Save cannot replace an older song.
  let project = draft.previewId && ctx.mini.project?.uid===draft.previewId ? ctx.mini.project : null;
  let saved = project?.kind==="project";
  const undo = [], redo = [];
  main.insertAdjacentHTML("beforeend",`
    <div id="chords" class="composer">
      <section class="sound-bank">
        <div class="bank-heading"><h2>Chord pads</h2>${select("Instrument","pad-tone",Object.entries(tones),sketch.tone)}</div>
        <p>Tap a chord to hear it and add it to your song.</p>
        <div class="sound-pads"></div>
        <div class="composer-suggestions"><small>Try a phrase</small><div></div></div>
      </section>
      <section class="composition">
        <div class="bank-heading"><h2><label for="progression">Your progression</label></h2>
          <div class="history-actions">
            <button class="round" id="undo-chord" title="Undo" aria-label="Undo">${icon("RotateCcw",19)}</button>
            <button class="round" id="redo-chord" title="Redo" aria-label="Redo">${icon("RotateCcw",19)}</button>
          </div>
        </div>
        <div class="composer-settings">
          ${field("Key","pad-key",keys.map(k=>[k,k.replace("b","♭")]),sketch.key)}
          <div><label for="pad-bpm">Tempo (BPM)</label><input id="pad-bpm" type="number" min="30" max="240" inputmode="numeric"></div>
          <label class="creation-loop"><input id="pad-loop" type="checkbox">Loop</label>
        </div>
        <textarea id="progression" rows="3" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="Tap a pad or type C Am F G" maxlength="4096"></textarea>
        <div class="draft-tools"><span id="chord-count" role="status"></span><button class="link" id="clear-sketch">Clear</button></div>
        <details class="music-options"><summary>Typing chords ${icon("ChevronDown",15)}</summary><p>Separate chords with spaces. Begin a new line for each phrase. Try Cmaj7 Am7 Dm7 G7. Each chord lasts two beats.</p></details>
        <p class="error" role="alert"></p>
        <input id="sketch-title" aria-label="Arrangement title" placeholder="My chords" maxlength="100">
        <div class="creation-actions">
          ${previewButton()}<button class="btn" id="save-sketch">Save</button>
          <button class="btn" id="arrange-draft">Customize</button>
          <button class="btn primary" id="play-sketch">${icon("Play",16)}Open in Performance</button>
        </div>
      </section>
    </div>`);
  const input = $("#progression"), tempo = $("#pad-bpm"), error = $("#chords .error");
  $("#pad-loop").checked=draft.loop===true;
  const remember = ()=>cache(key,{...sketch,loop:$("#pad-loop").checked,previewId:project?.uid});
  const update = watchPreview(ctx,()=>project);
  function pads() {
    const chord = n=>chordFor(sketch.key,n);
    const list = [1,2,3,4,5,6].map(chord).concat(chordFor(sketch.key,5,true),chordFor(sketch.key,1,true));
    $(".sound-pads").innerHTML = list.map((name,i)=>`
      <button data-add-chord="${name}" aria-label="Add ${name}"><span>${name}</span>
        <i aria-hidden="true">${[1,2,3,4,5].map(n=>`<b style="--bar:${[4,7,12,9,5][(i+n)%5]}px"></b>`).join("")}</i></button>`).join("");
    $(".composer-suggestions div").innerHTML = [[1,6,4,5],[4,5,3,6],[2,5,1]].map(notes=>{
      const phrase = notes.map(chord).join(" ");
      return `<button data-phrase="${phrase}" aria-label="Add ${phrase}">${phrase}</button>`;
    }).join("");
  }
  function refresh() {
    const count = sketch.text.split(/[\s,，→|]+/).filter(Boolean).length;
    if (input.value!==sketch.text) { input.value=sketch.text; input.scrollTop=input.scrollHeight; }
    if ($("#sketch-title").value!==sketch.name) $("#sketch-title").value=sketch.name;
    if ($("#pad-key").value!==sketch.key || $(".sound-pads").dataset.key!==sketch.key) {
      $("#pad-key").value=sketch.key;
      $(".sound-pads").dataset.key=sketch.key;
      pads();
    }
    $("#pad-tone").value=sketch.tone;
    tempo.value=sketch.bpm;
    $("#chord-count").textContent=count+" "+(count===1?"chord":"chords")+" · "+clock(Math.round(count*120/sketch.bpm));
    $("#clear-sketch").hidden=!sketch.text;
    $("#undo-chord").disabled=!undo.length;
    $("#redo-chord").disabled=!redo.length;
    for (const b of main.querySelectorAll(".creation-actions button")) b.disabled=!count;
    $("#save-sketch").textContent=saved?"Saved":"Save";
    if (saved) $("#save-sketch").disabled=true;
    remember();
    update();
  }
  function apply(next) {
    if (project && ctx.mini.project?.uid===project.uid || player.active==="pad") player.stop();
    sketch=next;
    project=null;
    saved=false;
    error.textContent="";
    refresh();
  }
  function change(patch) {
    if (!Object.entries(patch).some(([k,v])=>v!==sketch[k])) return;
    undo.push(sketch);
    if (undo.length>128) undo.shift();
    redo.length=0;
    apply({...sketch,...patch});
  }
  function history(from,to) {
    if (!from.length) return;
    to.push(sketch);
    apply(from.pop());
  }
  function build() {
    if (project) return project;
    error.textContent="";
    try {
      const song=customTemplate(sketch.text);
      song.bpm=sketch.bpm;
      song.tone=sketch.tone;
      song.title=sketch.name.trim() || song.title;
      // Keep the chosen hand map where possible. A borrowed chord may
      // require the alternative mapping selected by customTemplate.
      try { arrange({...song,mappingKey:sketch.key}); song.mappingKey=sketch.key; } catch {}
      project=makeProject(song);
      remember();
      try { sessionStorage.setItem(customKey,sketch.text); } catch {}
      return project;
    } catch (err) { error.textContent=err.message; input.focus(); return null; }
  }
  function preview(restart=false) {
    if (build()) ctx.preview(project,{loop:$("#pad-loop").checked,restart});
  }
  function append(value) {
    const text=sketch.text+(!sketch.text || /[\s,，→|]$/.test(sketch.text) ? "" : " ")+value;
    if (text.length>4096 || text.split(/[\s,，→|]+/).filter(Boolean).length>128) {
      error.textContent="Try a shorter section of up to 128 chords.";
      return;
    }
    change({text});
    if (value.includes(" ")) { preview(true); return; }
    const song=customTemplate(value);
    const step=arrange({...song,mappingKey:sketch.key}).steps[0];
    player.play("pad",[{...step,durationMs:950}],sketch.tone,1,{restart:true});
  }
  $(".sound-bank").addEventListener("click",e=>{
    const b=e.target.closest("[data-add-chord],[data-phrase]");
    if (b) append(b.dataset.addChord || b.dataset.phrase);
  },{signal});
  input.oninput=()=>change({text:input.value});
  $("#sketch-title").oninput=e=>change({name:e.target.value});
  $("#pad-tone").onchange=e=>change({tone:e.target.value});
  $("#pad-loop").onchange=()=>{
    remember();
    if (project && ctx.mini.project?.uid===project.uid && !ctx.mini.paused) preview(true);
  };
  tempo.onchange=()=>{
    if (!Number.isInteger(tempo.valueAsNumber) || !tempo.checkValidity()) {
      tempo.value=sketch.bpm;
      error.textContent="Choose a tempo from 30 to 240 BPM.";
    } else change({bpm:tempo.valueAsNumber});
  };
  $("#pad-key").onchange=e=>{
    const destination=e.target.value;
    try {
      const shift = keys.indexOf(destination)-keys.indexOf(sketch.key);
      const text = sketch.text ? customTemplate(sketch.text).phrases.map(row=>row.map(name=>
        name.replace(/^([A-G])([b#]?)/,(_,note,accidental)=>{
          const pc=keys.indexOf(note)+(accidental==="b"?-1:accidental==="#"?1:0);
          const target=(pc+shift+12)%12;
          return MAJOR_SCALE[destination].find(root=>keys.indexOf(root)===target) ||
            MAJOR_SCALE[destination].find(root=>root.endsWith("#") && keys.indexOf(root[0])+1===target) || keys[target];
        })).join(" ")).join("\n") : "";
      change({key:destination,text});
    } catch (err) {
      e.target.value=sketch.key;
      error.textContent=err.message;
    }
  };
  $("#undo-chord").onclick=()=>history(undo,redo);
  $("#redo-chord").onclick=()=>history(redo,undo);
  $("#clear-sketch").onclick=()=>{ change({text:""}); input.focus(); };
  $("[data-audition-creation]").onclick=()=>preview();
  $("#play-sketch").onclick=()=>{ if (build()) ctx.play(project); };
  $("#arrange-draft").onclick=()=>{ if (build()) ctx.edit(project); };
  $("#save-sketch").onclick=()=>{
    if (!build()) return;
    const result=ctx.projects.put({...project,kind:"project"});
    if (!result) return;
    project=result;
    saved=true;
    refresh();
    ctx.notify("Saved to My Studio.");
  };
  refresh();
}

export function mountCreation(ctx,tab="") {
  document.title=(tab==="composer"?"Composer":"Create")+" · GestureLab";
  ctx.main.innerHTML=subnav("create",tab,"Create",`<button class="link creation-picker" data-action="picker">${icon("ListMusic",18)}Start from a template</button>`);
  if (tab==="composer") composer(ctx);
  else generator(ctx,ctx.generator || localProvider);
}
