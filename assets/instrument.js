// Gesture Music Lab, adapted from Gesture Synth by Eric Wei. See ../LICENSE.
import { ensemble } from "./lab/ensemble.js?v=hold2";
import { MAJOR_SCALE, PROGRESSION, PoseStabilizer, Progression, SynthEngine, chordNotes, describePitches, horns, numeral, raisedCount, readPose, wristTilt, wristVolume } from "./music.js?v=next1";
import { renderView, resizeView } from "./visuals.js?v=next1";

const ui = Object.fromEntries([
  "stage", "webcam", "overlay", "cameraToggle", "audioToggle", "cameraStatus", "audioStatus",
  "trackingStatus", "startupStatus", "keySelect", "toneSelect", "displaySelect",
  "noteDisplay", "chordDisplay", "qualityDisplay", "distortionDisplay", "stagePrompt",
  "volumeMeter", "previewChord", "sessionToggle", "leftHandStatus", "rightHandStatus", "pitchDisplay", "chordClasses"
].map(id => [id, document.getElementById(id)]));
const bars = [...document.querySelectorAll(".vol-bar")];
const sequenceSteps = [...document.querySelectorAll("#progressionSteps [data-step]")];
let synth = new SynthEngine();
let observeManualFrame = null, isShape=null;
let band=null,accompaniment=null,goal=null,timing=null,lessonRate=1;
// The four measured oscillators remain the actual notes controlled by the hands.
// Authored bass, inner parts and ornaments share the same recorded output.
function withBand(step,seconds,gesture=false,elapsed=0) {
  accompaniment?.cut();
  if (!step?.colour) {accompaniment=null;return;}
  band ||= ensemble(synth.ctx,synth.filter);
  accompaniment=band.chord(step,synth.preset,synth.ctx.currentTime,seconds,{solo:gesture,level:gesture?.61:.91,elapsed});
}
const VISION = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35";
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
let stabilizer = new PoseStabilizer();
let responseMs=46, filterAmount=1, wristOffset=0;
export function setExpression(response, filter) {
  responseMs = [20,46,85].includes(response) ? response : 46;
  filterAmount = Math.max(0,Math.min(1,filter));
}
export function calibrateWrist(reset=false) {
  if (!reset && (!right || performance.now()-lastVideoFrameAt>200)) return false;
  wristOffset = reset ? 0 : Math.max(-.5,Math.min(.5,.6-wristVolume(right)));
  return true;
}
let progression = new Progression();
let generation = 0;
let detector = null;
let animation = 0;
let visualSample = null;
let left = null;
let right = null;
let lastVideoTime = -1;
let lastVideoFrameAt = -Infinity, lastGoodAt = -Infinity;
let waitingVideo=0,unread=false;
// A camera may run at 24 or 30 fps while the display runs at 60 or 120.
// Decode each available set of landmarks once. Keep the music and the
// animation clock independent from the camera cadence.
function watchFrames(){
  if(!ui.webcam.requestVideoFrameCallback||waitingVideo)return;
  waitingVideo=ui.webcam.requestVideoFrameCallback(()=>{
    waitingVideo=0;
    if(!detector||document.hidden)return;
    unread=true;watchFrames();
  });
}
function unwatchFrames(){
  if(waitingVideo)ui.webcam.cancelVideoFrameCallback?.(waitingVideo);
  waitingVideo=0;unread=false;
  lastVideoFrameAt=lastGoodAt=-Infinity;
}
let cameraMessage = "";
let audioMessage = "";
let changingAudio = false;
let audioRequest = 0;
let fadingOut = false;
let startingSession = null;
let previewRequested = false;
let previewTimer = 0;
let lastSession = "";
let lastManualChord = "";
let pendingHint = null;
let hintSince = 0;
let displayedPitchKey = "";
let activeStep = -1;
let phrase = null;
let nextSampleAt = 0;
const lessonHands = {
  left: { candidate: false, correct: false, since: 0 },
  right: { candidate: false, correct: false, since: 0 }
};
const HINT_DELAY = 320;
const MIN_PLAY_LEVEL = 0.06;

function write(el, value) {
  if (el && el.textContent !== value) el.textContent = value;
}
function writeButton(button, value) {
  write(button.querySelector("span") || button, value);
}
function publishStatus() {
  const message = [cameraMessage, audioMessage].filter(Boolean).join(" ");
  write(ui.startupStatus, message);
  ui.startupStatus.hidden = !message;
  ui.startupStatus.classList.toggle("error", Boolean(message));
}
function setPrompt(message = "") {
  if (!ui.stagePrompt) return;
  write(ui.stagePrompt, message);
  if (ui.stagePrompt.hidden !== !message) ui.stagePrompt.hidden = !message;
}
function publishSession() {
  // The caller may still be updating the tracking label or displaying an error.
  queueMicrotask(() => {
    const { camera, audio } = ui.stage.dataset;
    const trackingReady = Boolean(detector);
    ui.stage.dataset.trackingReady = String(trackingReady);
    const pending = startingSession || camera === "requesting" || (camera === "live" && !trackingReady);
    const label = pending ? "Cancel start" : camera === "live" && audio === "running" ? "Stop playing" : "Start camera & audio";
    if (ui.sessionToggle) writeButton(ui.sessionToggle, label);
    const session = camera + "/" + audio + "/" + trackingReady;
    if (session === lastSession) return;
    lastSession = session;
    document.dispatchEvent(new CustomEvent("gesturelab:session", { detail: { camera, audio, trackingReady } }));
  });
}
function cameraState(state, status, action) {
  ui.stage.dataset.camera = state;
  setHandStandby(state);
  write(ui.cameraStatus, status);
  writeButton(ui.cameraToggle, action);
  ui.previewChord.disabled = state === "live" || state === "requesting";
  ui.previewChord.title = ui.previewChord.disabled
    ? "Stop the camera to preview a chord."
    : "Hear the selected key and timbre without a camera.";
  publishSession();
}
function audioState() {
  const state = synth.ctx?.state || "off";
  ui.stage.dataset.audio = state;
  write(ui.audioStatus, state === "running" ? "On" : state === "off" ? "Off" : "Muted");
  writeButton(ui.audioToggle, state === "running" ? "Mute audio" : state === "off" ? "Enable audio" : "Resume audio");
  if (previewTimer && state !== "running") stopPreview();
  if (state !== "running") lastManualChord = "";
  if (state !== "running" && phrase) phrase.valid = false;
  publishSession();
}
async function changeAudio(enable) {
  const request = ++audioRequest;
  changingAudio = true;
  ui.audioToggle.setAttribute("aria-disabled", "true");
  ui.previewChord.setAttribute("aria-disabled", "true");
  audioMessage = "";
  try {
    if (enable) {
      // This is a musical instrument explicitly started by the player.
      try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
    } else if (!synth.ctx) {
      return true;
    }
    synth.ensureContext();
    synth.ctx.onstatechange = audioState;
    if (enable) {
      fadingOut = false;
      await synth.ctx.resume();
    } else {
      fadingOut = true;
      if (phrase) phrase.valid = false;
      stopPreview();
      synth.stop();
      // Give the master gain's 50 ms ramp time to finish before suspending output.
      if (synth.ctx.state === "running") await new Promise(resolve => setTimeout(resolve, 60));
      if (request !== audioRequest) return false;
      await synth.ctx.suspend();
    }
    if (request !== audioRequest) return false;
    audioState();
    return true;
  } catch (error) {
    if (request !== audioRequest) return false;
    console.error("Web Audio could not change state:", error);
    ui.stage.dataset.audio = "error";
    write(ui.audioStatus, "Error");
    writeButton(ui.audioToggle, "Retry audio");
    audioMessage = (window.AudioContext || window.webkitAudioContext)
      ? "Audio could not change state. Select Retry audio and check your browser’s sound settings."
      : "Web Audio is unavailable in this browser. Open the instrument in a browser with Web Audio support.";
    publishSession();
    return false;
  } finally {
    if (request === audioRequest) {
      changingAudio = false;
      fadingOut = false;
      ui.audioToggle.removeAttribute("aria-disabled");
      ui.previewChord.removeAttribute("aria-disabled");
      publishStatus();
      publishSession();
    }
  }
}
ui.audioToggle.addEventListener("click", () => {
  if (changingAudio) return;
  startingSession = null;
  void changeAudio(synth.ctx?.state !== "running");
});
function stopPreview() {
  previewRequested = false;
  if (!previewTimer) return;
  clearTimeout(previewTimer);
  previewTimer = 0;
  resetMusic();
  delete ui.previewChord.dataset.playing;
  writeButton(ui.previewChord, "Preview chord");
}
ui.previewChord.addEventListener("click", () => auditionPose());
// End the current chord without dropping the tracked hands between bars.
export function releaseGuide(){
  lastGoodAt=-Infinity;
  stopPreview();
  band?.stop();accompaniment=null;
  if(synth.currentKey)synth.stop();
  lastManualChord="";
}
export async function auditionPose(target,rate=1,guide=null) {
  // Immediately after camera denial, a new tap may supersede the 60 ms
  // fade-out of the combined start attempt. changeAudio cancels the stale mute.
  if ((changingAudio && !fadingOut) || ui.previewChord.disabled) return;
  if (previewTimer) {
    stopPreview();
    if (!target) return;
  }
  previewRequested = true;
  if (!await changeAudio(true) || synth.ctx?.state !== "running" || !previewRequested || document.hidden) return;
  const key = ui.keySelect.selectedOptions[0].dataset.note;
  const pose = target || { degree: 1, major: true, voicing: 1 };
  const tonic = MAJOR_SCALE[key][pose.degree - 1];
  const chord = target?.chord || tonic;
  synth.updateFilterSweep(0);
  const seconds=guide?guide.beats*60/guide.bpm:target?.colour?Math.max(.5,Math.min(5,target.durationMs/(rate*1000))):1.5;
  synth.playNotes(chordNotes(pose, Number(ui.keySelect.value)),target?.colour?.id ? .16 : 1);
  const elapsed=guide?guide.within*60/guide.bpm:0;
  withBand(target,seconds,false,elapsed);
  showPitches(tonic);
  synth.setVolume(target?.colour?.id ? .34 : .22);
  write(ui.noteDisplay, tonic);
  write(ui.chordDisplay, chord + " (" + numeral(pose) + ")");
  write(ui.qualityDisplay, VOICINGS[pose.major ? "major" : "minor"][pose.voicing]);
  ui.previewChord.dataset.playing = "true";
  writeButton(ui.previewChord, "Stop preview");
  previewTimer = setTimeout(stopPreview,(seconds-elapsed)*1000+(guide?0:target?.colour?160:0));
  document.dispatchEvent(new CustomEvent("gesturelab:preview", {
    detail: { chord: ui.chordDisplay.textContent, degree: pose.degree, voicing: pose.voicing }
  }));
  return true;
}

function updateProgressionLabels() {
  const notes = MAJOR_SCALE[ui.keySelect.selectedOptions[0].dataset.note];
  for (const el of sequenceSteps) {
    const step = PROGRESSION[Number(el.dataset.step)];
    write(el.querySelector(".step-chord"), notes[step.degree - 1] + (step.major ? "" : "m"));
  }
}
ui.keySelect.addEventListener("change", () => {
  stopPreview();
  updateProgressionLabels();
});
ui.toneSelect.addEventListener("change", () => {
  stopPreview();
  band?.stop();accompaniment=null;
  synth.setTone(ui.toneSelect.value);
});
synth.setTone(ui.toneSelect.value);
try {
  if (localStorage.getItem("gestureMusicLab.displayMode") === "camera") ui.displaySelect.value = "camera";
} catch { /* Optional persistence. */ }
ui.displaySelect.addEventListener("change", () => {
  try { localStorage.setItem("gestureMusicLab.displayMode", ui.displaySelect.value); } catch {}
  if (!animation) drawIdle();
});

export async function loadDetector() {
  const { FilesetResolver, HandLandmarker } = await import(VISION + "/vision_bundle.mjs");
  const fileset = await FilesetResolver.forVisionTasks(VISION + "/wasm");
  const options = { baseOptions: { modelAssetPath: MODEL, delegate: "GPU" }, runningMode: "VIDEO", numHands: 2 };
  try {
    return await HandLandmarker.createFromOptions(fileset, options);
  } catch (error) {
    console.info("GPU tracking unavailable, trying CPU.", error);
    return HandLandmarker.createFromOptions(fileset, {
      ...options, baseOptions: { modelAssetPath: MODEL, delegate: "CPU" }
    });
  }
}
function drawIdle() {
  renderView(ui.displaySelect.value, null, null, 0, 0, null, 0, performance.now());
}
function showPitches(root = "") {
  const key = root ? synth.currentKey + "/" + root : "silent";
  if (displayedPitchKey === key) return;
  displayedPitchKey = key;
  const frequencies = root ? synth.voices.map(voice => voice.oscillators[0].osc.frequency.value) : [];
  const { notes, classes } = frequencies.length ? describePitches(frequencies, root) : { notes: [], classes: [] };
  write(ui.pitchDisplay, notes.join(" · ") || "—");
  write(ui.chordClasses, classes.join(" · ") || "—");
  // The cover drawing observes pitch changes after the synth chooses its voices.
  document.dispatchEvent(new CustomEvent("gesturelab:pitches", { detail: { frequencies, notes } }));
}
function highlightStep(step) {
  if (activeStep === step) return;
  activeStep = step;
  for (const el of sequenceSteps) {
    if (Number(el.dataset.step) === step) el.setAttribute("aria-current", "step");
    else el.removeAttribute("aria-current");
  }
}
function setHandStandby(camera) {
  const handState = { off: "Camera off", requesting: "Waiting for camera", error: "Camera unavailable",
    live: detector ? "Not detected" : "Loading tracker" }[camera];
  write(ui.leftHandStatus, handState);
  write(ui.rightHandStatus, handState);
}
function setHandLevel(volume) {
  const percent = String(Math.round(volume * 100));
  if (ui.volumeMeter.getAttribute("aria-valuenow") !== percent) {
    ui.volumeMeter.setAttribute("aria-valuenow", percent);
  }
  const lit = Math.round(volume * bars.length);
  bars.forEach(bar => bar.classList.toggle("lit", Number(bar.dataset.index) >= bars.length - lit));
}
function resetMusic() {
  visualSample=null;
  lastGoodAt=-Infinity;
  band?.stop();accompaniment=null;
  lastManualChord = "";
  pendingHint = null;
  stabilizer = new PoseStabilizer();
  progression = new Progression();
  left = right = null;
  for (const hand of Object.values(lessonHands)) {
    hand.candidate = hand.correct = false;
    hand.since = 0;
  }
  synth.stop();
  phrase = null;
  nextSampleAt = 0;
  showPitches();
  highlightStep(-1);
  setHandStandby(ui.stage.dataset.camera);
  write(ui.noteDisplay, "—");
  write(ui.chordDisplay, "—");
  write(ui.qualityDisplay, "—");
  write(ui.distortionDisplay, "Filter: 0%");
  setHandLevel(0);
}
// A capture can only tap the current stage's post-limiter signal. Library
// previews own a separate audio context and are never routed into this node.
export async function recordingSource(signal) {
  signal.throwIfAborted();
  stopPreview();
  const current = synth;
  if (current.ctx?.state !== "running" || fadingOut) {
    if (!await changeAudio(true)) throw new Error("Enable instrument audio and try again.");
  }
  signal.throwIfAborted();
  if (current !== synth || !current.waveShaper || current.ctx.state !== "running") {
    throw new Error("The instrument is no longer active.");
  }
  return current.waveShaper;
}

function stopCamera() {
  stopPreview();
  generation++;
  if (animation) cancelAnimationFrame(animation);
  animation = 0;
  ui.webcam.srcObject?.getTracks().forEach(track => track.stop());
  ui.webcam.srcObject = null;
  unwatchFrames();
  detector?.close();
  detector = null;
  lastVideoTime = -1;
  resetMusic();
  cameraMessage = "";
  publishStatus();
  setPrompt();
  cameraState("off", "Off", "Enable camera");
  write(ui.trackingStatus, "Off");
  drawIdle();
}
function cameraError(message, status, trackingStatus = "Off") {
  stopCamera();
  cameraState("error", status, "Retry camera");
  write(ui.trackingStatus, trackingStatus);
  cameraMessage = message;
  publishStatus();
}
async function startCamera() {
  stopPreview();
  const session = ++generation;
  cameraMessage = "";
  publishStatus();
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraError("Camera access requires HTTPS or localhost and a browser with camera support.", "Unavailable");
    return;
  }
  cameraState("requesting", "Starting", "Cancel request");
  setPrompt("Allow camera access in your browser to begin.");
  write(ui.trackingStatus, "Waiting");
  let loadingModel = false;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false
    });
    if (generation !== session) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    const track = stream.getVideoTracks()[0];
    track.addEventListener("ended", () => {
      if (generation === session) cameraError("The camera disconnected. Reconnect it and retry.", "Stopped");
    }, { once: true });
    ui.webcam.srcObject = stream;
    await ui.webcam.play();
    if (generation !== session) return;
    cameraState("live", "On", "Stop camera");
    write(ui.trackingStatus, "Loading");
    setPrompt("Loading the hand tracker…");
    loadingModel = true;
    const loaded = await loadDetector();
    if (generation !== session) {
      loaded.close();
      return;
    }
    detector = loaded;
    unread=true;watchFrames();
    write(ui.trackingStatus, "Looking");
    publishSession();
    animation = requestAnimationFrame(frame);
    return true;
  } catch (error) {
    if (generation !== session) return;
    console.error("Instrument setup:", error);
    if (loadingModel) {
      cameraError("Hand tracking could not load. Check your connection and retry the camera.", "Off", "Error");
    } else if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      cameraError("Camera permission was blocked. Allow camera access in this site's settings, then retry.", "Blocked");
    } else if (error.name === "NotFoundError") {
      cameraError("No camera was found. Connect a camera and retry.", "No device");
    } else {
      cameraError("The camera could not start. Check the connection and close other apps using it, then retry.", "Error");
    }
  }
}
ui.cameraToggle.addEventListener("click", () => {
  startingSession = null;
  if (["live", "requesting"].includes(ui.stage.dataset.camera)) stopCamera();
  else startCamera();
});

// Start both permission-bound operations within the same explicit user activation.
// If setup fails, roll back only the resources this combined action acquired.
ui.sessionToggle?.addEventListener("click", async () => {
  const camera = ui.stage.dataset.camera;
  if (startingSession || camera === "requesting" || (camera === "live" && !detector)) {
    const mute = startingSession?.ownsAudio;
    startingSession = null;
    stopCamera();
    if (mute) void changeAudio(false);
    return;
  }
  if (camera === "live" && synth.ctx?.state === "running") {
    stopCamera();
    void changeAudio(false);
    return;
  }
  const attempt = { ownsCamera: camera !== "live", ownsAudio: synth.ctx?.state !== "running" || fadingOut };
  startingSession = attempt;
  publishSession();
  async function startPart(operation, part) {
    if (!await operation) throw part;
  }
  try {
    await Promise.all([
      startPart(attempt.ownsAudio ? changeAudio(true) : true, "audio"),
      startPart(attempt.ownsCamera ? startCamera() : true, "camera")
    ]);
  } catch (failedPart) {
    if (attempt !== startingSession) return;
    if (failedPart === "audio" && attempt.ownsCamera) stopCamera();
    if (failedPart === "camera" && attempt.ownsAudio && synth.ctx) void changeAudio(false);
  } finally {
    if (attempt === startingSession) startingSession = null;
    publishSession();
  }
});

function readHands(results) {
  left = right = null;
  results.landmarks.forEach((landmarks, index) => {
    const side = results.handedness[index]?.[0]?.categoryName;
    if (side === "Left") left = landmarks;
    if (side === "Right") right = landmarks;
  });
}
const VOICINGS = {
  major: ["", "Root position", "First inversion", "Major seventh", "Dominant seventh"],
  minor: ["", "Root position", "First inversion", "Minor seventh", "Diminished seventh"]
};
function updateHandStatuses(raw, pose, trigger, key, fingers) {
  let leftStatus = "Not detected";
  if (left) {
    leftStatus = raw && raw.degree === pose?.degree
      ? "Degree " + numeral({ ...raw, major: true }) + " · " + MAJOR_SCALE[key][raw.degree - 1]
      : raw ? "Detected · hold briefly" : "Detected · choose a root";
  }
  write(ui.leftHandStatus, leftStatus);
  let rightStatus = "Not detected";
  if (right) {
    if (trigger) rightStatus = "Progression gesture";
    else if (!fingers) rightStatus = "Detected · no voicing";
    else if (raw) rightStatus = VOICINGS[raw.major ? "major" : "minor"][fingers];
    else rightStatus = ["", "Root position", "First inversion", "Seventh voicing", "Four-finger voicing"][fingers];
  }
  write(ui.rightHandStatus, rightStatus);
}

// Debounce each hand independently using detector timestamps rather than display
// frames. A paused video cannot turn one observation into a confirmed gesture.
function stableLessonHand(state, detected, matches, frameTime) {
  if (!detected) {
    state.correct = state.candidate = false;
  } else if (state.candidate !== matches) {
    state.candidate = matches;
    state.since = frameTime;
  } else if (frameTime - state.since >= 100) {
    state.correct = matches;
  }
  return state.correct;
}

function firstChordFeedback(raw, playing, manualIsAudible, trigger, rightFingers) {
  // Use the same tip/PIP and thumb/IP comparisons as the original mapper. The
  // exercise specifies index fingers; other single-finger voicings still play.
  const leftIndexUp = Boolean(left && left[8].y < left[6].y);
  const rightIndexUp = Boolean(right && right[8].y < right[6].y);
  const rightThumbOut = Boolean(right && right[4].x > right[3].x);
  const leftMatches = leftIndexUp && raw?.degree === 1 && raw.major;
  const rightMatches = rightIndexUp && rightFingers === 1 && !rightThumbOut && !trigger;
  const leftCorrect = stableLessonHand(lessonHands.left, left, leftMatches, lastVideoFrameAt);
  const rightCorrect = stableLessonHand(lessonHands.right, right, rightMatches, lastVideoFrameAt);
  return {
    leftDegree: raw?.degree || 0, leftMajor: raw?.major ?? null, rightFingers, rightThumbOut,
    leftIndexUp, rightIndexUp, trigger, leftCorrect, rightCorrect,
    firstChordCorrect: Boolean(manualIsAudible && leftMatches && rightMatches && leftCorrect && rightCorrect
      && playing.degree === 1 && playing.major && playing.voicing === 1 && !playing.lowOctave)
  };
}
function trackPhrase(sequence, audible, keyName) {
  highlightStep(sequence && audible ? sequence.step : -1);
  if (sequence) {
    if (!phrase) phrase = { heard: 0, valid: true, key: keyName };
    if (!audible || phrase.key !== keyName) phrase.valid = false;
    if (audible) phrase.heard |= 1 << sequence.step;
  } else if (phrase) {
    const completed = phrase.valid && phrase.heard === (1 << PROGRESSION.length) - 1;
    phrase = null;
    if (completed) document.dispatchEvent(new CustomEvent("gesturelab:progression-complete", { detail: { key: keyName } }));
  }
}
function nextPlayHint(pose, sequence, trigger, gain) {
  if (synth.ctx?.state !== "running") {
    return "Select “" + ui.audioToggle.textContent.trim() + "” to hear the instrument.";
  }
  if (sequence) return "";
  if (!left && !right) return "Bring both hands into view with your palms facing the camera.";
  if (!left) return "Bring your left hand into view to choose the root note.";
  if (!right) return "Bring your right hand into view and raise its index finger.";
  if (!pose) return "Raise your left index finger to choose the root note.";
  if (!pose.voicing || trigger) return "Raise just your right index finger to play the chord.";
  if (gain < MIN_PLAY_LEVEL) return "Lift your right wrist to turn up the volume.";
  return "";
}
function updatePlayHint(hint, now) {
  // Accept the first hint and clear on success immediately. Wait for a hand change to settle.
  if (pendingHint === null || !hint) setPrompt(hint);
  if (pendingHint !== hint) {
    pendingHint = hint;
    hintSince = now;
  } else if (now - hintSince >= HINT_DELAY) {
    setPrompt(hint);
  }
}
function updateInstrument(now) {
  const raw = readPose(left, right);
  const guide=timing?.();
  // In the rhythm score there is only one eligible shape. An exact match
  // can sound on this frame. Arbitrary poses still get a short noise filter.
  const fresh=now-lastVideoFrameAt<=110;
  const exact=fresh && guide?.step && stabilizer.same(raw,guide.step.pose)
    && isShape?.(guide.step,left,right);
  const pose=stabilizer.update(raw,now,exact?0:responseMs);
  const volume = right ? Math.min(1,Math.max(0,wristVolume(right)+wristOffset)) : 0;
  const tilt = right ? wristTilt(right, "Right")*filterAmount : 0;
  const trigger = horns(right);
  const timed=guide && guide.phase!=="ready";
  const sequence = timed ? null : progression.update(trigger, now, volume);
  const selected = sequence || pose;
  const playing = sequence || (right && !trigger && pose?.voicing > 0 ? pose : null);
  const gain = sequence ? progression.volume : volume;
  const keyName = ui.keySelect.selectedOptions[0].dataset.note;
  const root = selected ? MAJOR_SCALE[keyName][selected.degree - 1] : "";
  const roman = selected ? numeral(selected) : null;
  const onCue=!timed || guide.phase==="playing" && exact && volume>=MIN_PLAY_LEVEL;
  const sounding = Boolean(playing && onCue && synth.ctx?.state === "running" && !fadingOut);
  // A lost frame must not cut and re-attack a chord. Never feed this
  // audio tail back as a hand match, nor carry it across a bar boundary.
  if(sounding&&now===lastVideoFrameAt&&gain>=MIN_PLAY_LEVEL&&stabilizer.same(raw,playing))lastGoodAt=now;
  const earned=guide?.phase==="playing"&&guide.held>=.7&&guide.source==="hand";
  const bridge=now-lastGoodAt<=110 && (!timed||guide.phase==="playing");
  const ringing=synth.currentKey && !sounding && (earned||bridge) &&
    synth.ctx?.state==="running" && !fadingOut;
  const audible = sounding && gain > 0;
  if(!ringing)write(ui.noteDisplay, root || "—");
  const rightFingers = right ? raisedCount(right) : 0;
  updateHandStatuses(raw, pose, trigger, keyName, rightFingers);
  write(ui.trackingStatus, left && right ? "2 hands" : left ? "Left hand" : right ? "Right hand" : "Looking");
  let chord = "—";
  let voicing = "—";
  if (playing) {
    const mode = playing.major ? "major" : "minor";
    const suffix = playing.voicing === 4 ? (playing.major ? "7" : "dim7")
      : playing.voicing === 3 ? (playing.major ? "maj7" : "m7") : playing.major ? "" : "m";
    if (audible) chord = root + suffix + " (" + roman + ")";
    voicing = VOICINGS[mode][playing.voicing] + (playing.lowOctave ? " · octave down" : "");
  }
  if(!ringing){
    write(ui.chordDisplay, chord);
    write(ui.qualityDisplay, voicing);
  }
  const percent = Math.round(100 * tilt);
  write(ui.distortionDisplay, "Filter: " + (percent > 0 ? "+" : "") + percent + "%");
  setHandLevel(volume);
  if (sounding && !ringing) {
    if (right) synth.updateFilterSweep(tilt);
    const before=synth.currentKey, target=!sequence&&goal?.();
    const match=target?.colour && stabilizer.same(target.pose,playing);
    synth.playNotes(chordNotes(playing, Number(ui.keySelect.value)),match ? .36 : 1,true);
    if(before!==synth.currentKey){
      if(timed)withBand(target,guide.beats*60/guide.bpm,false,guide.within*60/guide.bpm);
      else withBand(match?target:null,match?target.durationMs/(lessonRate*1000):0,true);
    }
    synth.setVolume(gain,true);
  } else if (synth.currentKey && !ringing) {
    band?.stop();accompaniment=null;
    synth.stop();
  }
  if(!ringing)showPitches(audible ? root : "");
  trackPhrase(sequence, audible, keyName);
  updatePlayHint(nextPlayHint(pose, sequence, trigger, gain), now);
  const manualChord = sounding && !sequence && left && right ? synth.currentKey : "";
  const manualIsAudible = Boolean(manualChord && gain >= MIN_PLAY_LEVEL);
  // The practice controller checks fresh detector frames against the actual
  // oscillator output. A preview, latched progression or stale frame never counts.
  if (now === lastVideoFrameAt) {
    const matchesPose = manualIsAudible && stabilizer.same(raw, playing);
    const played = matchesPose ? {
      ...playing, rightIndexUp: right[8].y < right[6].y,
      frequencies: synth.voices.map(voice => voice.oscillators[0].osc.frequency.value),
      transpose: synth.getPreset().transpose
    } : null;
    observeManualFrame?.(played, now, left, right);
    document.dispatchEvent(new CustomEvent("gesturelab:hands", { detail: { left, right, played, now } }));
  }
  const lessonFeedback = firstChordFeedback(raw, playing, manualIsAudible, trigger, rightFingers);
  // A small dead band prevents wrist jitter from repeatedly announcing the same chord.
  if (!manualChord || gain < MIN_PLAY_LEVEL / 2) {
    lastManualChord = "";
  } else if (manualChord !== lastManualChord && gain >= MIN_PLAY_LEVEL) {
    lastManualChord = manualChord;
    document.dispatchEvent(new CustomEvent("gesturelab:manual-chord", {
      detail: {
        chord, degree: playing.degree, voicing: playing.voicing, major: playing.major, lowOctave: playing.lowOctave,
        ...lessonFeedback
      }
    }));
  }
  if (now >= nextSampleAt) {
    nextSampleAt = now + 125;
    document.dispatchEvent(new CustomEvent("gesturelab:performance", {
      detail: {
        left: Boolean(left), right: Boolean(right), volume, tilt,
        playing: manualIsAudible, progression: Boolean(sequence && audible),
        degree: playing?.degree, voicing: playing?.voicing, major: playing?.major, lowOctave: playing?.lowOctave,
        chord, ...lessonFeedback
      }
    }));
  }
  // A single missed wrist should not make the light and the hand vanish.
  // The cached image is for display only and never reaches the score.
  if(left&&right&&now===lastVideoFrameAt)visualSample={left,right,gain,tilt,roman,voicing:selected?.voicing,now};
  const last=visualSample&&now-visualSample.now<=110?visualSample:null;
  renderView(ui.displaySelect.value,left||last?.left||null,right||last?.right||null,
    right?gain:last?.gain??0,right?tilt:last?.tilt??0,roman??last?.roman??null,selected?.voicing??last?.voicing??0,now);
}
function frame(now) {
  if (!detector || document.hidden) return;
  try {
    const video = ui.webcam;
    const canSample=unread||!waitingVideo||now-lastVideoFrameAt>100;
    if (video.readyState >= 2 && canSample && video.currentTime !== lastVideoTime) {
      unread=false;
      readHands(detector.detectForVideo(video, now));
      lastVideoTime = video.currentTime;
      lastVideoFrameAt = now;
    } else if (now - lastVideoFrameAt > 140 && (left || right)) {
      left = right = null;
      document.dispatchEvent(new CustomEvent("gesturelab:hands", { detail: { left, right, played:null, now } }));
    }
    updateInstrument(now);
    animation = requestAnimationFrame(frame);
  } catch (error) {
    console.error("Tracking stopped:", error);
    cameraError("Tracking stopped. Retry the camera to start a new session.", "Off", "Error");
  }
}
function visibilityChanged() {
  stopPreview();
  if (animation) cancelAnimationFrame(animation);
  animation = 0;
  resetMusic();
  unwatchFrames();
  if (!document.hidden && detector){unread=true;watchFrames();animation=requestAnimationFrame(frame);}
}
function resize() {
  resizeView();
  if (!animation) drawIdle();
}
const observer = new ResizeObserver(resize);
export function attachInstrument(onFrame,currentGoal,rate=1,getTiming=null,checkShape=null) {
  isShape=checkShape;
  timing=getTiming;
  goal=currentGoal;lessonRate=rate;
  observeManualFrame = onFrame;
  document.addEventListener("visibilitychange", visibilityChanged);
  window.addEventListener("pagehide", stopCamera);
  observer.observe(ui.overlay);
  resize();
  updateProgressionLabels();
  synth.setTone(ui.toneSelect.value);
  audioState();
}
export function releaseInstrument() {
  wristOffset=0;
  band?.stop();band=null;goal=null;accompaniment=null;timing=null;
  observeManualFrame = null;isShape=null;
  document.removeEventListener("visibilitychange", visibilityChanged);
  window.removeEventListener("pagehide", stopCamera);
  observer.disconnect();
  startingSession = null;
  audioRequest++;
  changingAudio = fadingOut = false;
  audioMessage = "";
  ui.audioToggle.removeAttribute("aria-disabled");
  ui.previewChord.removeAttribute("aria-disabled");
  stopCamera();
  if (synth.ctx) {
    synth.ctx.onstatechange = null;
    void synth.ctx.close().catch(() => {});
  }
  synth = new SynthEngine();
  audioState();
}
if (!ui.stage.hasAttribute("data-mounted-stage")) attachInstrument(null);
updateProgressionLabels();
cameraState("off", "Off", "Enable camera");
write(ui.trackingStatus, "Off");
resetMusic();
audioState();
