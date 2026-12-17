import { createGestureEngine, GestureStream } from '../../src/engine/index.js';
import { syntheticHand } from './synthetic.js';
import { draw } from './draw.js';

const byId = id => document.getElementById(id);
const video = byId('video');
const plot = byId('plot');
const panels = {};
const names = { pinch: 'Pinch', openPalm: 'Open palm', fist: 'Fist' };
const percent = value => Math.round(value * 100) + '%';
let demo = true, latest, stats, mirror = true, dirty = true;
let pose = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'open' : 'auto';
let strength = 0, absentUntil = 0;

function text(node, value) {
  if (node.textContent !== value) node.textContent = value;
}
for (const side of ['Left','Right']) {
  const panel = byId('readout').content.firstElementChild.cloneNode(true);
  panel.classList.add(side.toLowerCase());
  panel.querySelector('h2 span').textContent = side + ' hand';
  byId('readouts').append(panel);
  panels[side] = panel;
}

function readout(side, hand) {
  const panel = panels[side];
  const write = (cls, value) => text(panel.querySelector('.'+cls), value ?? '—');
  const gesture = hand && Object.keys(names).find(key => hand.gestures[key]);
  write('pose', hand ? names[gesture] ?? 'Neutral' : 'Waiting');
  write('digits', hand ? String(hand.fingerCount) : null);
  write('confidence', hand ? percent(hand.score) : null);
  write('pinch', hand ? percent(hand.pinchStrength) : null);
  panel.querySelector('meter').value = hand?.pinchStrength ?? 0;
  write('roll', hand ? Math.round(hand.wristRotation*180/Math.PI)+'°' : null);
  write('facing', hand?.palmFacing);
  write('speed', hand ? hand.velocity.speed.toFixed(2)+'/s' : null);
  const direction = { left:'←', right:'→', up:'↑', down:'↓', still:'' };
  write('motion', hand ? (direction[hand.movement.horizontal]+direction[hand.movement.vertical] || 'still') : null);
  const details = panel.querySelector('details');
  if (!details.open) return;
  const fixed = value => value.toFixed(2);
  text(panel.querySelector('pre'), !hand ? 'No observation' : [
    'Digit       Extended    Flexed',
    ...hand.fingers.map(f => f.name.padEnd(12) + percent(f.extension).padStart(5) + percent(f.flexion).padStart(10)),
    'Velocity     ' + [hand.velocity.x, hand.velocity.y].map(fixed).join(', '),
    'Palm normal  ' + Object.values(hand.palmNormal).map(fixed).join(', '),
    'Pinch gap    ' + fixed(hand.pinchDistance),
    'Pinch rate   ' + fixed(hand.pinchRate) + '/s',
    'Geometry     ' + hand.space,
  ].join('\n'));
}

function consume(event) {
  if (event.type === 'frame') {
    latest = event;
    dirty = true;
  } else if (event.type === 'reset') {
    latest = null;
    dirty = true;
  } else {
    const li = document.createElement('li');
    const label = event.gesture ? names[event.gesture] : 'Hand';
    for (const s of [(event.timestamp/1000).toFixed(2)+'s', event.handedness, label+' · '+event.phase]) {
      const span = document.createElement('span');
      span.textContent = s;
      li.append(span);
    }
    const list = byId('log');
    list.prepend(li);
    while (list.children.length > 5) list.lastChild.remove();
  }
}

function paint() {
  requestAnimationFrame(paint);
  if (!dirty && (demo || video.paused)) return;
  draw(plot, latest, mirror, demo ? null : video);
  if (!dirty) return;
  dirty = false;
  for (const side of Object.keys(panels)) readout(side, latest?.hands.find(h => h.handedness === side));
  text(byId('count'), (latest?.hands.length ?? 0) + ' / 2 hands');
  text(byId('driver'), demo ? 'Synthetic landmarks' : stats ? stats.delegate+' · '+stats.execution : 'MediaPipe');
  text(byId('fps'), stats?.fps ? stats.fps.toFixed(1) : '—');
  text(byId('latency'), stats?.inferenceMs != null ? Math.round(stats.inferenceMs)+' ms' : '—');
  text(byId('p95'), stats?.p95Ms != null ? Math.round(stats.p95Ms)+' ms' : '—');
  text(byId('gap'), latest?.distance != null ? latest.distance.toFixed(3) : '—');
}

const simulator = new GestureStream({ source: 'synthetic' });
simulator.subscribe(consume);
let startTime = performance.now(), samples = 0;
function simulate() {
  if (!demo || document.hidden) return;
  const now = performance.now();
  const size = { width: 960, height: 600, scale: .164 };
  const t = pose === 'auto' ? now / 1000 : 0;
  const phase = (t % 7) / 7;
  const pinch = pose === 'auto' ? Math.min(1, Math.max(0,(.23-Math.abs(phase-.48))*7)) : strength;
  const curl = pose === 'fist' ? 1 : 0;
  const hands = [syntheticHand({ ...size, handedness:'Left', x:.73+.024*Math.sin(t), y:.61,
    rotation:-.14+.13*Math.sin(.9*t), yaw:.22*Math.sin(t) })];
  if (now >= absentUntil) hands.push(syntheticHand({
    ...size, handedness:'Right', x:.27+.024*Math.sin(1.2*t), y:.61+.04*Math.sin(t),
    rotation:.12+.12*Math.sin(1.5*t), pinch, curl,
  }));
  simulator.push({ timestamp: now, ...size, hands });
  if (pose === 'auto') byId('strength').value = Math.round(100*pinch);
  text(byId('amount'), percent(pinch));
  samples++;
  if (now - startTime > 750) {
    stats = { fps: samples*1000/(now-startTime) };
    startTime = now;
    samples = 0;
  }
}

function setPose(next) {
  if (next === 'loss') {
    absentUntil = performance.now()+600;
    return;
  }
  absentUntil = 0;
  pose = next;
  strength = next === 'partial' ? Number(byId('strength').value)/100 : Number(next === 'pinch');
  byId('strength').value = strength*100;
  for (const button of document.querySelectorAll('[data-pose]')) {
    if (button.dataset.pose !== 'loss') button.setAttribute('aria-pressed', String(button.dataset.pose === next));
  }
}
byId('poses').addEventListener('click', e => { if (e.target.dataset.pose) setPose(e.target.dataset.pose); });
byId('strength').oninput = () => setPose('partial');
byId('clear').onclick = () => byId('log').replaceChildren();
byId('mirror').onclick = () => {
  mirror = !mirror;
  byId('mirror').setAttribute('aria-pressed', String(mirror));
  dirty = true;
};

const problems = {
  'insecure-context': 'Use localhost or HTTPS to enable camera access.',
  unsupported: 'This browser has no camera API.',
  'permission-denied': 'Camera permission denied. Allow access in your browser to retry.',
  'device-unavailable': 'This camera is missing or busy.',
  interrupted: 'Camera disconnected.',
  'playback-failed': 'Camera playback was blocked.',
  'capture-failed': 'Camera could not start.',
  'model-unavailable': 'Tracking unavailable. Check npm ci and npm run model.',
  'tracking-failed': 'Tracking stopped. Try another browser or camera.',
};
const messages = {
  requesting:'Waiting for camera permission…',
  loading:'Loading the local hand model…',
  running:'Camera active. Frames stay on this device.',
  paused:'Paused. Camera released.',
  stopped:'Synthetic hands are active. Camera access is off.',
};
const select = byId('camera');
async function refreshDevices() {
  const choices = await engine.list();
  const previous = select.value;
  select.replaceChildren(new Option('Default camera',''));
  choices.forEach(({ label,deviceId },i) => select.add(new Option(label || 'Camera '+(i+1),deviceId)));
  if (choices.some(c => c.deviceId === previous)) select.value = previous;
}

function onState({ state, reason }) {
  const fallback = state === 'error' || state === 'stopped';
  if (demo && !fallback) simulator.reset('camera');
  if (demo !== fallback) byId('log').replaceChildren();
  demo = fallback;
  latest = stats = null;
  dirty = true;
  startTime = performance.now();
  samples = 0;
  text(byId('status'), problems[reason] ? problems[reason]+' Using synthetic hands.' : messages[state]);
  text(byId('source'), demo ? 'Synthetic' : state === 'running' ? 'Live' : 'Standby');
  text(byId('fps-title'), demo ? 'Input FPS' : 'Tracking FPS');
  byId('sim').hidden = !demo;
  byId('live').hidden = demo;
  byId('start').hidden = !demo;
  byId('stop').hidden = demo;
  byId('pause').hidden = !['paused','running'].includes(state);
  text(byId('pause'), state === 'paused' ? 'Resume' : 'Pause');
  select.disabled = !demo && state !== 'running';
  text(byId('timing'), '');
  if (state === 'running') refreshDevices();
}
const engine = createGestureEngine({
  video, onState,
  onStats(value) {
    stats = value;
    dirty = true;
    text(byId('timing'), `${value.completed} accepted · ${value.skipped} skipped · ${value.stale} stale or recovering`);
  },
});
engine.subscribe(consume);
select.onchange = () => { if (engine.state === 'running') engine.start(select.value); };
byId('start').onclick = () => engine.start(select.value);
byId('pause').onclick = () => engine.state === 'paused' ? engine.resume() : engine.pause();
byId('stop').onclick = () => engine.stop();
navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
new ResizeObserver(() => { dirty = true; }).observe(plot);
setPose(pose);
refreshDevices();
setInterval(simulate, 1000/30);
simulate();
paint();
