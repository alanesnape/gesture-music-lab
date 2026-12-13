// This guide observes real instrument actions. Opening or skipping it never activates devices.
const lesson = document.getElementById("lesson");
const stage = document.getElementById("stage");
const start = document.getElementById("tourStart");
const close = document.getElementById("lessonClose");
const skip = document.getElementById("lessonSkip");
const title = document.getElementById("lessonTitle");
const status = document.getElementById("lessonStatus");
const progress = document.getElementById("lessonProgress");
const key = document.getElementById("keySelect");
const timbre = document.getElementById("toneSelect");
let step = 0;
let opener = start;
let playedChord = "";
let otherChord = "";

function describeStep() {
  const { camera, audio } = stage.dataset;
  const tonic = key.selectedOptions[0].dataset.note;
  if (step === 0) {
    return ["Hear your first chord", `Choose Preview chord below to hear ${tonic} in ${timbre.selectedOptions[0].text}. You can listen with the camera off.`];
  }
  if (step === 1) {
    if (camera === "error") return ["Connect your camera", "You can keep using Preview chord. To play with your hands, check the camera message below and choose Retry camera."];
    if (camera === "requesting") return ["Allow camera access", "Use your browser’s permission prompt. You can cancel the request below."];
    if (camera === "live") return ["Switch on sound", "Use the audio button below to hear your hand gestures."];
    return ["Connect your camera", "Choose Enable camera and allow access. Hold both hands in view with your palms facing the lens."];
  }
  if (step === 2) {
    if (camera !== "live" || audio !== "running") return ["Play with both hands", `Raise just your left index to select ${tonic}, then your right index to play. For live feedback, enable camera and audio below.`];
    if (otherChord) return ["Try the first scale degree", `You played ${otherChord}. Hold up only your index fingers, palms upright, to play from ${tonic}.`];
    return ["Play with both hands", `Hold up only your left index to select ${tonic}. Raise your right index to play it. Keep your thumbs folded and your wrists near the middle of the frame.`];
  }
  return [`You played ${playedChord}!`, "Keep the same shape and lift your right wrist to play louder. Close the guide whenever you’re ready."];
}

function refresh() {
  if (lesson.hidden) return;
  const camera = stage.dataset.camera;
  if (step === 0 && (camera === "requesting" || camera === "live")) step = 1;
  if (step === 1 && camera === "live" && stage.dataset.audio === "running") step = 2;
  const [heading, message] = describeStep();
  progress.textContent = step === 3 ? "First chord complete" : `Step ${step + 1} of 3`;
  if (title.textContent !== heading) title.textContent = heading;
  if (status.textContent !== message) status.textContent = message;
  lesson.dataset.step = String(step);
  if (document.activeElement === skip && step >= 2) title.focus({ preventScroll: true });
  skip.hidden = step >= 2;
}

function openLesson(nextStep, from) {
  opener = from;
  otherChord = "";
  playedChord = "";
  step = nextStep;
  lesson.hidden = false;
  start.setAttribute("aria-expanded", "true");
  refresh();
  title.focus({ preventScroll: true });
  lesson.scrollIntoView({ block: from === start ? "nearest" : "center" });
}

function closeLesson() {
  lesson.hidden = true;
  start.setAttribute("aria-expanded", "false");
  const station = stage.closest(".station");
  const focusTarget = opener.getClientRects().length && (!station.classList.contains("is-performing") || station.contains(opener)) ? opener : start;
  focusTarget.focus();
}

start.addEventListener("click", () => lesson.hidden ? openLesson(0, start) : closeLesson());
close.addEventListener("click", closeLesson);
skip.addEventListener("click", () => {
  step++;
  refresh();
  title.focus({ preventScroll: true });
});

for (const link of document.querySelectorAll("[data-lesson-entry]")) {
  link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    openLesson(Number(link.dataset.lessonEntry) || 0, link);
  });
}

document.addEventListener("gesturelab:session", refresh);
document.addEventListener("gesturelab:preview", () => {
  if (lesson.hidden || step !== 0) return;
  step = 1;
  refresh();
});
document.addEventListener("gesturelab:manual-chord", ({ detail }) => {
  if (lesson.hidden || step !== 2) return;
  const name = detail.chord.split(" (")[0];
  if (detail.degree === 1 && detail.voicing === 1) {
    playedChord = name;
    step = 3;
  } else {
    otherChord = name;
  }
  refresh();
});
key.addEventListener("change", () => { otherChord = ""; refresh(); });
timbre.addEventListener("change", refresh);
function openLinkedLesson() {
  if (location.hash === "#lesson") openLesson(0, start);
}
window.addEventListener("hashchange", openLinkedLesson);
openLinkedLesson();
