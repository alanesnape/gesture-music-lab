// The guide observes the instrument. Changing modes leaves the camera, audio and settings alone.
import { MAJOR_SCALE } from "./music.js?v=studio-1";

const byId = id => document.getElementById(id);
const lesson = byId("lesson");
const station = byId("instrument");
const stage = byId("stage");
const guided = byId("tourStart");
const free = byId("freePlay");
const title = byId("lessonTitle");
const status = byId("lessonStatus");
const progress = byId("lessonProgress");
const art = byId("lessonIllustration");
const skip = byId("lessonSkip");
const key = byId("keySelect");
const timbre = byId("toneSelect");
const steps = ["Hear a chord", "Enable camera and audio", "Play your first chord", "Explore expression", "Play a progression"];
const completed = new Set();
let step = 0;
let observedPose = null;
let firstChord = "";
let expressionStart = null;
let expressionSamples = 0;
let sequenceRunning = false;

function tonic() {
  return key.selectedOptions[0].dataset.note;
}

function progressionNames() {
  const notes = MAJOR_SCALE[tonic()];
  return [notes[0], notes[4], notes[5] + "m", notes[3]].join(" → ");
}

function updateReference() {
  const notes = MAJOR_SCALE[tonic()];
  document.querySelectorAll("#gestureReference [data-degree]").forEach(label => {
    label.textContent = notes[Number(label.dataset.degree) - 1];
  });
  document.querySelectorAll("[data-sequence-names]").forEach(label => {
    label.textContent = progressionNames();
  });
}

function setText(element, message) {
  if (element.textContent !== message) element.textContent = message;
}

function resetExpression() {
  expressionStart = null;
  expressionSamples = 0;
}

function resetExercises() {
  observedPose = null;
  sequenceRunning = false;
  resetExpression();
}

function ready() {
  return stage.dataset.camera === "live" && stage.dataset.audio === "running"
    && stage.dataset.trackingReady === "true";
}

function connectionMessage() {
  const { camera, audio, trackingReady } = stage.dataset;
  if (camera === "requesting") return "Allow camera access in your browser. Keep both hands in view as tracking starts.";
  if (camera === "error") return "Check the camera status and retry when ready. You can switch to Free play and use Preview chord with the camera off.";
  if (camera === "live" && trackingReady !== "true") return "Your camera is on. The hand tracker is loading.";
  if (camera === "live" && audio !== "running") return `Your camera is ready. Choose ${byId("audioToggle").textContent.trim()} to hear your hands.`;
  const action = byId("sessionToggle").textContent.trim();
  return `Choose “${action}” in the instrument controls, then allow camera access. The hand tracker loads once your camera starts.`;
}

function describeStep() {
  if (step === steps.length) {
    return completed.size === steps.length
      ? "You previewed a chord, played the tonic, shaped the sound and finished all four chords. Continue in Free play."
      : `You completed ${completed.size} of ${steps.length} steps. Continue in Free play or restart to try the others.`;
  }
  if (step === 0) {
    if (["requesting", "live"].includes(stage.dataset.camera)) return "Your camera session is active. Skip this step to keep playing, or stop the camera to use Preview chord.";
    return `Choose Preview chord to hear ${tonic()} major with ${timbre.selectedOptions[0].text}. The camera can stay off.`;
  }
  if (step === 1) return connectionMessage();
  if (!ready()) return connectionMessage();
  if (step === 2) {
    if (observedPose) {
      const { major, lowOctave, degree, voicing } = observedPose;
      if (degree === 1 && voicing === 1 && major === false) return `Center your left wrist under the middle and ring knuckles to switch to ${tonic()} major.`;
      if (degree === 1 && voicing === 1 && lowOctave) return "Tuck your right thumb in to bring the chord back to its normal octave.";
      return `You played ${observedPose.chord.split(" (")[0]}. Raise only each index finger to play ${tonic()} major, with both thumbs folded.`;
    }
    return `Raise only your left index for ${tonic()} and your right index for root position. Fold both thumbs, keep your wrists upright and hold briefly.`;
  }
  if (step === 3) {
    const lead = firstChord ? `You played ${firstChord}! ` : "";
    return lead + "Hold a chord and lift or lower your right wrist to change its volume. You can also tilt that wrist sideways to sweep the filter.";
  }
  return sequenceRunning
    ? `The progression is playing. Follow ${progressionNames()} through the last chord.`
    : `Relax your right hand, then raise its index and little finger. Curl middle and ring, and hold briefly to play ${progressionNames()}. Your left hand can rest.`;
}

function render() {
  if (lesson.hidden) return;
  const finished = step === steps.length;
  setText(progress, finished ? "Guide finished" : `Step ${step + 1} of ${steps.length}`);
  const heading = finished ? (completed.size === steps.length ? "Guided mode complete" : "Ready for free play") : steps[step];
  setText(title, heading);
  setText(status, describeStep());
  setText(skip, finished ? "Continue to free play" : "Skip this step");
  lesson.dataset.step = String(step);
  art.hidden = step !== 2 && step !== 4;
  if (!art.hidden) {
    const source = "./assets/guide/" + (step === 2 ? "1.svg" : "sequence.svg");
    if (art.getAttribute("src") !== source) art.setAttribute("src", source);
  }
}

function advance(didComplete) {
  if (step >= steps.length) return;
  if (didComplete) completed.add(step);
  step++;
  resetExercises();
  // A running session can already satisfy the setup exercise when a user joins mid-session.
  if (step === 1 && ready()) {
    completed.add(step);
    step++;
  }
  render();
}

function setMode(isGuided) {
  station.dataset.mode = isGuided ? "guided" : "free";
  guided.setAttribute("aria-pressed", String(isGuided));
  guided.setAttribute("aria-expanded", String(isGuided));
  free.setAttribute("aria-pressed", String(!isGuided));
  lesson.hidden = !isGuided;
  resetExercises();
}

function openGuide(atStep) {
  if (atStep !== undefined) {
    step = Math.max(0, Math.min(steps.length - 1, atStep));
    completed.clear();
    firstChord = "";
  }
  setMode(true);
  if (step === 1 && ready()) advance(true);
  else render();
  title.focus({ preventScroll: true });
  // Center the instructions so the session and preview buttons just below stay in reach.
  lesson.scrollIntoView({ block: "center" });
}

function freePlay() {
  setMode(false);
  free.focus({ preventScroll: true });
}

guided.addEventListener("click", () => openGuide(step === steps.length ? 0 : undefined));
free.addEventListener("click", freePlay);
byId("lessonClose").addEventListener("click", freePlay);
byId("lessonRestart").addEventListener("click", () => openGuide(0));
skip.addEventListener("click", () => {
  if (step === steps.length) return freePlay();
  advance(false);
  title.focus({ preventScroll: true });
});

document.querySelectorAll("#heroPlay, [data-lesson-entry]").forEach(link => {
  link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    const entry = Number(link.dataset.lessonEntry) || 0;
    openGuide(entry);
  });
});

document.addEventListener("gesturelab:session", () => {
  if (lesson.hidden) return;
  if (!ready()) resetExercises();
  if (step === 0 && stage.dataset.camera === "requesting") advance(false);
  else if (step === 1 && ready()) advance(true);
  else render();
});

document.addEventListener("gesturelab:preview", () => {
  if (!lesson.hidden && step === 0) advance(true);
});

function checkFirstChord(detail) {
  if (detail.degree === 1 && detail.voicing === 1 && detail.major && !detail.lowOctave) {
    firstChord = tonic() + " major";
    advance(true);
  } else {
    if (observedPose?.chord === detail.chord && observedPose?.lowOctave === detail.lowOctave
      && observedPose?.voicing === detail.voicing) return;
    observedPose = detail;
    render();
  }
}

document.addEventListener("gesturelab:manual-chord", ({ detail }) => {
  if (!lesson.hidden && step === 2 && ready()) checkFirstChord(detail);
});

document.addEventListener("gesturelab:performance", ({ detail }) => {
  if (lesson.hidden || !ready()) return;
  if (step === 2 && detail.playing) {
    checkFirstChord(detail);
    return;
  }
  if (step === 4) {
    if (sequenceRunning !== detail.progression) {
      sequenceRunning = detail.progression;
      render();
    }
    return;
  }
  if (step !== 3) return;
  if (!detail.playing || !detail.left || !detail.right) {
    resetExpression();
    return;
  }
  expressionStart ??= { volume: detail.volume, tilt: detail.tilt };
  const moved = Math.abs(detail.volume - expressionStart.volume) >= .15
    || Math.abs(detail.tilt - expressionStart.tilt) >= .25;
  expressionSamples = moved ? expressionSamples + 1 : 0;
  if (expressionSamples >= 2) advance(true);
});

document.addEventListener("gesturelab:progression-complete", () => {
  if (!lesson.hidden && step === 4 && ready()) advance(true);
});

key.addEventListener("change", () => {
  observedPose = null;
  updateReference();
  render();
});
timbre.addEventListener("change", render);
document.addEventListener("visibilitychange", resetExercises);
function checkLinkedLesson() {
  if (location.hash === "#lesson") openGuide(0);
}
window.addEventListener("hashchange", checkLinkedLesson);
setMode(false);
updateReference();
checkLinkedLesson();
