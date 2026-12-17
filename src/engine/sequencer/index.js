// The interval only refills the queue. All timestamps and playback position
// are derived from the same audio clock, in seconds.
const EPSILON = 1e-9;
let nextRun = 0;

function bounded(value, name, low, high) {
  if (!Number.isFinite(value) || value < low || value > high) {
    throw new RangeError(`${name} must be between ${low} and ${high}`);
  }
  return value;
}

function prepare(steps) {
  if (!Array.isArray(steps) || !steps.length) throw new TypeError('Expected a nonempty step array');
  let total = 0;
  const entries = Array.from(steps, (step, index) => {
    const label = `Step ${index + 1}`;
    if (!Array.isArray(step?.notes)) throw new TypeError(`${label} needs an array of MIDI notes`);
    const notes = Array.from(step.notes, n => {
      if (!Number.isInteger(n) || n < 0 || n > 127) throw new RangeError(`${label} has invalid MIDI note`);
      return n;
    });
    const beats = bounded(step.beats, `${label} beats`, 1 / 64, 1e6);
    const velocity = bounded(step.velocity ?? 0.72, `${label} velocity`, 0, 1);
    const pan = step.pan === undefined ? undefined : bounded(step.pan, `${label} pan`, -1, 1);
    const start = total;
    total += beats;
    return { notes, beats, start, velocity, pan };
  });
  return { entries, total };
}

export class Sequencer {
  #clock;
  #send;
  #release;
  #startTimer;
  #cancelTimer;
  #intervalMs;
  #lookahead;
  #bpm;
  #score = null;
  #timer;
  #loop;
  #run;
  #nextBeat;
  #committed;
  #segments;
  #held = [];
  #disposed = false;

  constructor({
    clock, send, release, bpm = 100, lookahead = 0.1, intervalMs = 25,
    setInterval = globalThis.setInterval.bind(globalThis),
    clearInterval = globalThis.clearInterval.bind(globalThis),
  }) {
    for (const [name, fn] of Object.entries({ clock, send, release, setInterval, clearInterval })) {
      if (typeof fn !== 'function') throw new TypeError(`${name} must be a function`);
    }
    this.#clock = clock;
    this.#send = send;
    this.#release = release;
    this.#startTimer = setInterval;
    this.#cancelTimer = clearInterval;
    this.#lookahead = bounded(lookahead, 'Lookahead seconds', 0.001, 2);
    this.#intervalMs = bounded(intervalMs, 'Interval milliseconds', 1, 1000 * lookahead);
    this.#bpm = bounded(bpm, 'BPM', 20, 400);
  }

  get bpm() { return this.#bpm; }
  get playing() { return this.position !== null; }
  get position() {
    if (!this.#score) return null;
    return this.#locate(this.#beatAt(this.#clock()));
  }

  play(steps, { loop = true } = {}) {
    if (this.#disposed) throw new Error('Sequencer is disposed');
    if (typeof loop !== 'boolean') throw new TypeError('loop must be a boolean');
    const score = prepare(steps);
    this.stop();
    this.#score = score;
    this.#loop = loop;
    this.#run = ++nextRun;
    this.#nextBeat = 0;
    this.#committed = this.#clock();
    this.#segments = [{ at: this.#committed, beat: 0, bpm: this.#bpm }];
    try {
      this.#timer = this.#startTimer(() => this.#pump(), this.#intervalMs);
      this.#pump();
    } catch (error) {
      this.stop();
      throw error;
    }
  }

  stop() {
    if (!this.#score) return;
    this.#finish();
    // The receiver owns any future events already inside the audio graph.
    this.#release('sequence', this.#clock());
  }

  dispose() {
    this.stop();
    this.#disposed = true;
  }

  setBpm(bpm) {
    bounded(bpm, 'BPM', 20, 400);
    if (bpm === this.#bpm) return;
    this.#bpm = bpm;
    if (!this.#score) return;
    // Preserve the phase through the last edge handed to the receiver.
    // A held note whose end is still unqueued follows the new tempo.
    const now = this.#clock();
    const at = Math.max(now, this.#committed);
    const beat = this.#beatAt(at);
    if (this.#segments.at(-1).at === at) this.#segments.pop();
    this.#segments.push({ at, beat, bpm });
    this.#pump();
  }

  #beatAt(seconds) {
    const s = this.#segments.findLast(segment => segment.at <= seconds);
    return s.beat + (seconds - s.at) * s.bpm / 60;
  }

  #timeAt(beat) {
    const s = this.#segments.findLast(segment => segment.beat <= beat);
    return s.at + (beat - s.beat) * 60 / s.bpm;
  }

  #locate(absoluteBeat) {
    const { entries, total } = this.#score;
    const cycle = Math.floor((absoluteBeat + EPSILON) / total);
    if (!this.#loop && cycle > 0) return null;
    const offset = absoluteBeat - cycle * total;
    let lo = 0;
    let hi = entries.length;
    while (lo + 1 < hi) {
      const middle = Math.floor((lo + hi) / 2);
      if (entries[middle].start <= offset + EPSILON) lo = middle;
      else hi = middle;
    }
    const step = entries[lo];
    return { index: lo, beat: Math.max(0, offset - step.start), beats: step.beats, cycle };
  }

  #pump() {
    if (!this.#score) return;
    try {
      const now = this.#clock();
      while (this.#segments.length > 1 && this.#segments[1].at <= now) this.#segments.shift();
      const beat = this.#beatAt(now);
      if (!this.#loop && beat + EPSILON >= this.#score.total) {
        if (this.#held.length) this.#edge(null, now);
        this.#finish();
        return;
      }
      // A sleeping tab may miss entire loops. Jump straight into the current
      // chord without replaying expired attacks or moving the downbeat.
      this.#nextBeat = Math.max(this.#nextBeat, beat);
      const limit = this.#beatAt(now + this.#lookahead);
      while (this.#nextBeat <= limit + EPSILON) {
        const point = this.#locate(this.#nextBeat);
        const at = Math.max(now, this.#timeAt(this.#nextBeat));
        this.#edge(point, at);
        if (!point) {
          this.#nextBeat = Infinity;
          return;
        }
        const { entries, total } = this.#score;
        this.#nextBeat = point.cycle * total + (entries[point.index + 1]?.start ?? total);
      }
    } catch (error) {
      this.stop();
      throw error;
    }
  }

  #edge(point, at) {
    this.#committed = at;
    const source = 'sequence';
    for (const id of this.#held) this.#send({ type: 'noteOff', id, source, at });
    this.#held = [];
    if (!point) return;
    const { notes, velocity, pan: override } = this.#score.entries[point.index];
    notes.forEach((note, voice) => {
      const pan = override ?? (notes.length === 1 ? 0 : 2 * voice / (notes.length - 1) - 1);
      const id = `sequence-${this.#run}-${point.cycle}-${point.index}-${voice}`;
      this.#held.push(id);
      this.#send({ type: 'noteOn', id, source, note, velocity, pan, at });
    });
  }

  #finish() {
    this.#score = null;
    this.#segments = [];
    this.#held = [];
    this.#cancelTimer(this.#timer);
  }
}
