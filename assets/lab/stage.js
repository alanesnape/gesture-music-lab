// Gesture Music Lab • instrument by Eric Wei, adapted by Fanqi Zhu (../../LICENSE).
import { MAJOR_SCALE, TONE_PRESETS, PROGRESSION, chordNotes } from "../music.js";
import { stageCoach } from "./onboarding.js";
import { icon as glyph } from "./icons.js?v=studio-ui1";
import { chordName } from "./arrange.js";
import { ghostLayer, handFeedback } from "./ghost.js?v=next1";
import {changeCue,changeMarkup} from "./change-cue.js";
import {holdClock,createPulse} from "./hold-clock.js?v=next1";
import {holdMarkup,holdOptions,bindHoldView,spanText} from "./hold-view.js?v=next1";

const TONES = { warmSynth: "Warm Synth", guitar: "Nylon Guitar", cello: "Deep Cello",
  brightSynth: "Bright Synth", retroSynth: "Retro Synth" };
const HZ = { A: 220, Bb: 233.08, B: 246.94, C: 261.63, Db: 277.18, D: 293.66,
  Eb: 311.13, E: 329.63, F: 349.23, Gb: 369.99, G: 392, Ab: 415.3 };
const pretty = name => name.replace("b", "♭").replace("#", "♯");
const handImage = degree => new URL(`../guide/${degree}.svg`, import.meta.url).href;

// Require the actual sounding pitches, not merely the root shown by the UI.
// Oscillator values pass through float32 AudioParams; allow rounding noise only.
export function matchesStep(target, played) {
  return Boolean(played && target && target.degree === played.degree &&
    target.major === played.major && target.voicing === played.voicing &&
    target.lowOctave === played.lowOctave && (played.voicing !== 1 || played.rightIndexUp) &&
    played.frequencies?.length === target.notes.length && target.notes.every((freq, i) =>
      Math.abs(played.frequencies[i] - freq * played.transpose) < .001));
}

export function matchesGesture(step, played, left, right) {
  // The original degree mapper allows an equivalent count of other fingers.
  // Coaching uses the prescribed fingers too, so correction and progress agree.
  return matchesStep(step, played) && fits(step,left,right);
}
function fits(step,left,right){
  return !!(left&&right&&step&&handFeedback(left,"left",step).match&&handFeedback(right,"right",step).match);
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

const icons = {
  full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  camera: '<rect x="2.5" y="6" width="13" height="12" rx="3"/><path d="m16 10 5.5-3v10L16 14"/>',
  speaker: '<path d="M3 9h4l5-4v14l-5-4H3ZM16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/>',
  restart: '<path d="M4 5v6h6M4.5 10a8 8 0 1 1 1.6 7"/>',
};
const icon = name => `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24"
  fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;

function buildStation() {
  const root = document.createElement("section");
  root.id = "instrument";
  root.className = "gml-stage stage-v2";
  root.setAttribute("aria-label", "Instrument");
  root.innerHTML = `
    <div class="stage-console">
      <label class="gs-select"><select id="toneSelect" aria-label="Instrument sound">
        ${Object.entries(TONES).map(([id, name]) => `<option value="${id}">${name}</option>`).join("")}
      </select></label>
      <div id="gsMode" role="group" aria-label="Gesture Guide" class="gs-segment">
        <button type="button" data-guide="guided" title="Follow both hands to the beat">Guided</button>
        <button type="button" data-guide="assisted" title="Follow chord names and timing">Assisted</button>
        <button type="button" data-guide="self" title="Move on when you play each chord">Self-paced</button>
        <button type="button" data-guide="free" title="Play without hints">Freestyle</button>
      </div>
      <button type="button" id="audioToggle">${icon("speaker")}<span>Enable audio</span></button>
      <button type="button" id="cameraToggle">${icon("camera")}<span>Enable camera</span></button>
      <button id="gsSettings" type="button" title="Stage settings" aria-label="Stage settings" aria-haspopup="dialog">${glyph("SlidersHorizontal",19)}</button>
      <div id="capture-slot"></div>
    </div>
    <div id="stage" data-mounted-stage data-camera="off">
      <video id="webcam" playsinline autoplay muted hidden></video>
      <canvas id="overlay" aria-hidden="true"></canvas>
      <canvas id="ghost-layer" aria-hidden="true"></canvas>
      <div id="stageCoach" hidden>
        <span id="coachMessage" role="status"></span>
        <button type="button" id="coachNext"></button><button type="button" id="coachSkip">Skip</button>
      </div>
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
      <div class="gs-transport">
        <div class="gs-actions">

          <button type="button" id="gsClock" hidden>Start rhythm</button>
          <button type="button" id="holdPad" hidden>Hold</button>

        </div>

      </div>
      <progress id="gsTime" aria-label="Guide progress" max="1" value="0" hidden></progress>
      <div id="startupStatus" role="alert" hidden></div>
    </div>
    <div class="stage-pads">
      <div id="gsPads" role="group" aria-label="Chords"></div>
      <button type="button" id="gsRestart" title="Restart" aria-label="Restart">${icon("restart")}</button>
    </div>
    <dialog id="stage-settings" aria-labelledby="gsSettingsTitle">
      <div class="stage-settings-top"><h2 id="gsSettingsTitle">Stage settings</h2>
        <button type="button" id="gsClose" aria-label="Close settings">${glyph("X")}</button></div>
      <div class="stage-setting" id="gsTempo"><span>Tempo <small id="gsBpm"></small></span>${holdOptions()}</div>
      <div class="stage-setting"><span>Key <small id="gsMap"></small></span>
        <label class="gs-select" id="gsKey"><select id="keySelect" aria-label="Instrument key"></select></label>
      </div>
      <div class="stage-setting"><span>Theme</span>
        <div role="group" aria-label="Background" class="gs-segment">
          <button type="button" data-mode="starfield">Starfield</button>
          <button type="button" data-mode="camera">Live camera</button>
        </div>
      </div>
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
      <div class="stage-setting"><span>Display</span>
        <button type="button" id="fullscreenToggle" aria-pressed="false">${icon("full")}<span>Fullscreen</span></button>
      </div>
      <h3>Recording</h3>
      <div id="stage-record-settings"></div>
      <button id="coachAgain" type="button">Show first-chord guide</button>
      <details id="advancedControls">
        <summary>Gesture controls</summary>
        <div class="gs-tip">
          <img src="${handImage("sequence")}" alt="" width="60" height="60">
          <div><strong>Play a four-chord pattern</strong>
            <div id="progressionSteps">${PROGRESSION.map((_, i) =>
              `<span data-step="${i}"><span class="step-chord"></span></span>`).join("")}</div>
            <p>Raise only your right index and little finger. Relax your hand before playing it again.</p>
          </div>
        </div>
        <p>Choose your root with the left hand. Raise one to five fingers, or use index and little finger for six. Add your thumb for seven. Move your left wrist to your right for minor.</p>
        <p>On your right hand, raise one finger for a chord, two for an inversion, three or four for sevenths. Extend your thumb to go down an octave. Lift your wrist for volume or tilt it to change the sound.</p>
        <div class="gs-reading">Left hand <span id="leftHandStatus"></span></div>
        <div class="gs-reading">Right hand <span id="rightHandStatus"></span></div>
        <div class="gs-reading">Sounding notes <span id="pitchDisplay"></span></div>
        <div class="gs-reading">Expression <span id="distortionDisplay"></span></div>
      </details>
    </dialog>
    <div hidden>
      <button type="button" id="sessionToggle">${icon("camera")}<span>Start camera &amp; audio</span></button>
      <span id="gsTitle"></span><span id="gsInstruction"></span><span id="gsPractice"></span>
      <button id="previewChord" type="button"></button>
      <select id="displaySelect" aria-label="Background"><option value="starfield">Starfield</option><option value="camera">Live camera</option></select>
      <span id="cameraStatus"></span><span id="audioStatus"></span><span id="qualityDisplay"></span>
      <span id="noteDisplay"></span><span id="chordClasses"></span>
    </div>`;
  return root;
}

// The original canvas renderer binds to one webcam and canvas at module load.
// Move those same nodes between mounts. Do not recreate the tracker or synth
// when changing modes, and never keep a live camera when leaving this route.
let station, modules, runtime, active;
export function mountStage(host, arrangement, options = {}) {
  active?.();
  station ||= buildStation();
  const $ = id => station.querySelector("#" + id);
  const life = new AbortController();
  const { signal } = life;
  host.replaceChildren(station);
  station.hidden = false;
  station.inert = true;
  $("stage").dataset.idleFree=String(!arrangement);
  const markPlayed=()=>{
    if(!arrangement)$("stage").dataset.idleFree="false";
  };
  document.addEventListener("gesturelab:manual-chord",markPlayed,{signal});
  document.addEventListener("gesturelab:preview",markPlayed,{signal});
  const key = arrangement?.mappingKey || (Object.hasOwn(HZ, options.key) ? options.key : "C");
  const keySelect = $("keySelect");
  const tone = Object.hasOwn(TONE_PRESETS, options.tone) ? options.tone : "warmSynth";
  $("toneSelect").value = tone;
  keySelect.replaceChildren(...Object.entries(HZ).map(([note, hz]) => {
    const option = new Option(pretty(note), String(arrangement && note === key ? arrangement.tonicHz : hz));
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
  $("gsSettings").addEventListener("click",()=>panel.showModal(),{signal});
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
    runtime?.instrument.setExpression(response,filter/100);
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
    if(!runtime?.instrument.calibrateWrist(calibrated)) {
      $("calibrationHint").textContent="Keep your right hand in view and try again.";
      return;
    }
    calibrated=!calibrated;
    calibration();
  },{signal});
  calibration();
  $("advancedControls").open = false;
  $("gsPractice").textContent = "";
  $("gsMode").hidden = !arrangement;
  const ghost = ghostLayer(station, signal);
  const clock = holdClock(arrangement,options.rate??1);
  const feel = clock && bindHoldView(station,clock,signal);
  const prompt = clock && changeCue(station,clock);
  let preparedIndex=-1,preparedUntil=-Infinity,missingUntil=-Infinity;
  const clearReady=()=>{preparedIndex=-1;preparedUntil=missingUntil=-Infinity;};
  let ctx,pulse,pending=false,version=0,clickOn=true,heldKey=null,armed=false;
  $("holdSpeed").value=String(clock?.rate??1);
  $("holdClick").setAttribute("aria-pressed","true");
  $("gsRhythm").hidden=$("holdControls").hidden=$("holdPad").hidden=true;
  $("gsClock").disabled=false;
  const guides = [...station.querySelectorAll("button[data-guide]")];
  for(const button of guides) button.hidden=!clock && ["guided","assisted"].includes(button.dataset.guide);
  const validMode=value=>value==="free" || value==="self" && arrangement || ["guided","assisted"].includes(value) && clock;
  let assistance=validMode(options.guideMode)?options.guideMode:clock?"guided":arrangement?"self":"free";
  let mode=assistance==="assisted"?"guided":assistance, frame=0, pads=[], at=0, auditioning=null, coach;
  const isRecording = () => station.dataset.recording === "true";
  let preparing=false;
  function liveCue(step,next,preview){
    preparing=preview;
    const free=mode==="free",timed=mode==="guided";
    const target=preview?next:step;
    $("gsLiveTarget").hidden=free||timed;
    $("gsLiveTips").hidden=free||!target||assistance==="assisted";
    $("gsLiveChord").textContent=preview
      ? (target?"Next · "+target.chord+" · "+spanText(target.beats):"Let it ring")
      : step ? (timed ? step.chord+" · "+spanText(step.beats) : "Play "+step.chord) + (next ? "   →   "+next.chord : "")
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
    for (const b of guides) b.setAttribute("aria-pressed", String(b.dataset.guide === assistance));
    $("coachAgain").hidden=free;
    $("gsTempo").hidden=!guided;
    coach?.refresh();
    $("gsCue").textContent = free ? "Play your own chords" : step ? guided ? "Hold for "+spanText(step.beats) : "Play" : end;
    $("gsGoal").textContent = free ? "Free Play" : step?.chord || (guided ? "End" : "✓");
    $("gsGoal").toggleAttribute("data-long", step?.chord.length >= 4);
    $("gsNext").textContent = free ? "Tap a chord below or enable the camera to play with your hands." : next ? "Next · " + next.chord + (guided ? "  ("+spanText(next.beats)+")" : "") : step ? "Last chord" : "";
    $("gsLeftCue").textContent = step?.left || "";
    $("gsRightCue").textContent = step?.right || "";
    for (const el of station.querySelectorAll(".gs-hand")) el.hidden = !step || free || assistance==="assisted";
    liveCue(step,next,false);
    $("gsRestart").hidden = free;
    $("gsTime").hidden = $("gsClock").hidden = !guided;
    const stats = guided ? summary.matches + " of " + steps.length + " held in time · Best combo " + summary.best : "All chords played.";
    $("gsInstruction").textContent = free ? "" : step ? `Phrase ${step.phrase + 1} · Chord ${at+1} of ${steps.length}` : stats;
    $("gsPractice").textContent = free ? "" : step ? guided ? "Watch the next hand shape. After 70%, get ready early and the chord rings to the line." : `Left: ${step.left}. Right: ${step.right}.` :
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
  const cursor = arrangement && practiceCursor(arrangement.steps, progress);
  const activeTime=()=>mode==="guided" ? clock.snapshot() : null;
  // Read the audio clock immediately before playing, even when the
  // detector frame ran before the UI frame at a chord boundary.
  function instrumentTime(){
    if(mode!=="guided")return null;
    if(!clock.running)return clock.snapshot();
    const s=clock.read(ctx.currentTime);
    if(s.index!==at)paint(s);
    return s;
  }
  function release(){
    heldKey=null;armed=false;
    auditioning=null;
    $("holdPad").classList.remove("is-held");
    runtime?.instrument.releaseGuide();
  }
  function stopTick(){
    clearReady();
    cancelAnimationFrame(frame);
    pulse?.stop();
    pulse=null;
    release();
  }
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
      loading?"Getting ready…":data.camera==="live"?"Start rhythm":"Play with pads";
    $("gsClock").disabled=pending||loading&&!clock.running;
    if($("gsClock").textContent!==label)$("gsClock").textContent=label;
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
      $("gsClock").disabled=false;
      stopTick();clock?.reset();
      if(cursor)cursor.reset();else progress(0);
      if(mode==="guided")paint(clock.snapshot());else {feel?.hide();prompt?.hide();}
      updatePads();
    },
    async start(){
      if(signal.aborted||mode!=="guided"||clock.running||pending||!runtime)return;
      if(clock.snapshot().phase==="done")this.reset();
      const ticket=++version;
      pending=$("gsClock").disabled=true;
      try{
        const source=await runtime.instrument.recordingSource(signal);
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
  for (const button of guides) button.addEventListener("click",()=>guide.setMode(button.dataset.guide),{signal});
  $("gsClock").addEventListener("click",()=>guide.running ? guide.pause() : guide.start(),{signal});
  $("holdSpeed").addEventListener("change",event=>{
    if(mode!=="guided"||!clock||clock.running)return;
    clock.setRate(Number(event.target.value));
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
    $("cameraToggle").title=$("cameraToggle").textContent.trim();
    $("audioToggle").title=$("audioToggle").textContent.trim();
    if (!live) lastPair=-Infinity;
    calibration();
    if(camera==="error" && $("startupStatus").textContent)
      $("startupStatus").textContent="Camera unavailable. Tap the chords below to play.";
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
  document.addEventListener("gesturelab:hands",({detail})=>{
    if (mode !== "free" && assistance!=="assisted") ghost.update(detail);
    const {left,right,now,played}=detail;
    if(left && right)lastPair=now;
    else if(now-lastPair<160)return;
    const label=left&&right ? mode!=="free" && matchesGesture(arrangement.steps[at],played,left,right)?
      "✓ Matched":"Both hands" : left||right ? left?"Left hand":"Right hand" :
      Number.isFinite(lastPair)?"Tracking lost":"Looking for hands";
    if($("handSignal").textContent!==label)$("handSignal").textContent=label;
  },{signal});
  // The camera path always requires both the indicated fingers and real pitches.
  function observe(played,now,left,right){
    if(signal.aborted||mode==="free")return;
    if(at===0 && matchesGesture(arrangement.steps[0],played,left,right))coach.success();
    if(mode==="self"){
      const target=arrangement.steps[at];
      if(target)cursor.observe(matchesGesture(target,played,left,right)?played:null,now);
    }else if(clock.running){
      const time=ctx.currentTime,s=clock.read(time);
      if(s.index!==at)paint(s);
      if(s.step){
        // Preparing a pose is feedback only. Credit starts on the actual
        // beat and still requires the new harmony's measured notes.
        const valid=matchesGesture(s.step,played,left,right);
        if((!left||!right)&&s.matching)missingUntil=time+.09;
        else if(left&&right)missingUntil=-Infinity;
        if(s.phase==="playing"&&s.next&&s.remaining<=2&&fits(s.next,left,right)){
          preparedIndex=s.index;
          preparedUntil=time+.105;
        }else if(left&&right)clearReady();
        clock.observe(time,"hand",valid);
      }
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
    const heard=await runtime.instrument.auditionPose(s.step,clock.rate,s);
    if(signal.aborted||heldKey!==key||!guide.running)return;
    if(!heard){release();return;}
    const now=ctx.currentTime,here=clock.read(now);
    if(here.index!==s.index){release();return;}
    clock.observe(now,"pad",true);
    if(s.index===0)coach.success();
    $("holdPad").classList.add("is-held");
    auditioning=s.index;updatePads();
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
  const modes = [...station.querySelectorAll("button[data-mode]")];
  function setMode(value) {
    $("displaySelect").value = value;
    $("displaySelect").dispatchEvent(new Event("change"));
    modes.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mode === value)));
    $("stage").dataset.mode = value;
  }
  function updatePads() {
    const locked = $("previewChord").disabled;
    if (!locked && !$("previewChord").dataset.playing) auditioning = null;
    pads.forEach((pad, i) => {
      pad.disabled = locked;
      const label = (guide.running ? "Hold " : isRecording() ? "Play " : "Preview ") + pad.textContent + ", chord " + (i+1) + (pad.dataset.beats?", "+pad.dataset.beats:"");
      if (pad.getAttribute("aria-label") !== label) pad.setAttribute("aria-label",label);
      pad.classList.toggle("gs-hearing", i === auditioning);
      pad.setAttribute("aria-pressed", String(i === auditioning));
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
    const steps = arrangement?.steps || MAJOR_SCALE[currentKey()].map((_, i) => {
      const pose = { degree: i+1, major: ![1,2,5].includes(i), voicing: 1, lowOctave: false };
      return { ...pose, chord: chordName(pose, currentKey()), notes: chordNotes(pose, Number(keySelect.value)) };
    });
    pads = steps.map((step, i) => {
      const pad = document.createElement("button");
      pad.type = "button";
      pad.textContent = step.chord;
      if(step.colour)pad.title=step.colour.label+" · "+step.colour.tones.join(" · ");
      pad.setAttribute("aria-label", `Preview ${step.chord}, chord ${i+1}`);
      if (i && steps[i-1].phrase !== step.phrase) pad.className = "gs-break";
      holdButton(pad,i);
      pad.addEventListener("click", async () => {
        if (signal.aborted || !runtime || guide.running) return;
        const heard = await runtime.instrument.auditionPose(step,clock?.rate??options.rate??1);
        if (!heard || signal.aborted) return;
        auditioning = i;
        if(i===0 && at===0)coach.success();
        if(mode==="self")cursor.tap(i);
        updatePads();
        if (mode === "free") $("gsGoal").textContent = step.chord;
      });
      return pad;
    });
    $("gsPads").replaceChildren(...pads);
    $("gsPads").scrollLeft = 0;
    progress(at);
    updatePads();
  }
  keySelect.addEventListener("change",()=>{
    if (!arrangement) { buildPads(); return; }
    const destination=currentKey();
    // Until the parent has recompiled the score, never apply a new tonic
    // to the original chord numbers or to an active recording.
    keySelect.value=String(arrangement.tonicHz);
    if (destination===key || keySelect.disabled || isRecording()) return;
    panel.close();
    options.onKey?.(destination);
  },{signal});
  $("gsRestart").addEventListener("click", () => guide.reset(), {signal});
  for (const button of modes) button.addEventListener("click", () => setMode(button.dataset.mode), { signal });
  const feedback = new MutationObserver(updatePads);
  feedback.observe($("previewChord"), { attributes: true, attributeFilter: ["disabled", "data-playing"] });
  buildPads();
  guide.reset();
  modules ||= Promise.all([import("../instrument.js?v=next1"), import("../fullscreen.js")])
    .then(([instrument, full]) => runtime = { instrument, full });
  modules.then(({instrument}) => {
    if (signal.aborted) return;
    instrument.attachInstrument(observe,()=>mode==="free"?null:arrangement?.steps[at],options.rate??1,instrumentTime,fits);
    setMode(options.theme==="camera"?"camera":"starfield");
    instrument.setExpression(Number($("gsSense").value),$("gsFilter").valueAsNumber/100);
    status($("stage").dataset);
    station.inert = false;
    updatePads();
    options.onReady?.({station,instrument,signal,guide});
  }).catch(() => {
    if (signal.aborted) return;
    $("startupStatus").hidden = false;
    $("startupStatus").textContent = "The instrument couldn’t load. Check your connection and reload.";
  });
  return active = () => {
    if (signal.aborted) return;
    life.abort();
    feedback.disconnect();
    runtime?.full.exitPerformance();
    runtime?.instrument.releaseInstrument();
    $("gsPads").replaceChildren();
    station.hidden = true;
    // Dynamic imports need the original nodes even after a fast route change.
    // Keep them addressable only until both singletons finish evaluating.
    if (!runtime) {
      document.body.append(station);
      modules.finally(() => { if (station.hidden) station.remove(); }).catch(() => {});
    } else station.remove();
    active = null;
  };
}
