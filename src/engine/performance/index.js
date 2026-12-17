// Portable data only. All offsets are audio-clock seconds from one take origin.
// Explicit field lists keep camera images, devices, stream objects and SDK
// results out of exported data, including when detailed gestures are enabled.
const poses = new Set(['pinch', 'fist', 'openPalm']);
const finite = Number.isFinite;
const bound = (n, low, high) => Math.min(high, Math.max(low, n));
const round = value => Math.round(value * 1e6) / 1e6;
const label = value => String(value ?? '').slice(0, 96);
const pitch = note => Number.isInteger(note) && note >= 0 && note <= 127;

function summarize(hand, details) {
  const result = {
    id: hand.id, handedness: hand.handedness,
    center: { x: round(hand.center.x), y: round(hand.center.y) },
    scale: round(hand.scale), fingerCount: hand.fingerCount,
    pinchStrength: round(hand.pinchStrength), wristRotation: round(hand.wristRotation),
    gestures: Object.fromEntries([...poses].map(p => [p, !!hand.gestures[p]])),
  };
  if (details && hand.landmarks?.length === 21) {
    result.landmarks = hand.landmarks.map(p => ({ x: round(p.x), y: round(p.y), z: round(p.z) }));
  }
  return result;
}

export class TakeBuilder {
  #origin;
  #active = new Map();
  #lastFrame = -Infinity;
  #count = 0;
  #finished = false;
  #data;

  constructor({ startedAt, bpm, instrument, theme, details = false }) {
    if (!finite(startedAt) || !finite(bpm) || bpm <= 0) throw new RangeError('Invalid take clock');
    this.#origin = startedAt;
    this.#data = { version: 1, unit: 'seconds', bpm, instrument, theme, details: !!details,
      music: [], gestures: [], scenes: [{ time: 0, theme }] };
  }

  #offset(time) {
    if (!finite(time) || this.#finished || time < this.#origin) return null;
    return round(time - this.#origin);
  }

  scene(theme, audioTime) {
    const time = this.#offset(audioTime);
    if (time === null || this.#data.scenes.at(-1).theme === theme) return;
    this.#data.scenes.push({ time, theme: label(theme) });
  }

  music(event, meta = {}) {
    const time = this.#offset(event.at);
    if (time === null) return;
    const list = this.#data.music;
    const { type, id } = event;
    if (type === 'noteOn' && pitch(event.note) && event.velocity > 0 && !this.#active.has(id)) {
      const item = { type, id: ++this.#count, time, note: event.note, velocity: event.velocity,
        pan: event.pan ?? 0, source: label(event.source), instrument: label(event.preset || this.#data.instrument),
        symbol: label(meta.symbol), gesture: poses.has(meta.gesture) ? meta.gesture : null };
      list.push(item);
      this.#active.set(id, item);
    } else if (type === 'noteOff' && this.#active.has(id)) {
      const on = this.#active.get(id);
      list.push({ type, id: on.id, time: Math.max(time, on.time) });
      this.#active.delete(id);
    } else if (type === 'control' && finite(event.value)) {
      list.push({ type, time, name: label(event.name), value: event.value });
    }
  }

  gesture(event, audioTime) {
    const time = this.#offset(audioTime);
    if (time === null) return;
    const { type, phase, id, handedness, gesture } = event;
    const list = this.#data.gestures;
    if (type === 'frame') {
      // Bound motion samples independently of rendering. Preserve all edges.
      if (time - this.#lastFrame < 1 / 24 && list.at(-1)?.type === 'frame' && event.hands.length === list.at(-1).hands.length) return;
      this.#lastFrame = time;
      list.push({ type, time, width: event.width, height: event.height,
        hands: event.hands.map(hand => summarize(hand, this.#data.details)) });
    } else if (type === 'gesture' || type === 'hand') {
      list.push({ type, time, phase, id, handedness, ...(poses.has(gesture) ? { gesture } : {}) });
    } else if (type === 'reset') list.push({ type, time });
  }

  finish(endedAt) {
    if (this.#finished) return this.#data;
    const duration = this.#offset(endedAt);
    if (duration === null) throw new RangeError('Invalid take duration');
    for (const id of this.#active.keys()) this.music({ type: 'noteOff', id, at: endedAt });
    this.#finished = true;
    this.#data.duration = duration;
    for (const name of ['music', 'gestures', 'scenes']) {
      this.#data[name] = this.#data[name].filter(e => e.time <= duration).sort((a, b) => a.time - b.time);
    }
    return this.#data;
  }
}

export function retime(take, speed, { instrument, theme, details = take.details } = {}) {
  if (!finite(speed) || speed < .25 || speed > 4) throw new RangeError('Playback speed must be 0.25–4');
  const copy = structuredClone(take);
  copy.bpm *= speed;
  copy.duration = round(copy.duration / speed);
  copy.instrument = instrument || take.instrument;
  copy.theme = theme || take.theme;
  if (theme) copy.scenes = [{ time: 0, theme }];
  else for (const scene of copy.scenes) scene.time = round(scene.time / speed);
  copy.details = details && take.details;
  for (const event of [...copy.music, ...copy.gestures]) {
    event.time = round(event.time / speed);
    if (instrument && event.type === 'noteOn') event.instrument = instrument;
    if (!copy.details && event.hands) for (const hand of event.hands) delete hand.landmarks;
  }
  return copy;
}

// Group the voices in one chord attack, preserving repeated chord attacks.
// The template contains no landmarks, take identifiers or original media.
export function practiceTemplate(take) {
  const attacks = [];
  for (const e of take.music) {
    if (e.type !== 'noteOn') continue;
    const last = attacks.at(-1);
    if (!last || e.time !== last.time || e.symbol !== last.symbol || e.gesture !== last.gesture) {
      attacks.push({ time: e.time, notes: [], symbol: e.symbol, gesture: e.gesture });
    }
    attacks.at(-1).notes.push(e.note);
  }
  return validateTemplate({
    version: 1, bpm: bound(take.bpm, 30, 240), steps: attacks.map((a, i) => ({
      symbol: a.symbol || 'Step ' + (i + 1), notes: a.notes,
      gesture: a.gesture || 'pinch',
      beats: bound(Math.round(((attacks[i + 1]?.time ?? take.duration) - a.time) * take.bpm / 60 * 4) / 4, .25, 32),
    })),
  });
}

export function validateTemplate(data) {
  if (data?.version !== 1 || !finite(data.bpm) || data.bpm < 30 || data.bpm > 240 ||
      !Array.isArray(data.steps) || !data.steps.length || data.steps.length > 2048) {
    throw new TypeError('Expected a v1 practice template with 1–2048 steps and 30–240 BPM.');
  }
  return { version: 1, bpm: data.bpm, steps: Array.from(data.steps, (s, i) => {
    if (!poses.has(s?.gesture) || !Array.isArray(s.notes) || !s.notes.length || s.notes.length > 16 ||
        ![...s.notes].every(pitch) || !finite(s.beats) || s.beats < .25 || s.beats > 32 ||
        typeof s.symbol !== 'string' || !s.symbol.trim() || s.symbol.length > 48) {
      throw new TypeError('Invalid practice step ' + (i + 1));
    }
    return { notes: [...s.notes], symbol: s.symbol, beats: s.beats, gesture: s.gesture };
  }) };
}

export { EventPlayer } from './player.js';
