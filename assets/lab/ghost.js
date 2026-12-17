// The guide follows performance time in seconds. Only the stage's confirmed
// camera attack can call strike. Frames and UI controls have no sound path.
import { GhostGuide } from "../../src/engine/ghost/index.js";
import { cueImage, cues, slotCenter } from "./cues.js";

const positive = n => Number.isFinite(n) && n > 0;

export class PracticeGuide {
  constructor(score, rate = 1) {
    this.steps = (score?.steps || []).map(step => ({...step, symbol:step.chord, gesture:"pinch"}));
    this.bpm = score?.bpm;
    this.rate = positive(rate) ? rate : 1;
    this.timed = score?.timing === "authored" && this.steps.length > 0 &&
      positive(this.bpm) && positive(rate) && this.steps.every(step => positive(step.beats));
    this.mode = this.steps.length ? "self" : "free";
  }

  reset(time, mode = this.mode) {
    if (mode !== "free" && !(mode === "self" && this.steps.length) && !(mode === "guided" && this.timed)) return false;
    this.mode = mode;
    this.matched = new Set();
    this.selection = null;
    this.engine = new GhostGuide({
      steps:this.steps, bpm:this.bpm, speed:this.rate,
      // Sensor space, so the mirrored pinch sits in the right half.
      target:{x:.245, y:.60},
      mode:mode === "free" ? "Freestyle" : "Guided", selfPaced:mode !== "guided"
    });
    if (mode === "self") this.engine.start(time);
    return true;
  }

  observe({time, hands, slot}) {
    if (this.mode === "free" || !Array.isArray(hands)) return;
    const engine = this.engine;
    if (!Number.isFinite(time) || time <= engine.observedAt || !engine.started ||
        engine.paused || time < engine.anchor) return;
    engine.observe({time, hands});
    const left = hands.filter(hand => hand.handedness === "Left");
    const center = left.length === 1 && left[0].center;
    this.selection = Number.isFinite(center?.x) && Number.isFinite(center?.y)
      ? {time, slot, x:1-center.x, y:center.y} : null;
  }

  strike(attack) {
    if (this.mode === "free" || !["camera","gesture"].includes(attack?.source) ||
        attack.phase !== "start" || !Number.isInteger(attack.slot)) return false;
    // Judge at the captured edge even when presentation skipped a frame.
    const target = this.engine.snapshot(attack.time).step;
    if (target?.slot !== attack.slot || !this.engine.strike(attack)) return false;
    this.matched.add(this.engine.scored);
    return true;
  }

  read(time) {
    const state = this.engine.snapshot(time);
    const age = time - this.selection?.time;
    return {
      ...state, index:state.completed ? this.steps.length : state.index,
      selection:state.active && age >= 0 && age <= .32 ? this.selection : null,
      running:this.mode === "guided" && state.active,
      visible:this.mode !== "free" && !state.completed
    };
  }
}

function leftTip({selection, step}) {
  if (!selection) return "Show your left palm.";
  if (selection.slot === step.slot) return step.chord + " ready";
  const goal = slotCenter(step.slot, step.slots);
  const dx = goal.x - selection.x, dy = goal.y - selection.y;
  if (Math.hypot(dx,dy) < .04) return "Hold still over " + step.chord + ".";
  const direction = Math.abs(dx) > Math.abs(dy) ? dx < 0 ? "left" : "right" : dy < 0 ? "up" : "down";
  return `Move ${direction} to ${step.chord}.`;
}

function tip(element, message, ready) {
  if (element.textContent !== message) element.textContent = message;
  if (element.dataset.ready !== String(ready)) element.dataset.ready = String(ready);
}

// Tile labels sit at the actual hit centers. The marker tracks the palm, even
// while the instrument waits for a stable selection across a tile boundary.
export function drawTiles(canvas, labels, {step, selection}) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height;
  const d = w / (canvas.clientWidth || w);
  const width = Math.min(76*d, .42*w/Math.min(4,step.slots) - 4*d);
  const height = Math.min(38*d, .56*h/Math.ceil(step.slots/4) - 4*d);
  if (!w || !h || width <= 0 || height <= 0) return;
  ctx.save();
  ctx.resetTransform();
  ctx.font = `600 ${Math.min(height*.48, 17*d)}px system-ui`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  labels.forEach((name, slot) => {
    const point = slotCenter(slot, step.slots);
    const x = point.x*w, y = point.y*h;
    const target = slot === step.slot, held = slot === selection?.slot;
    ctx.beginPath();
    ctx.roundRect(x-width/2, y-height/2, width, height, 10*d);
    ctx.fillStyle = target ? held ? "#95ffdb" : "#b6e4ff" : "#081e32ba";
    ctx.fill();
    ctx.lineWidth = (target || held ? 2 : 1)*d;
    ctx.strokeStyle = held ? "#95ffdb" : target ? "#fff" : "#b6e4ff88";
    ctx.stroke();
    ctx.fillStyle = target ? "#08243e" : "#fff";
    ctx.fillText(target ? step.chord : name, x, y, width*.85);
  });
  if (selection) {
    ctx.beginPath();
    ctx.arc(selection.x*w, selection.y*h, 12*d, 0, 2*Math.PI);
    ctx.lineWidth = 5*d;
    ctx.strokeStyle = "#08243eae";
    ctx.stroke();
    ctx.lineWidth = 2*d;
    ctx.strokeStyle = selection.slot === step.slot ? "#95ffdb" : "#fff";
    ctx.stroke();
  }
  ctx.restore();
}

function previews(station, signal) {
  const canvases = ["#gsUpcoming","#gsLiveUpcoming"].map(id => station.querySelector(id));
  const anchors = ["#gsLeft","#gsRight"].map(id => station.querySelector(id));
  let revision = 0;
  return (step, next) => {
    const current = ++revision;
    anchors.forEach((anchor, i) => {
      anchor.style.background = step
        ? `url("${cueImage(step,i ? "right" : "left")}") center / contain no-repeat` : "";
    });
    for (const canvas of canvases) {
      canvas.hidden = !next;
      canvas.width = 220;
      canvas.height = 104;
      if (!next) continue;
      const text = cues(next);
      canvas.setAttribute("aria-label", `Next ${next.chord}. Left hand, ${text.left}. Right hand, ${text.right}.`);
    }
    if (!next) return;
    ["left","right"].forEach((side, i) => {
      const image = new Image();
      image.onload = () => {
        if (signal.aborted || current !== revision) return;
        for (const canvas of canvases) canvas.getContext("2d").drawImage(image, i*116, 0, 104, 104);
      };
      image.src = cueImage(next, side);
    });
  };
}

export function createGuide(station, score, {signal, rate = 1, onProgress}) {
  const practice = new PracticeGuide(score, rate);
  const $ = id => station.querySelector("#" + id);
  const layer = $("ghost-layer"), stage = $("stage");
  const clock = $("gsClock"), bar = $("gsTime");
  const buttons = [...station.querySelectorAll("[data-guide]")];
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const show = previews(station, signal);
  const labels = [];
  for (const step of practice.steps) labels[step.slot] = step.chord;
  const now = () => performance.now()/1000;
  let frame, previousIndex, previousHits;

  function render() {
    cancelAnimationFrame(frame);
    if (signal.aborted) return;
    const state = practice.read(now());
    const timed = practice.mode === "guided";
    const changed = previousIndex !== state.index;
    if (changed || previousHits !== state.hits) {
      previousIndex = state.index;
      previousHits = state.hits;
      onProgress(state.index, new Set(practice.matched), practice.mode);
      if (changed) show(state.visible && state.step, state.visible && state.next);
    }
    if (timed) {
      bar.value = state.progress;
      const action = state.completed ? "Replay" : state.running ? "Pause guide" :
        state.paused ? "Resume guide" : "Start guide";
      if (clock.textContent !== action) clock.textContent = action;
    }

    const live = state.visible && stage.dataset.camera === "live";
    layer.hidden = !live;
    if (live) {
      const d = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(layer.clientWidth*d), h = Math.round(layer.clientHeight*d);
      if (layer.width !== w || layer.height !== h) {
        layer.width = w;
        layer.height = h;
      }
      // Waiting and paused guides show a still demonstration of the target.
      practice.engine.draw(layer, {...state, active:true}, {reducedMotion:motion.matches || !state.active});
      drawTiles(layer, labels, state);
      const text = cues(state.step);
      tip($("gsLeftTip"), state.active ? leftTip(state) : text.left, state.selection?.slot === state.step.slot);
      tip($("gsRightTip"), state.hint || text.right, state.ready && state.active);
    }
    if (state.running || live && state.active) frame = requestAnimationFrame(render);
  }

  function reset(mode) {
    if (signal.aborted || !practice.reset(now(), mode)) return false;
    previousIndex = previousHits = undefined;
    for (const button of buttons) {
      button.hidden = button.dataset.guide === "guided" && !practice.timed;
      button.setAttribute("aria-pressed", String(button.dataset.guide === practice.mode));
    }
    $("gsRestart").hidden = practice.mode === "free";
    bar.hidden = clock.hidden = practice.mode !== "guided";
    render();
    return true;
  }

  const guide = {
    get mode() { return practice.mode; },
    get running() { return !signal.aborted && practice.read(now()).running; },
    setMode(mode) { return !signal.aborted && (mode === practice.mode || reset(mode)); },
    reset() { return reset(practice.mode); },
    start() {
      if (signal.aborted || practice.mode !== "guided") return;
      const state = practice.read(now());
      if (state.running) return;
      if (state.completed) reset(practice.mode);
      if (state.paused) practice.engine.resume(now());
      else practice.engine.start(now());
      render();
    },
    pause() {
      if (!guide.running) return;
      practice.engine.pause(now());
      practice.selection = null;
      render();
    },
    observe(sample) { if (!signal.aborted) practice.observe(sample); },
    strike(attack) {
      if (signal.aborted || !practice.strike(attack)) return false;
      render();
      return true;
    }
  };
  buttons.forEach(button => button.addEventListener("click", () => guide.setMode(button.dataset.guide), {signal}));
  $("gsRestart").addEventListener("click", guide.reset, {signal});
  clock.addEventListener("click", () => guide.running ? guide.pause() : guide.start(), {signal});
  document.addEventListener("visibilitychange", () => { if (document.hidden) guide.pause(); }, {signal});
  const camera = new MutationObserver(() => {
    if (stage.dataset.camera !== "live") practice.selection = null;
    render();
  });
  camera.observe(stage, {attributes:true, attributeFilter:["data-camera"]});
  const size = new ResizeObserver(render);
  size.observe(stage);
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    camera.disconnect();
    size.disconnect();
    practice.engine.stop();
    layer.hidden = true;
  }, {once:true});
  return guide;
}
