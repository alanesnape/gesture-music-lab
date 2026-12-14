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
  preview.focus({ preventScroll: true });
  preview.scrollIntoView({ block: "nearest" });
  preview.click();
});

// Set data-video-src on the demo section when the approved performance is available.
const demo = document.getElementById("demo");
const recording = demo.dataset.videoSrc.trim();
if (recording) {
  const player = document.getElementById("demoVideo");
  player.src = recording;
  document.getElementById("watchDemo").hidden = false;
  demo.hidden = false;
}
