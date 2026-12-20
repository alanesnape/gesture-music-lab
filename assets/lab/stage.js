// Gesture Music Lab • instrument by Eric Wei, adapted by Fanqi Zhu (../../LICENSE).
import { freeGuide } from "./free-guide.js";
import { bindFullscreen } from "../fullscreen.js";
import { mountLive } from "./live.js";
import { KEYS, freeScore, soundNames as TONES } from "./score.js";
import { cues } from "./cues.js";
import { stageCoach } from "./onboarding.js";
import { icon as glyph } from "./icons.js?v=studio-ui1";
import { ghostLayer } from "./ghost.js?v=next1";
import {changeCue,changeMarkup} from "./change-cue.js";
import {holdClock,createPulse} from "./hold-clock.js?v=next1";
import {holdMarkup,holdOptions,bindHoldView,spanText} from "./hold-view.js?v=next1";

const pretty = name => name.replace("b", "♭").replace("#", "♯");
// Verify the sounding chord as well as the selected target. Repeated cells
// require a new pinch in self-paced mode, even across consecutive equal chords.
export function matchesStep(target, played) {
  return !!target && target.slot === played?.slot && target.notes.length === played.notes.length &&
    target.notes.every((note, i) => played.notes[i] === note);
}

export function practiceCursor(steps, onProgress) {
  let position = 0, since = null, lastFrame = -Infinity, latched = false;
  return {
    reset() {
      position = 0;
      since = null;
      latched = false;
      lastFrame = -Infinity;
      onProgress(0);
    },
    tap(index) {
      if (index!==position || position>=steps.length) return;
      since=null;
      latched=false;
      onProgress(++position);
    },
    observe(played, now) {
      if (now <= lastFrame || position >= steps.length) return;
      if (now - lastFrame > 500) since = null;
      lastFrame = now;
      if (!matchesStep(steps[position], played)) {
        since = null;
        latched = false;
        return;
      }
      if (latched) return;
      since ??= now;
      if (now - since < 120) return;
      since = null;
      position++;
      latched = matchesStep(steps[position], played);
      onProgress(position);
    }
  };
}


function buildStation() {
  const root = document.createElement("section");
  root.id = "instrument";
  root.className = "gml-stage stage-v2";
  root.setAttribute("aria-label", "Instrument");
  root.innerHTML = `
    <div class="stage-console">
      <div class="play-options">
        <label class="gs-select tone-picker"><select id="toneSelect" aria-label="Instrument sound">
          ${Object.entries(TONES).map(([id, name]) => `<option value="${id}">${name}</option>`).join("")}
        </select></label>
        <label class="gs-select mode-picker" id="gsMode">
          <select id="guideMode" aria-label="Guide mode">
            <option value="guided">Guided</option>
            <option value="self">Self-paced</option>
            <option value="assisted">Assisted</option>
            <option value="free">Freestyle</option>
          </select>
        </label>
        <button type="button" id="cameraToggle">${glyph("Camera",19)}<span>Camera</span></button>
      </div>
      <button type="button" id="audioToggle">${glyph("Volume2",19)}<span>Enable audio</span></button>
      <button id="gsSettings" type="button" title="Stage settings" aria-label="Stage settings" aria-haspopup="dialog">${glyph("SlidersHorizontal",19)}</button>
      <div id="capture-slot"></div>
    </div>
    <div id="stage" data-mounted-stage data-camera="off">
      <video id="webcam" playsinline autoplay muted hidden></video>
      <canvas id="overlay" aria-hidden="true"></canvas>
      <canvas id="ghost-layer" aria-hidden="true"></canvas>
      <div class="stage-indicators">
        <span id="handSignal" hidden></span>
        <span id="liveSound"><strong id="chordDisplay">—</strong></span>
      </div>
      ${changeMarkup()}
      <div class="gs-cue">
        <div class="gs-hand"><div aria-hidden="true" class="ghost-anchor" id="gsLeft"></div><b>Left hand</b><span id="gsLeftCue"></span></div>
        <div class="gs-target"><span id="gsCue"></span><strong id="gsGoal"></strong><span id="gsNext"></span><canvas id="gsUpcoming" role="img" hidden></canvas></div>
        <div class="gs-hand"><div aria-hidden="true" class="ghost-anchor" id="gsRight"></div><b>Right hand</b><span id="gsRightCue"></span></div>
      </div>
      <div class="gs-live">
        <div id="gsLiveTarget"><span id="gsLiveChord"></span><canvas id="gsLiveUpcoming" role="img" hidden></canvas></div>
        <div id="gsLiveTips"><div>Left · <span id="gsLeftTip"></span></div><div>Right · <span id="gsRightTip"></span></div></div>
        <div id="stagePrompt" hidden></div>
      </div>
      ${holdMarkup()}
      <p id="stageCoach" role="status" hidden></p>
      <div class="gs-transport">
        <div class="gs-actions">

          <button type="button" id="gsClock" hidden>${glyph("Play",17)}<span>Start rhythm</span></button>
          <button type="button" id="holdPad" hidden>Hold</button>

        </div>

      </div>
      <progress id="gsTime" aria-label="Guide progress" max="1" value="0" hidden></progress>
      <div id="startupStatus" role="alert" hidden></div>
    </div>
    <div class="stage-pads">
      <div id="gsPads" role="group" aria-label="Chords"></div>
      <button type="button" id="gsRestart" title="Restart" aria-label="Restart">${glyph("RotateCcw",19)}</button>
    </div>
    <dialog id="stage-settings" aria-labelledby="gsSettingsTitle">
      <div class="stage-settings-top"><h2 id="gsSettingsTitle">Stage settings</h2>
        <button type="button" id="gsClose" aria-label="Close settings">${glyph("X")}</button></div>
      <div class="stage-setting" id="gsTempo"><span>Tempo <small id="gsBpm"></small></span>${holdOptions()}</div>
      <div class="stage-setting"><span>Key <small id="gsMap"></small></span>
        <label class="gs-select" id="gsKey"><select id="keySelect" aria-label="Instrument key"></select></label>
      </div>
      <div class="stage-setting"><span>Display</span>
        <button type="button" id="fullscreenToggle" aria-pressed="false">${glyph("Fullscreen",19)}<span>Fullscreen</span></button>
      </div>
      <h3>Recording</h3>
      <div id="stage-record-settings"></div>
      <details id="hand-settings">
        <summary>Hand tracking</summary>
        <div class="stage-setting">
          <label for="gsSense">Gesture sensitivity</label>
          <label class="gs-select"><select id="gsSense">
            <option value="20">Fast</option><option value="46" selected>Balanced</option><option value="85">Steady</option>
          </select></label>
        </div>
        <label class="stage-setting">Wrist filter <input id="gsFilter" type="range" min="0" max="100" value="100"></label>
        <div class="stage-setting">
          <span>Calibration <small id="calibrationHint" role="status"></small></span>
          <button type="button" id="gsCalibrate">Set wrist level</button>
        </div>
        <div class="stage-setting"><span>Tracking <small id="trackingStatus"></small></span>
          <span role="meter" id="volumeMeter" aria-label="Right-hand level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            ${Array.from({length:8},(_,i) => `<i class="vol-bar" data-index="${7-i}"></i>`).join("")}
          </span>
        </div>
      </details>
      <details id="guide-settings">
        <summary>Guide options</summary>
        <p><b>Guided</b> shows hand poses with the beat. <b>Assisted</b> keeps just the chords and timing.</p>
        <p><b>Self-paced</b> waits for you to play. <b>Freestyle</b> hides the guide.</p>
        <label class="stage-setting">Detailed timing and scores <input type="checkbox" id="timingDetails"></label>
        <button id="coachAgain" type="button">Replay first-chord tip</button>
      </details>
      <details id="advancedControls">
        <summary>How to play with gestures</summary>
        <div class="gs-tip">
          <div><strong>Play a four-chord pattern</strong>
            <div id="progressionSteps"></div>
            <button type="button" id="patternToggle">Play</button>
            <p>Hold both fists to toggle the pattern. Open both palms to reset.</p>
          </div>
        </div>
        <p>Move your left palm over a chord tile. Pinch your right thumb and index finger to play. Release to change chords.</p>
        <p>Raise your right hand for more volume. Rotate your wrist to change brightness.</p>
        <div class="gs-reading">Left hand <span id="leftHandStatus"></span></div>
        <div class="gs-reading">Right hand <span id="rightHandStatus"></span></div>
        <div class="gs-reading">Sounding notes <span id="pitchDisplay"></span></div>
        <div class="gs-reading">Expression <span id="distortionDisplay"></span></div>
      </details>
    </dialog>
    <div hidden>
      <button type="button" id="sessionToggle">${glyph("Camera",19)}<span>Start camera &amp; audio</span></button>
      <span id="gsTitle"></span><span id="gsInstruction"></span><span id="gsPractice"></span>
      <button id="previewChord" type="button"></button>
      <span id="cameraStatus"></span><span id="audioStatus"></span><span id="qualityDisplay"></span>
      <span id="noteDisplay"></span><span id="chordClasses"></span>
    </div>`;
  return root;
}

let active;
export function mountStage(host, arrangement, options = {}) {
  active?.();
  const station = buildStation();
  const freePlay = !!options.freePlay;
  let instrument;
  const $ = id => station.querySelector("#" + id);
  const life = new AbortController();
  const { signal } = life;
  host.replaceChildren(station);
  const showFreeGuide = freePlay && freeGuide(station,signal);
  station.hidden = false;
  station.inert = true;
  $("stage").dataset.idleFree=String(!arrangement);
  const markPlayed=()=>{
    if(!arrangement)$("stage").dataset.idleFree="false";
  };
  document.addEventListener("gesturelab:manual-chord",markPlayed,{signal});
  document.addEventListener("gesturelab:preview",markPlayed,{signal});
  const key = arrangement?.mappingKey || (KEYS.includes(options.key) ? options.key : "C");
  let freeKey = key, score = arrangement || freeScore(key);
  const keySelect = $("keySelect");
  $("toneSelect").value = Object.hasOwn(TONES, options.tone) ? options.tone : "warmSynth";
  keySelect.replaceChildren(...KEYS.map(note => {
    const option = new Option(pretty(note), note);
    option.dataset.note = note;
    option.selected = note === key;
    return option;
  }));
  const currentKey = () => keySelect.selectedOptions[0].dataset.note;
  $("gsMap").textContent = arrangement ? options.onKey ?
    "Changing key restarts the song and turns off the camera." : "Set in Customize" : "";
  keySelect.disabled = Boolean(arrangement && !options.onKey);
  const panel=$("stage-settings");
  if(panel.open)panel.close();
  $("stage-record-settings").replaceChildren();
  $("capture-slot").replaceChildren();
  $("gsSettings").addEventListener("click",()=>{
    // Some browsers don't focus a clicked button. Give the dialog a
    // consistent focus target to restore on Escape and Close.
    $("gsSettings").focus({preventScroll:true});
    panel.showModal();
  },{signal});
  $("gsClose").addEventListener("click",()=>panel.close(),{signal});
  $("fullscreenToggle").addEventListener("click",()=>panel.close(),{signal});
  panel.addEventListener("click",event=>{
    if(event.target!==panel)return;
    const rect=panel.getBoundingClientRect();
    if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)panel.close();
  },{signal});
  signal.addEventListener("abort",()=>panel.close(),{once:true});
  const settingsKey=(options.storageKey || "gml")+".expression.v1";
  let preferences={};
  try{preferences=JSON.parse(localStorage.getItem(settingsKey))||{};}catch{}
  $("gsSense").value=String([20,46,85].includes(preferences.response)?preferences.response:46);
  $("gsFilter").value=String(Number.isFinite(preferences.filter)?preferences.filter:100);
  function expression() {
    const response=Number($("gsSense").value),filter=$("gsFilter").valueAsNumber;
    instrument?.setExpression(response,filter/100);
    try{localStorage.setItem(settingsKey,JSON.stringify({response,filter}));}catch{}
  }
  $("gsSense").addEventListener("change",expression,{signal});
  $("gsFilter").addEventListener("input",expression,{signal});
  let calibrated=false;
  function calibration() {
    $("gsCalibrate").disabled=!calibrated && $("stage").dataset.camera!=="live";
    $("gsCalibrate").textContent=calibrated?"Reset level":"Set wrist level";
    $("calibrationHint").textContent=calibrated?"Wrist volume adjusted":$("gsCalibrate").disabled ?
      "Enable the camera first" : "Hold your right wrist at a comfortable height.";
  }
  $("gsCalibrate").addEventListener("click",()=>{
    if(!instrument?.calibrateWrist(calibrated)) {
      $("calibrationHint").textContent="Keep your right hand in view and try again.";
      return;
    }
    calibrated=!calibrated;
    calibration();
  },{signal});
  calibration();
  $("advancedControls").open = false;
  $("advancedControls").querySelector(".gs-tip").hidden=freePlay;
  $("gsPractice").textContent = "";
  $("gsMode").hidden = $("guide-settings").hidden = freePlay || !arrangement;
  $("timingDetails").addEventListener("change", event => {
    $("stage").classList.toggle("detailed",event.target.checked);
  },{signal});
  // Score changes own only the practice timeline and diagrams. Keep the
  // camera, audio graph, renderer and input listeners alive across edits.
  let scoreLife, ghost, clock, feel, prompt, cursor;
  function bindScore(rate) {
    scoreLife = new AbortController();
    ghost = ghostLayer(station,scoreLife.signal,score,freePlay);
    // Chord lengths belong to the saved score. Free Play advances solely
    // through the practice cursor, even when the source has a tempo.
    clock = freePlay ? null : holdClock(arrangement,rate);
    feel = clock && bindHoldView(station,clock,scoreLife.signal);
    prompt = clock && changeCue(station,clock);
    cursor = arrangement && practiceCursor(arrangement.steps,progress);
  }
  bindScore(options.rate??1);
  signal.addEventListener("abort",()=>scoreLife.abort(),{once:true});
  let preparedIndex=-1,preparedUntil=-Infinity,missingUntil=-Infinity;
  const clearReady=()=>{preparedIndex=-1;preparedUntil=missingUntil=-Infinity;};
  let ctx,pulse,pending=false,version=0,clickOn=!!clock,heldKey=null,armed=false;
  $("holdSpeed").value=String(clock?.rate??1);
  $("holdClick").setAttribute("aria-pressed",String(clickOn));
  $("holdClick").disabled=!clock;
  $("gsRhythm").hidden=$("holdControls").hidden=$("holdPad").hidden=true;
  $("gsClock").disabled=!clock;
  const picker = $("guideMode");
  const validMode=value=>value==="free" || value==="self" && arrangement || ["guided","assisted"].includes(value) && clock;
  let assistance=validMode(options.guideMode)?options.guideMode:clock?"guided":arrangement?"self":"free";
  let mode=assistance==="assisted"?"guided":assistance, frame=0, pads=[], at=0, coach;
  const isRecording = () => station.dataset.recording === "true";
  let preparing=false;
  function liveCue(step,next,preview){
    preparing=preview;
    const free=mode==="free",timed=mode==="guided";
    const target=preview?next:step;
    $("gsLiveTarget").hidden=free;
    $("gsLiveTips").hidden=free||!target||assistance==="assisted";
    $("gsLiveChord").textContent=preview
      ? (target?"Next · "+target.chord+" · "+spanText(target.beats):"Let it ring")
      : step ? (timed ? step.chord+" · "+spanText(step.beats) : "Play "+step.chord) + (!timed && next ? "   →   "+next.chord : "")
      : timed?"Rhythm complete":"Complete";
    ghost.show(!free&&assistance!=="assisted"&&target,!free&&!timed&&next);
  }
  function progress(index) {
    at = index;
    const steps = arrangement?.steps || [];
    const step = steps[at], next = steps[at + 1];
    const free = mode === "free", guided = mode === "guided";
    const end = guided ? "Rhythm complete" : "Complete";
    const summary = guided && clock.snapshot();
    $("stage").dataset.performanceMode = mode;
    $("stage").dataset.assistance=assistance;
    picker.value = assistance;
    $("coachAgain").hidden=free||freePlay;
    $("gsTempo").hidden=!guided;
    coach?.refresh();
    $("gsCue").textContent = free ? "Play your own chords" : step ? guided ? spanText(step.beats) : "Play" : end;
    $("gsGoal").textContent = free ? "Free Play" : step?.chord || (guided ? "End" : "✓");
    $("gsGoal").toggleAttribute("data-long", step?.chord.length >= 4);
    $("gsNext").textContent = free ? "Play any pad or turn on the camera." : next ? "Next · " + next.chord + (guided ? "  ("+spanText(next.beats)+")" : "") : step ? "Last chord" : "";
    $("gsLeftCue").textContent = step ? cues(step).left : "";
    $("gsRightCue").textContent = step ? cues(step).right : "";
    for (const el of station.querySelectorAll(".gs-hand")) el.hidden = !step || free || assistance==="assisted";
    liveCue(step,next,false);
    if(freePlay)showFreeGuide(steps,at,!free);
    $("gsRestart").hidden = free || (!freePlay && !guided && at===0);
    $("gsTime").hidden = $("gsClock").hidden = !guided;
    const stats = guided ? summary.matches + " of " + steps.length + " held in time · Best combo " + summary.best : "All chords played.";
    $("gsInstruction").textContent = free ? "" : step ? `Phrase ${step.phrase + 1} · Chord ${at+1} of ${steps.length}` : stats;
    $("gsPractice").textContent = free ? "" : step ? guided ? "Keep the pinch steady. After 70%, get ready early and the chord rings to the line." : `Left: ${cues(step).left}. Right: ${cues(step).right}.` :
      guided ? summary.matches===steps.length ? "All chords held in time." : "Replay to practise the chords you missed." : "You played the full arrangement. Restart to play again.";
    pads.forEach((pad, i) => {
      pad.classList.toggle("gs-done", !free && (guided ? summary.results[i]?.passed === true : i < at));
      pad.classList.toggle("gs-missed",guided && summary.results[i]?.passed===false);
      if (guided) pad.dataset.beats=spanText(steps[i].beats);
      else delete pad.dataset.beats;
      if (!free && i === at) pad.setAttribute("aria-current", "step");
      else pad.removeAttribute("aria-current");
    });
    if (!free && step) {
      const rail = $("gsPads");
      const pad = pads[at];
      if (pad) rail.scrollLeft = pad.offsetLeft - (rail.clientWidth - pad.offsetWidth) / 2;
    }
    if (!step && !free && at===steps.length && (mode==="self" || summary.matches===steps.length)) options.onComplete?.();
  }
  const activeTime=()=>mode==="guided" ? clock.snapshot() : null;
  function release(){
    heldKey=null;armed=false;
    $("holdPad").classList.remove("is-held");
    instrument?.releaseGuide();
  }
  function stopTick(){
    clearReady();
    cancelAnimationFrame(frame);
    pulse?.stop();
    pulse=null;
    release();
  }
  const transport=$("gsClock"), transportText=transport.querySelector("span"), restart=$("gsRestart");
  function paint(s){
    if(s.index!==at){
      clearReady();
      release();
      progress(s.index);
    }
    // If the player changes early after earning the hold, coach the next
    // fingers while the old chord rings. The musical boundary stays fixed.
    const camera=$("stage").dataset.camera==="live";
    // Keep the visual state steady through a single detector dropout.
    // held, combo and the recorded result always come from the clock.
    if(camera&&s.phase==="playing"&&ctx.currentTime<missingUntil)s.matching=true;
    s.prepared=!!(camera && s.next && s.phase==="playing" && preparedIndex===s.index &&
      ctx.currentTime<preparedUntil && (s.held>=.7 || s.remaining<=Math.min(.55,s.beats*.25)));
    const preview=s.phase==="playing" && s.held>=.7 && !s.matching &&
      s.source==="hand" && camera;
    if(preparing!==preview)liveCue(s.step,s.next,preview);
    prompt.show(s);
    feel.show(s);
    $("gsTime").value=s.fraction;
    const data=$("stage").dataset;
    const loading=data.camera==="requesting"||data.camera==="live"&&data.trackingReady!=="true";
    const label=s.phase==="done"?"Replay":clock.running?"Pause":s.phase==="paused"?"Resume":
      loading?"Getting ready…":"Start rhythm";
    transport.disabled=pending||loading&&!clock.running;
    if(transportText.textContent!==label){
      transportText.textContent=label;
      transport.querySelector("svg").outerHTML=glyph(clock.running?"Pause":"Play",17);
    }
    const hideRestart=s.phase==="ready";
    if(restart.hidden!==hideRestart)restart.hidden=hideRestart;
  }
  function tick(){
    if(signal.aborted||mode!=="guided")return;
    const s=clock.read(ctx.currentTime);
    paint(s);
    if(armed&&s.phase==="playing"){
      const key=heldKey;
      armed=false;heldKey=null;
      hold(key);
    }
    if(clock.running)frame=requestAnimationFrame(tick);
    else {stopTick();updatePads();coach?.refresh();}
  }
  const guide = {
    get mode(){return mode;},
    prepareTake(){
      if(!freePlay)return true;
      if(!options.applyChords())return false;
      if(mode==="self" && at===score.steps.length)this.reset();
      return true;
    },
    canSlide:()=>mode==="free" || (freePlay && mode==="self"),
    padPlayed(step,i) {
      if(signal.aborted || score.steps[i]!==step || this.running)return;
      if(i===0 && at===0)coach.success();
      if(mode==="self")cursor.tap(i);
      if(mode==="free")$("gsGoal").textContent=step.chord;
      updatePads();
    },
    observe, render(...args){ghost.render(...args);},
    strike({slot}) {
      if(at===0 && arrangement?.steps[0]?.slot===slot)coach.success();
    },
    get assistance(){return assistance;},
    get running(){return Boolean(clock?.running);},
    snapshot:activeTime,
    setMode(value) {
      if (signal.aborted || !validMode(value)) return false;
      if (assistance === value) return true;
      const previous=mode;
      assistance=value;
      mode = value==="assisted"?"guided":value;
      if(previous===mode) {
        progress(at);
        paint(clock.snapshot());
      } else this.reset();
      options.onMode?.(assistance);
      return true;
    },
    reset(){
      if(signal.aborted)return;
      version++;
      pending=false;
      $("gsClock").disabled=!clock;
      stopTick();clock?.reset();
      if(cursor)cursor.reset();else progress(0);
      if(mode==="guided")paint(clock.snapshot());else {feel?.hide();prompt?.hide();}
      updatePads();
    },
    async start(){
      if(signal.aborted||mode!=="guided"||clock.running||pending||!instrument)return;
      if(clock.snapshot().phase==="done")this.reset();
      const ticket=++version;
      pending=$("gsClock").disabled=true;
      try{
        const source=await instrument.recordingSource(signal);
        if(ticket!==version||signal.aborted||document.hidden)return;
        ctx=source.context;
        release();
        const onset=ctx.currentTime+.045;
        clock.start(onset);
        coach?.refresh();
        pulse=createPulse(ctx,clock,()=>clickOn,onset);
        tick();
        updatePads();
      }catch(error){
        if(signal.aborted||ticket!==version)return;
        this.pause();
        $("startupStatus").hidden=false;
        $("startupStatus").textContent="Enable audio and start the rhythm again.";
      }finally{
        if(ticket===version)pending=$("gsClock").disabled=false;
      }
    },
    pause(){
      if(signal.aborted||mode!=="guided")return;
      if(pending){version++;pending=$("gsClock").disabled=false;}
      if(!clock.running)return;
      clock.pause(ctx.currentTime);
      stopTick();paint(clock.snapshot());updatePads();coach?.refresh();
    }
  };
  coach=stageCoach(station,{signal,storageKey:options.storageKey||"gml",guide,first:arrangement?.steps[0]?.chord});
  picker.addEventListener("change",()=>guide.setMode(picker.value),{signal});
  $("gsClock").addEventListener("click",()=>guide.running ? guide.pause() : guide.start(),{signal});
  $("holdSpeed").addEventListener("change",event=>{
    if(mode!=="guided"||!clock||clock.running)return;
    clock.setRate(Number(event.target.value));
    instrument.setTempo(clock.snapshot().bpm);
    options.onRate?.(clock.rate);
    paint(clock.snapshot());updatePads();
  },{signal});
  $("holdClick").addEventListener("click",event=>{
    clickOn=!clickOn;
    event.currentTarget.setAttribute("aria-pressed",String(clickOn));
  },{signal});
  signal.addEventListener("abort",()=>{stopTick();clock?.reset();feel?.hide();prompt?.hide();},{once:true});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)guide.pause();},{signal});
  let lastPair=-Infinity;
  function status({camera,audio}) {
    const live=camera==="live";
    $("handSignal").hidden=!live;
    $("handSignal").textContent="Looking for hands";
    $("audioToggle").setAttribute("aria-pressed",String(audio==="running"));
    $("cameraToggle").setAttribute("aria-pressed",String(live || camera==="requesting"));
    const cameraLabel=$("cameraToggle").textContent.trim();
    $("cameraToggle").title=cameraLabel==="Camera"?"Start camera and sound":cameraLabel;
    $("cameraToggle").setAttribute("aria-label",$("cameraToggle").title);
    $("audioToggle").title=$("audioToggle").textContent.trim();
    if (!live) lastPair=-Infinity;
    calibration();

  }
  status($("stage").dataset);
  document.addEventListener("gesturelab:session",({detail})=>{
    status(detail);
    if(mode!=="guided")return;
    if(detail.camera!=="live")clearReady();
    if(guide.running && (detail.audio!=="running" || detail.camera==="requesting" ||
        detail.camera==="error" && clock.snapshot().source==="hand"))guide.pause();
    if(heldKey!==null && ["requesting","live"].includes(detail.camera))lift(heldKey);
    paint(clock.snapshot());
  },{signal});
  function observe({time,hands,slot,played}) {
    if(signal.aborted)return;
    const now=time*1000;
    const left=hands.find(h=>h.handedness==="Left");
    const right=hands.find(h=>h.handedness==="Right");
    // Onboarding only needs visibility. No raw landmarks on DOM events.
    document.dispatchEvent(new CustomEvent("gesturelab:hands",{detail:{left:!!left,right:!!right}}));
    ghost.observe({time,hands,slot});
    const match=step=>!!(left && right?.gestures.pinch && matchesStep(step,played));
    if(left && right)lastPair=now;
    if(left && right || now-lastPair>=160){
      const label=$("stage").dataset.audio!=="running" && mode==="self" ? "Enable audio to play" :
        left&&right ? mode!=="free" && match(arrangement.steps[at]) ?
        "✓ Matched":"Both hands" : left||right ? left?"Left hand":"Right hand" :
        Number.isFinite(lastPair)?"Tracking lost":"Looking for hands";
      if($("handSignal").textContent!==label)$("handSignal").textContent=label;
    }
    if(mode==="self"){
      const target=arrangement.steps[at];
      if(target)cursor.observe(match(target)?played:null,now);
    }else if(mode==="guided" && clock.running){
      const audioTime=ctx.currentTime,s=clock.read(audioTime);
      if(s.index!==at)paint(s);
      if(!s.step)return;
      if((!left||!right)&&s.matching)missingUntil=audioTime+.09;
      else if(left&&right)missingUntil=-Infinity;
      if(s.phase==="playing" && s.next && s.remaining<=2 && left && right && slot===s.next.slot){
        preparedIndex=s.index;
        preparedUntil=audioTime+.105;
      }else if(left&&right)clearReady();
      clock.observe(audioTime,"hand",match(s.step));
    }
  }
  // Without a camera, rehearse the very same holds. Never treat this as
  // camera input, and require a fresh press after every chord change.
  async function hold(key,index){
    if(!guide.running||$("previewChord").disabled||heldKey!==null)return;
    const s=clock.read(ctx.currentTime);
    if(s.index!==at)paint(s);
    if(index!=null&&index!==s.index||s.phase==="done")return;
    heldKey=key;
    if(s.phase==="count"){
      armed=true;
      $("holdPad").classList.add("is-held");
      return;
    }
    const heard=await instrument.tap(s.step,true);
    if(signal.aborted||heldKey!==key||!guide.running)return;
    if(!heard){release();return;}
    const now=ctx.currentTime,here=clock.read(now);
    if(here.index!==s.index){release();return;}
    clock.observe(now,"pad",true);
    if(s.index===0)coach.success();
    $("holdPad").classList.add("is-held");
    updatePads();
  }
  function lift(key){
    if(heldKey===null||heldKey!==key)return;
    if(guide.running)clock.observe(ctx.currentTime,"pad",false);
    release();
  }
  function holdButton(button,index){
    const listenerOptions=button===$("holdPad")?{signal}:undefined;
    button.addEventListener("pointerdown",event=>{
      if(!guide.running||event.button!==0)return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      hold(event.pointerId,index);
    },listenerOptions);
    for(const name of ["pointerup","pointercancel","lostpointercapture"])button.addEventListener(name,e=>lift(e.pointerId),listenerOptions);
  }
  holdButton($("holdPad"));
  document.addEventListener("keydown",e=>{
    if(e.code==="Escape"&&guide.running&&!panel.open&&!station.classList.contains("is-performing")){guide.pause();return;}
    if(e.code!=="Space"||!guide.running||$("previewChord").disabled||e.target.closest?.("input,select,textarea,dialog,[contenteditable=true]"))return;
    e.preventDefault();
    if(!e.repeat)hold("space");
  },{signal});
  document.addEventListener("keyup",e=>{if(e.code==="Space")lift("space");},{signal});
  window.addEventListener("blur",()=>lift(heldKey),{signal});
  function updatePads() {
    const locked = $("previewChord").disabled;
    pads.forEach((pad, i) => {
      pad.disabled = locked;
      const label = (guide.running ? "Hold " : isRecording() ? "Play " : "Preview ") + pad.textContent + ", chord " + (i+1) + (pad.dataset.beats?", "+pad.dataset.beats:"");
      if (pad.getAttribute("aria-label") !== label) pad.setAttribute("aria-label",label);
    });
    const hint = locked ? "Choose a chord with your hands." :
      isRecording() ? "Tap chords to perform." : "Tap a chord to hear it without a camera.";
    if (mode === "free") $("gsInstruction").textContent = hint;
    $("gsPads").setAttribute("aria-label", locked ? "Live chord guide" : isRecording() ? "Tap chords to perform" : "Tap a chord to preview");
    if(mode==="guided"){
      $("gsBpm").textContent=Number(clock.snapshot().bpm.toFixed(1))+" BPM"+(clock.running?" · Pause to adjust":"");
      $("gsTitle").textContent="Gesture Rhythm · "+Number(clock.snapshot().bpm.toFixed(1))+" BPM";
      $("gsPads").setAttribute("aria-label",locked?"Live chord guide":guide.running?"Press and hold the highlighted chord":"Tap a chord to preview");
      return;
    }
    const title = mode === "self" ? "Self-paced" :
      "Play a chord";
    $("gsTitle").textContent = mode === "free" || locked ? title : title + (isRecording() ? " · Tap chords to perform" : " · Tap to listen");
  }
  station.addEventListener("recordingchange",()=>{
    $("coachAgain").disabled=["starting","recording","finishing"].includes($("capture-slot").dataset.state);
    keySelect.disabled=!!arrangement && (!options.onKey || isRecording() ||
      ["starting","finishing"].includes($("capture-slot").dataset.state));
    updatePads();
    if(mode==="guided"&&isRecording()){
      // On phones the Record button sits below the play area.
      const panel=$("stage"),bounds=panel.getBoundingClientRect();
      if(bounds.top<0||bounds.bottom>innerHeight-64)panel.scrollIntoView({block:"start",behavior:"instant"});
    }
  },{signal});
  function buildPads() {
    const steps=score.steps;
    $("progressionSteps").replaceChildren(...steps.slice(0,4).map((step,i)=>{
      const marker=document.createElement("span");
      marker.dataset.step=i;
      marker.textContent=step.chord;
      return marker;
    }));
    pads = steps.map((step, i) => {
      const pad = document.createElement("button");
      pad.type = "button";
      pad.textContent = step.chord;
      if(step.colour)pad.title=step.colour.label+" · "+step.colour.tones.join(" · ");
      pad.setAttribute("aria-label", `Preview ${step.chord}, chord ${i+1}`);
      if (i && steps[i-1].phrase !== step.phrase) pad.className = "gs-break";
      holdButton(pad,i);
      pad.addEventListener("click", async () => {
        if (signal.aborted || !instrument || guide.running) return;
        if (await instrument.tap(step)) guide.padPlayed(step,i);
      });
      return pad;
    });
    $("gsPads").replaceChildren(...pads);
    $("gsPads").scrollLeft = 0;
  }
  keySelect.addEventListener("change",()=>{
    if (!arrangement) { freeKey=currentKey(); score=freeScore(freeKey); instrument.refresh(); buildPads(); guide.reset(); return; }
    const destination=currentKey();
    // Until the parent has recompiled the score, never apply a new tonic
    // to the original chord numbers or to an active recording.
    keySelect.value=arrangement.mappingKey;
    if (destination===key || keySelect.disabled || isRecording()) return;
    panel.close();
    options.onKey?.(destination);
  },{signal});
  $("gsRestart").addEventListener("click", () => guide.reset(), {signal});
  buildPads();
  guide.reset();
  bindFullscreen(station,signal);
  instrument=mountLive({station,signal,guide,freePlay,rate:options.rate??1,score:()=>score});
  instrument.setExpression(Number($("gsSense").value),$("gsFilter").valueAsNumber/100);
  status($("stage").dataset);
  station.inert=false;
  updatePads();
  function replaceScore(next) {
    if (!freePlay || signal.aborted || isRecording() ||
      ["starting","finishing"].includes($("capture-slot").dataset.state)) return false;
    stopTick();
    feel?.hide();
    prompt?.hide();
    scoreLife.abort();
    arrangement=next;
    score=next || freeScore(freeKey);
    at=0;
    assistance=mode=next?"self":"free";
    bindScore(1);
    keySelect.value=next?.mappingKey||freeKey;
    keySelect.disabled=!!next;
    $("gsMap").textContent=next?"Clear your chords to change the key.":"";
    $("stage").dataset.idleFree=String(!next);
    instrument.refresh();
    buildPads();
    guide.reset();
    return true;
  }
  options.onReady?.({station,instrument,signal,guide,replaceScore});
  return active = () => {
    if (signal.aborted) return;
    life.abort();
    station.remove();
    active=null;
  };
}
