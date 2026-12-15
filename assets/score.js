// The cover is a four-voice study at rest. Sounding ratios come from the synth.
const canvas = document.getElementById("scoreArt");
const context = canvas.getContext("2d");
const stage = document.getElementById("stage");
const instrument = document.getElementById("instrument");
const gallery = document.getElementById("galleryIndex");
const timbre = document.getElementById("toneSelect");
const stateLabel = document.getElementById("scoreState");
const noteLabel = document.getElementById("scoreNotes");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const dark = matchMedia("(prefers-color-scheme: dark)");
const hover = matchMedia("(any-hover: hover) and (any-pointer: fine)");
const study = [1, 2 ** (7 / 12), 2, 2 ** (16 / 12)];
const spread = { cello: 1.24, guitar: .74, warmSynth: 1, brightSynth: 1.13, retroSynth: .83 };
const phase = [-.55, 1.38, -.09, 2.27];
const amplitude = [66, 42, 28, 42];
const paperInk = ["#151515", "#575750", "#403e39", "#77746d"];
const nightInk = ["#e9e6df", "#a5a097", "#c4bfb5", "#918c83"];
let state = "ambient";
let pitches = [], ratios = study, ribbons = [];
let width = 0, height = 0, visible = false, frame = 0;
let pointerX = .5, pointerY = .5, influence = 0, releaseAt = null;
let darkPaper = false;
const releaseMs = 110;

function readPaper() {
  const styles = getComputedStyle(canvas);
  const override = styles.getPropertyValue("--score-ink-on-dark").trim();
  darkPaper = override ? override === "1" : styles.colorScheme === "dark" ||
    (styles.colorScheme.includes("dark") && dark.matches);
  queueDraw();
}

function buildRibbons() {
  // Cache the engraved lines. Pointer movement only displaces their existing coordinates.
  const count = width < 460 ? 8 : 11;
  const steps = width < 460 ? 74 : 106;
  const voiceSpread = spread[timbre.value] || 1;
  ribbons = ratios.map((ratio, voice) => {
    const k = voice % 4;
    return Array.from({ length: count }, (_, line) => {
      const v = line / (count - 1) - .5;
      const points = new Float32Array((steps + 1) * 2);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const taper = Math.sin(Math.PI * t);
        const angle = t * Math.PI * 2.18 * ratio + phase[k] + v * voiceSpread * .86;
        const x = (t - .5) * 510 + taper * v * (14 + 15 * Math.cos(angle));
        const y = taper * (-amplitude[k] * Math.sin(angle) + 36 * v * voiceSpread)
          + (k - 1.5) * (5 + taper * 5);
        points[i * 2] = x;
        points[i * 2 + 1] = y;
      }
      return points;
    });
  });
}

function canDraw() {
  return context && visible && !document.hidden && !gallery?.open && !instrument.classList.contains("is-performing");
}
function resetPointer() {
  releaseAt = null;
  influence = 0;
}
function queueDraw() {
  if (!canDraw()) {
    cancelAnimationFrame(frame);
    frame = 0;
    resetPointer();
    return;
  }
  if (!frame) frame = requestAnimationFrame(draw);
}
function draw(now) {
  frame = 0;
  if (!canDraw() || !width || !height) return;
  if (releaseAt !== null) {
    const remaining = Math.max(0, 1 - (now - releaseAt) / releaseMs);
    influence = remaining * remaining;
    if (!remaining) resetPointer();
  }

  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = Math.ceil(width * dpr), h = Math.ceil(height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  context.setTransform(w / width, 0, 0, h / height, 0, 0);
  context.clearRect(0, 0, width, height);
  context.translate(width / 2, height / 2);
  context.scale(width / 540, Math.min(width / 540, height / 196));
  context.lineCap = "round";
  context.lineJoin = "round";
  const ink = darkPaper ? nightInk : paperInk;
  if (state === "listening") {
    context.strokeStyle = ink[2];
    context.lineWidth = .85;
    for (let voice = 0; voice < 4; voice++) {
      const y = (voice - 1.5) * 5;
      context.beginPath();
      context.moveTo(-255, y);
      context.lineTo(255, y);
      context.stroke();
    }
    return;
  }

  // The sheet bends around the pointer; both terminals stay registered on the paper.
  const posX = (pointerX - .5) * 540;
  const posY = (pointerY - .5) * 2;
  const bent = state === "ambient" && influence > 0;
  for (let voice = 0; voice < ribbons.length; voice++) {
    context.strokeStyle = ink[voice % ink.length];
    const lines = ribbons[voice];
    for (let line = 0; line < lines.length; line++) {
      const pts = lines[line];
      const edge = line === 0 || line === lines.length - 1;
      context.lineWidth = edge ? 1.06 : .70;
      context.globalAlpha = edge ? .95 : .65;
      context.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        let x = pts[i], y = pts[i + 1];
        if (bent) {
          const distance = (x - posX) / 85;
          const taper = Math.max(0, 1 - (x / 255) ** 2);
          const bend = influence * taper / (1 + distance * distance);
          y += bend * (posY * 46 + (line / (lines.length - 1) - .5) * 15 - 10);
          x += bend * (pointerX - .5) * 18;
        }
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    }
  }
  context.globalAlpha = 1;
  if (state === "sounding") {
    context.fillStyle = darkPaper ? "#e6816e" : "#aa392c";
    context.beginPath();
    context.arc(255, -7.5, 2.8, 0, 2 * Math.PI);
    context.fill();
  }
  if (releaseAt !== null) queueDraw();
}

function updateState() {
  const live = ["requesting", "live"].includes(stage.dataset.camera);
  state = pitches.length ? "sounding" : live ? "listening" : "ambient";
  if (state !== "ambient") resetPointer();
  canvas.dataset.state = state;
  stateLabel.textContent = state === "sounding" ? "Sounding voices" : live ? "Listening for a chord" : "Generative preview";
  noteLabel.textContent = pitches.length ? pitches.join(" · ") : live ? "At rest" : "Four-voice study";
  queueDraw();
}
document.addEventListener("gesturelab:pitches", ({ detail }) => {
  pitches = detail.notes;
  const lowest = Math.min(...detail.frequencies);
  ratios = pitches.length ? detail.frequencies.map(frequency => frequency / lowest) : study;
  buildRibbons();
  updateState();
});
document.addEventListener("gesturelab:session", updateState);
function movePointer(event) {
  if (!hover.matches || event.pointerType === "touch" || reduced.matches || state !== "ambient" || !canDraw() || !width || !height) return;
  const x = Math.max(0, Math.min(1, event.offsetX / width));
  const y = Math.max(0, Math.min(1, event.offsetY / height));
  if (influence === 1 && releaseAt === null && pointerX === x && pointerY === y) return;
  pointerX = x;
  pointerY = y;
  influence = 1;
  releaseAt = null;
  queueDraw();
}
function leavePointer() {
  if (!influence || releaseAt !== null) return;
  releaseAt = performance.now();
  queueDraw();
}
canvas.addEventListener("pointerenter", movePointer);
canvas.addEventListener("pointermove", movePointer);
canvas.addEventListener("pointerleave", leavePointer);
canvas.addEventListener("pointercancel", leavePointer);
timbre.addEventListener("change", () => { buildRibbons(); queueDraw(); });
reduced.addEventListener("change", () => { resetPointer(); queueDraw(); });
hover.addEventListener("change", () => { resetPointer(); queueDraw(); });
dark.addEventListener("change", readPaper);
document.addEventListener("visibilitychange", queueDraw);
new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; queueDraw(); }).observe(canvas);
new ResizeObserver(([entry]) => {
  width = entry.contentRect.width;
  height = entry.contentRect.height;
  buildRibbons();
  queueDraw();
}).observe(canvas, { box: "devicePixelContentBoxSize" in ResizeObserverEntry.prototype ? "device-pixel-content-box" : "content-box" });
function observeResolution() {
  matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", () => {
    observeResolution();
    queueDraw();
  }, { once: true });
}
observeResolution();
new MutationObserver(queueDraw).observe(instrument, { attributes: true, attributeFilter: ["class"] });
if (gallery) new MutationObserver(queueDraw).observe(gallery, { attributes: true, attributeFilter: ["open"] });
readPaper();
updateState();
