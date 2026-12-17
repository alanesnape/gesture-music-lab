import { GestureStream } from '../../src/engine/events/index.js';
import { PerformanceBus } from '../../src/engine/music/performance.js';
import { syntheticHand } from '../gestures/synthetic.js';
import { $ } from './display.js';

function hold(button, start, stop) {
  button.onpointerdown = e => {
    if (e.button !== 0) return;
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    start('ptr' + e.pointerId);
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = e => stop('ptr' + e.pointerId);
  button.onkeydown = e => {
    if (!['Enter','Space'].includes(e.code)) return;
    e.preventDefault();
    if (!e.repeat) start('focus');
  };
  button.onkeyup = button.onblur = () => stop('focus');
  button.oncontextmenu = e => e.preventDefault();
}

export function createLive({ audio, enable, notify, practice, blocked, log, interrupted, project }) {
  const clock = () => audio.currentTime;
  const notes = new Map(), pending = new Set(), edges = new Map();
  let hands = [], steps = [], selected = 0, pads = [], info, confirmed, serial = 0;
  let candidate, changed, engine, camera = false, cameraTurn = 0, simulation, timer;
  const bus = new PerformanceBus({
    clock, send(event) {
      const accepted = audio.dispatch(event);
      if (!accepted) { confirmed = false; return; }
      log()?.music({ ...event, preset: audio.preset }, info);
      if (event.type === 'noteOn') notes.set(event.id, { ...event, ...info });
      else notes.delete(event.id);
    },
  });

  function attack(index, source, id, gesture, velocity = .75) {
    if (blocked() || !steps[index] || audio.context?.state !== 'running') return;
    selected = index;
    const step = steps[index];
    info = { symbol: step.symbol, gesture, index };
    confirmed = true;
    const fresh = bus.handle({ type: 'press', source, id, notes: step.notes, velocity });
    info = undefined;
    // Scoring uses only new live sensor edges with accepted pitches. Demo
    // frames, number keys and event replays can never enter this branch.
    if (fresh && confirmed && source === 'camera') {
      practice().guide.strike({ time: clock(), source, id: ++serial, notes: step.notes, gesture,
        handedness: practice().guide.handedness });
    }
  }
  function release(source, id) {
    pending.delete(id);
    bus.handle({ type: 'release', source, id });
  }
  async function key(index, id) {
    if (blocked() || !steps[index]) return;
    pending.add(id);
    if (await enable() && pending.delete(id)) attack(index, 'pad', id);
  }
  function rebuild(next) {
    silence();
    steps = next;
    selected = 0;
    pads = steps.map((step, i) => {
      const button = document.createElement('button');
      button.className = 'pad';
      const chord = document.createElement('b'), number = document.createElement('kbd');
      chord.textContent = step.symbol;
      number.textContent = i + 1;
      button.append(number, chord);
      hold(button, id => key(i, id), id => release('pad', id));
      return button;
    });
    $('pads').replaceChildren(...pads);
  }

  function consume(event) {
    const source = event.source;
    if (blocked()) return;
    const time = clock();
    log()?.gesture(event, time);
    const guide = practice().guide;
    const id = source + '/' + event.id;
    if (event.type === 'reset') {
      edges.clear();
      hands = [];
      candidate = null;
      bus.handle({ type: 'releaseSource', source });
    } else if (event.phase === 'lost' || event.phase === 'end') {
      edges.delete(event.id);
      release(source, id);
    } else if (event.phase === 'start' && event.handedness === guide.handedness) {
      edges.set(event.id, event);
    } else if (event.type === 'frame') {
      hands = event.hands;
      if (source === 'camera') {
        guide.observe({ time, hands: project(hands) });
        const count = hands.find(h => h.handedness !== guide.handedness)?.fingerCount;
        if (count !== candidate) { changed = time; candidate = count; }
        if (count && time - changed > .1) selected = Math.min(steps.length, count) - 1;
      }
      for (const hand of hands) {
        const edge = edges.get(hand.id);
        if (!edge || edge.observationId !== event.observationId ||
            hand.handedness !== guide.handedness || !hand.gestures[edge.gesture]) continue;
        const state = guide.snapshot(time);
        // Open hand on entry is passive. A non-pinch pose must be explicitly
        // targeted and preceded by a visible release in this exercise.
        const alternate = state.active && state.step.gesture === edge.gesture && armed.has(hand.id);
        if (edge.gesture === 'pinch' || alternate) {
          attack(selected, source, source + '/' + hand.id, edge.gesture,
            Math.min(1, .62 + hand.velocity.speed * .35));
        }
      }
      edges.clear();
      armed.clear();
      const target = guide.snapshot(time).step?.gesture;
      for (const hand of hands) if (!hand.gestures[target]) armed.add(hand.id);
    }
  }
  const armed = new Set();
  const demo = new GestureStream({ source: 'simulator' });
  demo.subscribe(consume);
  function endDemo(id) {
    if (!simulation || (id && id !== simulation)) return;
    clearInterval(timer);
    simulation = null;
    $('simulate').classList.remove('held');
    demo.reset('release');
    bus.handle({ type: 'releaseSource', source: 'simulator' });
    hands = [];
  }
  async function simulate(id) {
    if (simulation || camera || blocked()) return;
    simulation = id;
    if (!await enable() || simulation !== id || camera || blocked()) return endDemo(id);
    $('simulate').classList.add('held');
    const since = performance.now();
    function sample() {
      const timestamp = performance.now();
      const phase = timestamp - since;
      const side = practice().guide.handedness;
      const size = { width: $('view').clientWidth, height: $('view').clientHeight };
      const hand = syntheticHand({ ...size, world: true, handedness: side,
        x: side === 'Left' ? .68 : .32, y: .6, scale: Math.min(.18, .24 * size.height / size.width),
        pinch: Math.min(1, Math.max(0, (phase - 95) / 90)) });
      demo.push({ ...size, timestamp, hands: [hand] });
    }
    sample();
    timer = setInterval(sample, 25);
  }
  hold($('simulate'), simulate, endDemo);
  function silence() {
    endDemo();
    pending.clear();
    edges.clear();
    armed.clear();
    candidate = null;
    bus.releaseAll();
    notes.clear();
  }
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.repeat || e.metaKey || e.altKey || e.ctrlKey ||
        e.target.matches?.('input,select,textarea,video') || $('saved').open) return;
    if (e.code === 'Space') {
      if (e.target.matches?.('button')) return;
      e.preventDefault();
      simulate('space');
    } else if (/^Digit[1-9]$/.test(e.code)) key(+e.code.slice(-1) - 1, e.code);
  });
  window.addEventListener('keyup', e => {
    if (e.code === 'Space') endDemo('space');
    release('pad', e.code);
  });
  window.addEventListener('blur', () => {
    endDemo();
    pending.clear();
    bus.handle({ type: 'releaseSource', source: 'pad' });
  });

  function onState({ state, reason }) {
    const previous = camera;
    camera = state === 'running';
    const busy = ['loading', 'requesting'].includes(state);
    $('camera').setAttribute('aria-pressed', String(camera));
    $('camera').querySelector('span').textContent = camera ? 'Stop camera' : busy ? 'Cancel camera' : 'Start camera';
    $('simulate').disabled = camera || busy;
    if (!camera) { hands = []; armed.clear(); }
    if (previous && !camera) interrupted();
    if (reason) notify('Camera unavailable (' + reason + '). Use the pads or simulation.');
  }
  $('camera').onclick = async () => {
    const turn = ++cameraTurn;
    if (engine && ['running','loading','requesting'].includes(engine.state)) return engine.stop();
    notify('');
    endDemo();
    if (!await enable()) return;
    try {
      const { createGestureEngine } = await import('../../src/engine/index.js');
      if (turn !== cameraTurn || document.hidden || blocked()) return;
      if (!engine) {
        engine = createGestureEngine({ video: $('feed'), onState, onListenerError: e => notify(e.message) });
        engine.subscribe(consume);
      }
      await engine.start();
    } catch { notify('Camera unavailable. Check the local vision installation.'); }
  };
  return {
    rebuild, silence,
    get notes() { return [...notes.values()]; },
    get hands() { return hands; },
    get camera() { return camera; },
    paint() {
      for (let i = 0; i < pads.length; i++) {
        pads[i].classList.toggle('selected', i === selected);
        pads[i].classList.toggle('held', [...notes.values()].some(e => e.index === i));
      }
    },
    dispose() { cameraTurn++; silence(); engine?.dispose(); demo.dispose(); },
  };
}
