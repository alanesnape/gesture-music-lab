// Audio scheduling uses a short lookahead. The monitor cursor only consumes
// events that have actually reached the audio clock, never scheduled notes.
let serial = 0;
export class EventPlayer {
  #audio;
  #run;
  #job;
  #notes = new Map();
  #hands = [];
  #schedule;
  #clear;
  #done;
  #replaying = false;

  constructor(audio, { schedule = globalThis.setInterval.bind(globalThis),
    clear = globalThis.clearInterval.bind(globalThis), onEnd = () => {} } = {}) {
    this.#audio = audio;
    this.#schedule = schedule;
    this.#clear = clear;
    this.#done = onEnd;
  }

  get playing() { return this.#replaying; }

  play(take, start = this.#audio.currentTime) {
    this.stop();
    if (take?.version !== 1 || !Number.isFinite(take.duration) || take.duration <= 0 || !Number.isFinite(start)) {
      throw new RangeError('Empty or invalid performance.');
    }
    const source = 'replay/' + ++serial;
    const ends = new Map();
    for (const e of take.music) if (e.type === 'noteOff') ends.set(e.id, e.time);
    this.#run = { take, start, source, ends, music: 0, gestures: 0, output: 0, controls: 0, scene: 0 };
    this.#replaying = true;
    try {
      this.#job = this.#schedule(() => this.tick(), 20);
      this.tick();
    } catch (error) {
      this.stop();
      throw error;
    }
  }

  tick() {
    if (!this.playing) return;
    const run = this.#run, { take, source, start, ends } = run;
    const now = this.#audio.currentTime - start;
    if (now >= take.duration) {
      this.stop();
      this.#done();
      return;
    }
    const events = take.music;
    while (events[run.output]?.time <= now + .085) {
      const event = events[run.output++];
      if (event.type === 'control') continue;
      if (event.type === 'noteOn' && ends.get(event.id) <= now) continue;
      this.#audio.dispatch({ type: event.type, id: source + '/' + event.id, source,
        at: start + event.time, note: event.note, velocity: event.velocity,
        pan: event.pan, preset: event.instrument });
    }
    // Never leave future global automation behind after a cancelled replay.
    while (events[run.controls]?.time <= now) {
      const e = events[run.controls++];
      if (e.type === 'control') this.#audio.dispatch({ type: e.type, name: e.name, value: e.value });
    }
  }

  snapshot() {
    if (!this.playing) return null;
    const run = this.#run, { take, start } = run;
    const time = Math.min(take.duration, this.#audio.currentTime - start);
    while (take.music[run.music]?.time <= time) {
      const e = take.music[run.music++];
      if (e.type === 'noteOn') this.#notes.set(e.id, { ...e, at: start + e.time });
      else if (e.type === 'noteOff') this.#notes.delete(e.id);
    }
    while (take.gestures[run.gestures]?.time <= time) {
      const e = take.gestures[run.gestures++];
      if (e.type === 'frame') this.#hands = e.hands;
      if (e.type === 'reset') this.#hands = [];
      if (e.phase === 'lost') this.#hands = this.#hands.filter(hand => hand.id !== e.id);
    }
    while (take.scenes?.[run.scene + 1]?.time <= time) run.scene++;
    const theme = take.scenes?.[run.scene]?.theme ?? take.theme;
    return { time, theme, beat: time * take.bpm / 60, notes: [...this.#notes.values()], hands: this.#hands };
  }

  stop() {
    if (!this.playing) return;
    this.#replaying = false;
    this.#clear(this.#job);
    this.#audio.releaseSource(this.#run.source);
    this.#run = null;
    this.#notes.clear();
    this.#hands = [];
  }
}
