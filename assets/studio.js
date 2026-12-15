// Keep native radio keyboard behavior and the synth's existing preset-change entry point.
const toneSelect = document.getElementById("toneSelect");
const tones = Array.from(document.querySelectorAll('input[name="timbre"]'));
function syncTimbres() {
  for (const tone of tones) tone.checked = tone.value === toneSelect.value;
}
for (const tone of tones) {
  tone.addEventListener("change", () => {
    if (!tone.checked) return;
    toneSelect.value = tone.value;
    toneSelect.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
toneSelect.addEventListener("change", syncTimbres);
window.addEventListener("pageshow", syncTimbres);
syncTimbres();

const visualMode = document.getElementById("displaySelect");
const viewOptions = [...document.querySelectorAll('input[name="stageView"]')];
for (const option of viewOptions) {
  option.addEventListener("change", () => {
    if (!option.checked) return;
    visualMode.value = option.value;
    visualMode.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const stageLabel = document.querySelector(".stage-label .when-live");
function syncVisualMode() {
  for (const option of viewOptions) option.checked = option.value === visualMode.value;
  stageLabel.textContent = visualMode.selectedOptions[0].textContent;
}
visualMode.addEventListener("change", () => {
  syncVisualMode();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches && document.getElementById("stage").dataset.camera === "live") {
    stageLabel.animate([{ opacity: .65 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
  }
});
window.addEventListener("pageshow", syncVisualMode);
syncVisualMode();

const audition = document.getElementById("heroPreview");
const preview = document.getElementById("previewChord");
function syncPreviewAvailability() {
  const camera = document.getElementById("stage").dataset.camera;
  const inSession = camera === "requesting" || camera === "live";
  audition.disabled = inSession;
  document.getElementById("heroPreviewHelp").hidden = !inSession;
  document.getElementById("previewHelp").hidden = !inSession;
}
document.addEventListener("gesturelab:session", syncPreviewAvailability);
syncPreviewAvailability();

audition.addEventListener("click", () => {
  if (preview.disabled) return;
  preview.click();
});

// Mirror the transport while the visitor listens beside the generative score.
const auditionLabel = audition.querySelector(".audition-label");
const auditionMark = audition.querySelector(".audition-mark");
function syncAuditionLabel() {
  const playing = preview.dataset.playing === "true";
  auditionLabel.textContent = playing ? "Stop preview" : "Hear a Chord";
  auditionMark.textContent = playing ? "□" : "▷";
}
new MutationObserver(syncAuditionLabel).observe(preview, {
  attributes: true, attributeFilter: ["data-playing"]
});
syncAuditionLabel();

// Set data-video-src on the demo section when the approved performance is available.
const demo = document.getElementById("demo");
const recording = demo.dataset.videoSrc.trim();
if (recording) {
  const player = document.getElementById("demoVideo");
  player.src = recording;
  document.getElementById("watchDemo").hidden = false;
  demo.hidden = false;
}
