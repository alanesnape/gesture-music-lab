// Gesture Music Lab, adapted from Gesture Synth by Eric Wei. See ../LICENSE.
import { MAJOR_SCALE, PoseStabilizer, Progression, SynthEngine, chordNotes, horns, numeral, readPose, wristTilt, wristVolume } from "./music.js";
import { renderView, resizeView } from "./visuals.js";

const ui = Object.fromEntries([
  "stage", "webcam", "overlay", "cameraToggle", "audioToggle", "cameraStatus", "audioStatus",
  "trackingStatus", "startupStatus", "keySelect", "toneSelect", "displaySelect", "gestureGuide",
  "noteDisplay", "chordDisplay", "qualityDisplay", "distortionDisplay", "stagePrompt",
  "volumeMeter", "previewChord"
].map(id => [id, document.getElementById(id)]));
const bars = [...document.querySelectorAll(".vol-bar")];
const synth = new SynthEngine();
const VISION = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35";
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
let stabilizer = new PoseStabilizer();
let progression = new Progression();
let generation = 0;
let detector = null;
let animation = 0;
let left = null;
let right = null;
let lastVideoTime = -1;
let lastVideoFrameAt = 0;
let cameraMessage = "";
let audioMessage = "";
let changingAudio = false;
let previewRequested = false;
let previewTimer = 0;
let lastSession = "";
let lastManualChord = "";
let pendingHint = null;
let hintSince = 0;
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
    const session = camera + "/" + audio;
    if (session === lastSession) return;
    lastSession = session;
    document.dispatchEvent(new CustomEvent("gesturelab:session", { detail: { camera, audio } }));
  });
}
function cameraState(state, status, action) {
  ui.stage.dataset.camera = state;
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
  publishSession();
}
async function changeAudio(enable) {
  if (changingAudio) return false;
  changingAudio = true;
  ui.audioToggle.setAttribute("aria-disabled", "true");
  ui.previewChord.setAttribute("aria-disabled", "true");
  audioMessage = "";
  try {
    synth.ensureContext();
    synth.ctx.onstatechange = audioState;
    if (enable) {
      await synth.ctx.resume();
    } else {
      stopPreview();
      synth.stop();
      await synth.ctx.suspend();
    }
    audioState();
    return true;
  } catch (error) {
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
    changingAudio = false;
    ui.audioToggle.removeAttribute("aria-disabled");
    ui.previewChord.removeAttribute("aria-disabled");
    publishStatus();
  }
}
ui.audioToggle.addEventListener("click", () => {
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
ui.previewChord.addEventListener("click", async () => {
  if (changingAudio || ui.previewChord.disabled) return;
  if (previewTimer) {
    stopPreview();
    return;
  }
  previewRequested = true;
  if (!await changeAudio(true) || synth.ctx.state !== "running" || !previewRequested || document.hidden) return;
  const tonic = ui.keySelect.selectedOptions[0].dataset.note;
  const pose = { degree: 1, major: true, voicing: 1 };
  synth.updateFilterSweep(0);
  synth.playNotes(chordNotes(pose, Number(ui.keySelect.value)));
  synth.setVolume(0.22);
  write(ui.noteDisplay, tonic);
  write(ui.chordDisplay, tonic + " (I)");
  write(ui.qualityDisplay, "Root position");
  ui.previewChord.dataset.playing = "true";
  writeButton(ui.previewChord, "Stop preview");
  previewTimer = setTimeout(stopPreview, 1500);
  document.dispatchEvent(new CustomEvent("gesturelab:preview", {
    detail: { chord: ui.chordDisplay.textContent, degree: pose.degree, voicing: pose.voicing }
  }));
});

const DEGREE_SHAPES = ["1 finger", "2 fingers", "3 fingers", "4 fingers", "5 fingers", "Index + pinky", "Index + pinky + thumb"];
function updateGuide() {
  if (!ui.gestureGuide) return;
  const notes = MAJOR_SCALE[ui.keySelect.selectedOptions[0].dataset.note];
  ui.gestureGuide.replaceChildren(...notes.map((note, index) => {
    const row = document.createElement("div");
    row.className = "gesture-guide-row";
    const pitch = document.createElement("span");
    pitch.className = "gesture-guide-note";
    pitch.textContent = note;
    const gesture = document.createElement("span");
    gesture.className = "gesture-guide-gesture";
    gesture.textContent = DEGREE_SHAPES[index];
    row.append(pitch, gesture);
    return row;
  }));
}
ui.keySelect.addEventListener("change", () => {
  stopPreview();
  updateGuide();
});
ui.toneSelect.addEventListener("change", () => {
  stopPreview();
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

async function loadDetector() {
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
function setHandLevel(volume) {
  const percent = String(Math.round(volume * 100));
  if (ui.volumeMeter.getAttribute("aria-valuenow") !== percent) {
    ui.volumeMeter.setAttribute("aria-valuenow", percent);
  }
  const lit = Math.round(volume * bars.length);
  bars.forEach(bar => bar.classList.toggle("lit", Number(bar.dataset.index) >= bars.length - lit));
}
function resetMusic() {
  lastManualChord = "";
  pendingHint = null;
  stabilizer = new PoseStabilizer();
  progression = new Progression();
  left = right = null;
  synth.stop();
  write(ui.noteDisplay, "—");
  write(ui.chordDisplay, "—");
  write(ui.qualityDisplay, "—");
  write(ui.distortionDisplay, "Filter: 0%");
  setHandLevel(0);
}
function stopCamera() {
  stopPreview();
  generation++;
  if (animation) cancelAnimationFrame(animation);
  animation = 0;
  ui.webcam.srcObject?.getTracks().forEach(track => track.stop());
  ui.webcam.srcObject = null;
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
    write(ui.trackingStatus, "Looking");
    animation = requestAnimationFrame(frame);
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
  if (["live", "requesting"].includes(ui.stage.dataset.camera)) stopCamera();
  else startCamera();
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
  const pose = stabilizer.update(readPose(left, right), now);
  const volume = wristVolume(right);
  const tilt = right ? wristTilt(right, "Right") : 0;
  const trigger = horns(right);
  const sequence = progression.update(trigger, now, volume);
  const selected = sequence || pose;
  const playing = sequence || (right && !trigger && pose?.voicing > 0 ? pose : null);
  const gain = sequence ? progression.volume : volume;
  const keyName = ui.keySelect.selectedOptions[0].dataset.note;
  const root = selected ? MAJOR_SCALE[keyName][selected.degree - 1] : "";
  const roman = selected ? numeral(selected) : null;
  const sounding = playing && synth.ctx?.state === "running";
  write(ui.noteDisplay, root || "—");
  write(ui.trackingStatus, left && right ? "2 hands" : left ? "Left hand" : right ? "Right hand" : "Looking");
  let chord = "—";
  let voicing = "—";
  if (playing) {
    const mode = playing.major ? "major" : "minor";
    const suffix = playing.voicing === 4 ? (playing.major ? "7" : "dim7")
      : playing.voicing === 3 ? (playing.major ? "maj7" : "m7") : playing.major ? "" : "m";
    if (sounding) chord = root + suffix + " (" + roman + ")";
    voicing = sequence ? "Sequence " + (sequence.step + 1) + "/4"
      : VOICINGS[mode][playing.voicing] + (playing.lowOctave ? " · octave down" : "");
  }
  write(ui.chordDisplay, chord);
  write(ui.qualityDisplay, voicing);
  const percent = Math.round(100 * tilt);
  write(ui.distortionDisplay, "Filter: " + (percent > 0 ? "+" : "") + percent + "%");
  setHandLevel(volume);
  if (sounding) {
    if (right) synth.updateFilterSweep(tilt);
    synth.playNotes(chordNotes(playing, Number(ui.keySelect.value)));
    synth.setVolume(gain);
  } else if (synth.currentKey) {
    synth.stop();
  }
  updatePlayHint(nextPlayHint(pose, sequence, trigger, gain), now);
  const manualChord = sounding && !sequence && left && right ? synth.currentKey : "";
  // A small dead band prevents wrist jitter from repeatedly announcing the same chord.
  if (!manualChord || gain < MIN_PLAY_LEVEL / 2) {
    lastManualChord = "";
  } else if (manualChord !== lastManualChord && gain >= MIN_PLAY_LEVEL) {
    lastManualChord = manualChord;
    document.dispatchEvent(new CustomEvent("gesturelab:manual-chord", {
      detail: { chord, degree: playing.degree, voicing: playing.voicing }
    }));
  }
  renderView(ui.displaySelect.value, left, right, gain, tilt, roman, selected?.voicing || 0, now);
}
function frame(now) {
  if (!detector || document.hidden) return;
  try {
    const video = ui.webcam;
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      readHands(detector.detectForVideo(video, now));
      lastVideoTime = video.currentTime;
      lastVideoFrameAt = now;
    } else if (now - lastVideoFrameAt > 500) {
      left = right = null;
    }
    updateInstrument(now);
    animation = requestAnimationFrame(frame);
  } catch (error) {
    console.error("Tracking stopped:", error);
    cameraError("Tracking stopped. Retry the camera to start a new session.", "Off", "Error");
  }
}
document.addEventListener("visibilitychange", () => {
  stopPreview();
  if (animation) cancelAnimationFrame(animation);
  animation = 0;
  resetMusic();
  if (!document.hidden && detector) animation = requestAnimationFrame(frame);
});
window.addEventListener("pagehide", stopCamera);
function resize() {
  resizeView();
  if (!animation) drawIdle();
}
new ResizeObserver(resize).observe(ui.overlay);
resize();
updateGuide();
cameraState("off", "Off", "Enable camera");
write(ui.trackingStatus, "Off");
resetMusic();
audioState();
