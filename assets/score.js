// The cover models frequency ratios, independent of the audio graph and camera renderer.
const canvas = document.getElementById("scoreArt");
const context = canvas.getContext("2d");
const stage = document.getElementById("stage");
const timbre = document.getElementById("toneSelect");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const dark = matchMedia("(prefers-color-scheme: dark)");
const ambientRatios = [1, 2 ** (7 / 12), 2, 2 ** (16 / 12)];
const lightInk = ["#185649", "#ad482b", "#627346", "#37382f"];
const darkInk = ["#99d8bd", "#f1936f", "#c0ca84", "#d4cfc0"];
// Preset-dependent spreads are illustrative. Pitch ratios come from the sounding oscillators.
const spreads = { cello: 1.42, guitar: .68, warmSynth: 1, brightSynth: 1.22, retroSynth: .78 };
const sweep = [100, 70, 90, 54];
const offsets = [-.24, .4, -.52, .15];
let ratios = ambientRatios;
let pitches = [];
let visible = false;
let frame = 0;
let timer = 0;
let pointer = 0;
let phase = 0;
let width = 0, height = 0;
let state = "ambient";

function draw() {
  if (!context || !width || !height) return;
  const dpr = Math.min(1.5, devicePixelRatio || 1);
  const w = Math.round(width * dpr), h = Math.round(height * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);
  const horizontal = width / 540;
  context.translate(width / 2, height / 2);
  context.scale(horizontal, Math.min(horizontal, height / 252));
  context.lineJoin = "round";
  context.lineCap = "round";
  const inks = dark.matches ? darkInk : lightInk;
  const spread = spreads[timbre.value] || 1;
  const strands = width < 450 ? 14 : 19;
  const samples = width < 450 ? 68 : 90;
  const movement = state === "ambient" && !reduced.matches ? .27 * Math.sin(phase) + .27 * pointer : .08;
  if (state === "listening") {
    // In a silent live session show the four resting strings without simulated motion.
    context.strokeStyle = dark.matches ? "#708078" : "#888e7f";
    context.lineWidth = .85;
    for (let n = 0; n < 4; n++) {
      context.beginPath();
      context.moveTo(-246, -17 + n * 8);
      context.lineTo(246, 8 + n * 8);
      context.stroke();
    }
    return;
  }
  for (let band = 0; band < ratios.length; band++) {
    const k = band % inks.length;
    const ratio = ratios[band];
    context.strokeStyle = inks[k];
    for (let line = 0; line < strands; line++) {
      const u = line / (strands - 1) - .5;
      const etched = line % 6 === 0;
      context.beginPath();
      context.lineWidth = etched ? 1.3 : .85;
      context.globalAlpha = etched ? .95 : .58 + .24 * Math.abs(2 * u);
      for (let i = 0; i <= samples; i++) {
        const t = i / samples;
        const taper = Math.sin(Math.PI * t);
        const theta = t * Math.PI * 2.38 * ratio + offsets[k] + movement;
        const x = (t - .5) * 493 + Math.cos(theta + u * spread * 1.35) * taper * (27 + 32 * u);
        const y = 29 * (t - .5) - sweep[k] * Math.sin(theta + u * spread * 1.1) * taper ** .69
          + taper * u * 39 + (k - 1.5) * (9 + 7 * taper);
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    }
  }
  context.globalAlpha = 1;
}

function canDraw() {
  return visible && !document.hidden && !document.getElementById("instrument").classList.contains("is-performing");
}
function stop() {
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  frame = timer = 0;
}
function render() {
  frame = 0;
  if (!canDraw()) return;
  draw();
  if (state === "ambient" && !reduced.matches) {
    phase += .022;
    timer = setTimeout(queueDraw, 100);
  }
}
function queueDraw() {
  clearTimeout(timer);
  timer = 0;
  if (!canDraw()) { stop(); return; }
  if (!frame) frame = requestAnimationFrame(render);
}
function updateState() {
  const live = ["requesting", "live"].includes(stage.dataset.camera);
  state = pitches.length ? "sounding" : live ? "listening" : "ambient";
  canvas.dataset.state = state;
  document.getElementById("scoreState").textContent = state === "sounding" ? "Sounding voices" : live ? "Listening for a chord" : "Generative preview";
  document.getElementById("scoreNotes").textContent = pitches.length ? pitches.join(" · ") : live ? "At rest" : "Four-voice study";
  queueDraw();
}
document.addEventListener("gesturelab:pitches", ({ detail }) => {
  pitches = detail.notes;
  const lowest = Math.min(...detail.frequencies);
  ratios = pitches.length ? detail.frequencies.map(frequency => frequency / lowest) : ambientRatios;
  updateState();
  if (pitches.length && !reduced.matches && !document.hidden) {
    document.getElementById("chordDisplay").animate(
      [{ color: "var(--chord-attack)" }, { color: getComputedStyle(document.getElementById("chordDisplay")).color }],
      { duration: 220, easing: "ease-out" }
    );
  }
});
document.addEventListener("gesturelab:session", updateState);
canvas.addEventListener("pointermove", event => {
  if (event.pointerType === "touch" || reduced.matches || state !== "ambient") return;
  const bounds = canvas.getBoundingClientRect();
  pointer = Math.max(-1, Math.min(1, 2 * (event.clientX - bounds.left) / bounds.width - 1));
});
canvas.addEventListener("pointerleave", () => { pointer = 0; });
timbre.addEventListener("change", queueDraw);
reduced.addEventListener("change", queueDraw);
dark.addEventListener("change", queueDraw);
document.addEventListener("visibilitychange", queueDraw);
new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; queueDraw(); }).observe(canvas);
new ResizeObserver(([entry]) => {
  width = entry.contentRect.width;
  height = entry.contentRect.height;
  queueDraw();
}).observe(canvas);
new MutationObserver(queueDraw).observe(document.getElementById("instrument"), { attributes: true, attributeFilter: ["class"] });
updateState();
