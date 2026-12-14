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
const hands = byId("lessonHands");
const success = byId("lessonSuccess");
const leftState = byId("lessonLeftState");
const rightState = byId("lessonRightState");
const controlJump = document.createElement("a");
controlJump.className = "lesson-control-jump";
skip.before(controlJump);
controlJump.addEventListener("click", event => {
  event.preventDefault();
  byId(controlJump.hash.slice(1))?.focus();
});
const key = byId("keySelect");
const timbre = byId("toneSelect");
const steps = ["Hear a chord", "Enable camera and audio", "Play your first chord", "Explore expression", "Play a progression"];
const completed = new Set();
let step = 0;
let lastHands = null;
let pendingHint = "";
let settledHint = "";
let hintSamples = 0;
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
  lastHands = null;
  pendingHint = settledHint = "";
  hintSamples = 0;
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
  if (step === 2 && stage.dataset.camera === "off") {
    return "Raise just your index fingers and tuck both thumbs. Start the camera and audio to check each hand.";
  }
  if (!ready()) return connectionMessage();
  if (step === 2) return settledHint || "Raise only your index fingers, with both thumbs folded and palms upright.";
  if (step === 3) return "Hold a chord and lift or lower your right wrist to change its volume. You can also tilt that wrist sideways to sweep the filter.";
  return sequenceRunning
    ? `The progression is playing. Follow ${progressionNames()} through the last chord.`
    : `Relax your right hand, then raise its index and little finger. Curl middle and ring, and hold briefly to play ${progressionNames()}. Your left hand can rest.`;
}

function handStatus(label, seen, correct) {
  const tracking = stage.dataset.camera === "live" && stage.dataset.trackingReady === "true";
  const state = !tracking ? "off" : !lastHands ? "waiting" : !seen ? "missing" : correct ? "matched" : "detected";
  const text = {
    off: stage.dataset.camera === "off" ? "Camera off" : "Tracking unavailable",
    waiting: "Looking for hand",
    missing: "Not detected",
    matched: "Index pose matched",
    detected: "Hand detected"
  };
  const figure = label.closest("figure");
  if (figure.dataset.state !== state) figure.dataset.state = state;
  setText(label, text[state]);
}

function firstChordHint(sample) {
  if (sample.progression || sample.trigger) return "Relax the progression sign and raise only your right index finger.";
  if (!sample.left && !sample.right) return "Bring both hands into view with your palms upright.";
  if (!sample.left) return `Bring your left hand into view to select ${tonic()}.`;
  if (!sample.right) return "Bring your right hand into view to play the chord.";
  if (sample.leftIndexUp && sample.leftDegree === 1 && sample.leftMajor === false) {
    return `Center your left wrist under the middle and ring knuckles to switch to ${tonic()} major.`;
  }
  if (!sample.leftCorrect) {
    if (sample.leftDegree && sample.leftDegree !== 1) {
      const root = MAJOR_SCALE[tonic()][sample.leftDegree - 1];
      return `Your left hand selects ${root}. Raise only your left index and tuck your thumb to select ${tonic()}.`;
    }
    return "Raise only your left index finger. Curl the other fingers and tuck your thumb.";
  }
  if (sample.rightThumbOut) return "Tuck your right thumb in to bring the chord back to its normal octave.";
  if (!sample.rightCorrect) return "Raise only your right index finger and fold the other fingers to play in root position.";
  if (sample.volume < .06) return "Lift your right wrist slightly to make the chord audible.";
  return "Hold both index fingers steady for a moment.";
}

function updateHandHints(sample) {
  lastHands = sample;
  handStatus(leftState, sample.left, sample.leftCorrect);
  handStatus(rightState, sample.right, sample.rightCorrect);
  const hint = firstChordHint(sample);
  if (hint !== pendingHint) {
    pendingHint = hint;
    hintSamples = 1;
  } else {
    hintSamples++;
  }
  // The sampled hand positions can flicker. Speak a hint only after three consistent samples.
  if (hintSamples === 3 && settledHint !== hint) {
    settledHint = hint;
    setText(status, describeStep());
  }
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
  const launcher = step === 0 ? byId("previewChord")
    : stage.dataset.camera === "live" && stage.dataset.audio !== "running" ? byId("audioToggle") : byId("sessionToggle");
  controlJump.hidden = finished || (step > 1 && ready()) || launcher.disabled;
  if (!controlJump.hidden) {
    controlJump.href = "#" + launcher.id;
    setText(controlJump, "Go to " + launcher.textContent.trim());
  }
  hands.hidden = step !== 2;
  if (!hands.hidden) {
    setText(byId("lessonTonic"), tonic());
    handStatus(leftState, lastHands?.left, lastHands?.leftCorrect);
    handStatus(rightState, lastHands?.right, lastHands?.rightCorrect);
  }
  art.hidden = step !== 4;
  if (!art.hidden) art.setAttribute("src", "./assets/guide/sequence.svg");
  success.hidden = step !== 3 || !firstChord;
  if (!success.hidden) setText(success.querySelector("strong"), `First chord played · ${firstChord}`);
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

function showLessonInView() {
  const panel = lesson.getBoundingClientRect();
  const screen = stage.getBoundingClientRect();
  const sideBySide = panel.left >= screen.right - 1 || panel.right <= screen.left + 1;
  const targets = sideBySide ? [screen, panel] : [panel, byId("sessionToggle").getBoundingClientRect(), byId("previewChord").getBoundingClientRect()];
  const top = Math.min(...targets.map(rect => rect.top));
  const bottom = Math.max(...targets.map(rect => rect.bottom));
  const margin = 10;
  const height = document.documentElement.clientHeight;
  // Keep the stage and lesson together on wide screens, and the two launch controls
  // beside the instructions in the visible area on phones. Scroll only on overflow.
  const fits = bottom - top <= height - margin * 2;
  const first = fits ? top : panel.top;
  const last = fits ? bottom : panel.bottom;
  const delta = first < margin ? first - margin : Math.max(0, last - height + margin);
  if (Math.abs(delta) > 1) {
    const viewport = station.classList.contains("is-performing") ? station : window;
    viewport.scrollBy({ top: delta, behavior: "instant" });
  }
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
  showLessonInView();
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

document.querySelectorAll('#heroPlay, [data-lesson-entry], a[href="#guide"], a[href="#lesson"]').forEach(link => {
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

function confirmFirstChord() {
  firstChord = tonic() + " major";
  advance(true);
}

document.addEventListener("gesturelab:manual-chord", ({ detail }) => {
  if (!lesson.hidden && step === 2 && ready() && detail.firstChordCorrect) confirmFirstChord();
});

document.addEventListener("gesturelab:performance", ({ detail }) => {
  if (lesson.hidden) return;
  if (step === 2) {
    if (ready() && detail.firstChordCorrect) confirmFirstChord();
    else updateHandHints(detail);
    return;
  }
  if (!ready()) return;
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
  lastHands = null;
  pendingHint = settledHint = "";
  hintSamples = 0;
  updateReference();
  render();
});
timbre.addEventListener("change", render);
document.addEventListener("visibilitychange", resetExercises);
function checkLinkedLesson() {
  if (location.hash === "#lesson" || location.hash === "#guide") openGuide(0);
}
window.addEventListener("hashchange", checkLinkedLesson);
setMode(false);
updateReference();
checkLinkedLesson();
