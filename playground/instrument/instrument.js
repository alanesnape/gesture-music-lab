import { InstrumentAudio, PRESETS, DEFAULT_CONTROLS } from '../../src/engine/audio/index.js';
import { parseProgression } from '../../src/engine/music/index.js';
import { PerformanceBus } from '../../src/engine/music/performance.js';
import { Sequencer } from '../../src/engine/sequencer/index.js';
import { el, fill, contours, mixer } from './panel.js';
import { midiInput, bindHold, piano, pitchName } from './inputs.js';
import { mappingEditor } from './mappings.js';
import { gestureInput } from './tracking.js';

const audio = new InstrumentAudio();
const clock = () => audio.currentTime;
const send = event => audio.dispatch(event);
const bus = new PerformanceBus({ send, clock });
const loop = new Sequencer({
  clock, send, bpm: Number(el('bpm').value),
  release: (source, at) => audio.releaseSource(source, at),
});
const updateMixer = mixer(DEFAULT_CONTROLS, control);
const pending = new Map();
let octave = 3, shift = 0, selected = 0, pads = [], steps = [];
let score = el('score').value, voiceLeading = true;
let loopRequest = 0, audioPending, disposed = false;

function notify(text) {
  el('notice').textContent = text;
  el('notice').hidden = !text;
}
function control(name, value) {
  bus.handle({ type: 'control', name, value });
  updateMixer(name, value);
}
function running() { return audio.context?.state === 'running' && audio.analyser; }
function audioState() {
  el('audio').classList.toggle('ready', !!running());
  el('audio').disabled = !!running();
  el('audio').querySelector('span').textContent = running() ? 'Audio on' : 'Enable audio';
  el('sampleRate').textContent = running() ? audio.context.sampleRate / 1000 + ' kHz' : 'Standby';
}
function enable() {
  if (disposed || document.hidden) return Promise.resolve(false);
  if (running()) return Promise.resolve(true);
  if (audioPending) return audioPending;
  audioPending = audio.start().then(() => {
    if (disposed) return false;
    audio.context.onstatechange = audioState;
    audioState();
    return !!running() && !document.hidden;
  }).catch(() => {
    notify('Audio could not start. Enable sound in your browser and try again.');
    return false;
  }).finally(() => { audioPending = null; });
  return audioPending;
}

function perform(event) {
  if (event.type === 'control') return control(event.name, event.value);
  if (event.type !== 'press' || running()) bus.handle(event);
}
function press(source, id, notes, velocity = .76) {
  const event = { type: 'press', source, id, notes, velocity };
  if (running()) return perform(event);
  const key = source + '/' + id;
  pending.set(key, event);
  enable().then(ok => {
    if (pending.get(key) !== event) return;
    pending.delete(key);
    if (ok) perform(event);
  });
}
function release(source, id) {
  pending.delete(source + '/' + id);
  perform({ type: 'release', source, id });
}

function playPad(index, source, id) {
  if (!steps[index]) return;
  selected = index;
  press(source, id, steps[index].notes);
}
const editor = mappingEditor(action => {
  if (action.type === 'control') control(action.name, action.value);
  if (action.type === 'select') selected = Math.min(steps.length - 1, action.index);
  if (action.type !== 'trigger') return;
  if (action.phase === 'end') release('gesture', action.id);
  else if (running()) press('gesture', action.id, steps[selected].notes, action.velocity);
}, () => tracking.live());
const tracking = gestureInput({ enable, notify, editor });
const disconnectMidi = midiInput({ enable, notify, perform });
const keys = piano({ press, release, playPad, panic, editing: editor.active });

function panic() {
  pending.clear();
  loopRequest++;
  loop.stop();
  tracking.silence();
  bus.releaseAll();
  control('bend', 0);
  audio.panic();
}
el('panic').onclick = panic;
el('audio').onclick = enable;

const presets = Object.keys(PRESETS);
fill(el('preset'), presets);
function changeSound(index) {
  const n = (index + presets.length) % presets.length;
  audio.setPreset(presets[n]);
  el('preset').selectedIndex = n;
  el('serial').textContent = String(n + 1).padStart(2, '0') + ' / ' + presets.length;
  el('name').textContent = audio.preset;
}
el('prev').onclick = () => changeSound(el('preset').selectedIndex - 1);
el('next').onclick = () => changeSound(el('preset').selectedIndex + 1);
el('preset').onchange = () => changeSound(el('preset').selectedIndex);
changeSound(0);

function build(text, oct, semitones, lead) {
  const next = parseProgression(text, { octave: oct, transpose: semitones, voiceLeading: lead });
  if (next.some(step => step.beats < 1 / 16 || step.beats > 256)) {
    throw new RangeError('Each step needs 0.0625 to 256 beats.');
  }
  // Only replace a validated score. Stop before removing captured pointers.
  loopRequest++;
  loop.stop();
  for (const source of ['pad', 'touch', 'keyboard']) {
    for (const [token, event] of pending) if (event.source === source) pending.delete(token);
    perform({ type: 'releaseSource', source });
  }
  score = text;
  steps = next;
  octave = oct;
  shift = semitones;
  voiceLeading = lead;
  selected = Math.min(selected, next.length - 1);
  pads = steps.map((step, i) => {
    const pad = document.createElement('button');
    pad.className = 'pad';
    pad.innerHTML = '<kbd></kbd><b></b><small></small>';
    pad.firstChild.textContent = i + 1;
    pad.children[1].textContent = step.symbol;
    pad.lastChild.textContent = step.beats + (step.beats === 1 ? ' beat' : ' beats');
    pad.title = step.notes.map(pitchName).join(' · ');
    bindHold(pad, id => playPad(i, 'pad', id), id => release('pad', id));
    return pad;
  });
  el('pads').replaceChildren(...pads);
  el('octave').textContent = octave;
  el('shift').textContent = shift > 0 ? '+' + shift : shift;
  el('up').disabled = octave >= 6;
  el('down').disabled = octave <= 1;
  el('sharp').disabled = shift >= 12;
  el('flat').disabled = shift <= -12;
  keys.setBase((octave + 1) * 12 + shift);
}
for (const [id, delta, transpose] of [['up',1,0],['down',-1,0],['sharp',0,1],['flat',0,-1]]) {
  el(id).onclick = () => {
    try { build(score, octave + delta, shift + transpose, voiceLeading); }
    catch (error) { notify(error.message); }
  };
}
function toggleEditor() {
  el('editor').hidden = !el('editor').hidden;
  el('edit-loop').setAttribute('aria-expanded', String(!el('editor').hidden));
  el('edit-loop').textContent = el('editor').hidden ? 'Edit' : 'Cancel';
  el('score').value = score;
  el('lead').checked = voiceLeading;
  el('parseError').textContent = '';
  if (!el('editor').hidden) el('score').focus();
}
el('edit-loop').onclick = toggleEditor;
el('editor').onsubmit = event => {
  event.preventDefault();
  try {
    build(el('score').value, octave, shift, el('lead').checked);
    toggleEditor();
  } catch (error) { el('parseError').textContent = error.message; }
};
el('bpm').onchange = e => {
  const tempo = Math.max(30, Math.min(240, Math.round(e.target.valueAsNumber || loop.bpm)));
  loop.setBpm(tempo);
  e.target.value = tempo;
};
el('play').onclick = async () => {
  const turn = ++loopRequest;
  if (loop.playing) return loop.stop();
  if (await enable() && turn === loopRequest) loop.play(steps);
};
build(score, octave, shift, voiceLeading);

let lastPaint = -Infinity, lastPlaying = false, lastKeys = null, lastVoices = 0;
function paint(time) {
  if (disposed) return;
  requestAnimationFrame(paint);
  if (time - lastPaint < 30 || document.hidden) return;
  lastPaint = time;
  const point = loop.position;
  const playing = !!point;
  if (lastPlaying !== playing) {
    lastPlaying = playing;
    el('play').querySelector('span').textContent = playing ? 'Stop loop' : 'Play loop';
    el('playIcon').setAttribute('d', playing ? 'M5 5h14v14H5z' : 'M7 4 20 12 7 20z');
  }
  const notes = bus.held.flatMap(press => press.notes);
  if (point) notes.push(...steps[point.index].notes);
  const signature = octave + '/' + shift + '/' + notes.join(',');
  if (signature !== lastKeys) {
    el('voicing').textContent = notes.length ? [...new Set(notes)].map(pitchName).slice(0, 6).join(' ') : 'Ready to play';
    lastKeys = signature;
    keys.show(notes);
  }
  const voices = audio.activeVoices;
  if (lastVoices !== voices) {
    lastVoices = voices;
    el('voices').textContent = voices + (voices === 1 ? ' voice' : ' voices');
  }
  pads.forEach((pad, i) => {
    const active = point?.index === i;
    pad.classList.toggle('selected', selected === i);
    pad.classList.toggle('playing', active);
    if (active) pad.style.setProperty('--progress', point.beat / point.beats * 100 + '%');
    else if (pad.style.length) pad.style.removeProperty('--progress');
  });
  const beat = point ? 'Beat ' + (Math.floor(point.beat) + 1) + ' / ' + point.beats : '';
  if (el('beat').textContent !== beat) el('beat').textContent = beat;
  contours(audio.analyser, el('preset').selectedIndex, time);
  tracking.paint();
}
requestAnimationFrame(paint);

window.addEventListener('blur', () => {
  // Browser focus can move before a keyup or a pointer cancellation arrives.
  pending.clear();
  for (const source of ['keyboard', 'touch', 'pad']) perform({ type: 'releaseSource', source });
  tracking.cancelDemo();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) panic(); });
window.addEventListener('pagehide', e => {
  panic();
  disconnectMidi();
  if (e.persisted) return;
  disposed = true;
  tracking.dispose();
  loop.dispose();
  audio.dispose();
});
