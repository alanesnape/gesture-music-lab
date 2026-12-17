import { DEFAULT_CONTROLS, clamp, controlValue, Mixer, makeRoom, outputStage } from './mixer.js';
import { PRESETS } from './presets.js';
import { Voice } from './voice.js';

export { DEFAULT_CONTROLS, PRESETS };
export const MAX_VOICES = 20;

export class InstrumentAudio {
  #ctx;
  #ownsContext;
  #bus;
  #room;
  #output;
  #disposed = false;
  #voices = new Map();
  #controls = { ...DEFAULT_CONTROLS };
  #preset = 'Soft Piano';

  constructor({context, preset} = {}) {
    this.#ctx = context ?? null;
    this.#ownsContext = !context;
    if (preset !== undefined) this.setPreset(preset);
  }

  get context() { return this.#ctx; }
  get currentTime() { return this.#ctx?.currentTime ?? 0; }
  get preset() { return this.#preset; }
  get analyser() { return this.#output?.analyser ?? null; }
  get activeVoices() {
    const now = this.currentTime;
    let count = 0;
    for (const v of this.#voices.values()) if (v.start <= now && now < v.end) count++;
    return count;
  }

  async start() {
    if (this.#disposed) throw new Error('This instrument has been disposed.');
    // Both context creation and resume must happen in the user gesture.
    this.#ctx ??= new AudioContext();
    const ctx = this.#ctx;
    if (ctx.state === 'closed') throw new Error('Audio context is closed.');
    if (ctx.state !== 'running' && !ctx.startRendering) await ctx.resume();
    if (this.#disposed) return this;
    this.#room ??= makeRoom(ctx);
    this.#output ??= outputStage(ctx);
    this.#bus ??= new Mixer(ctx, this.#room, this.#output.limiter, this.#controls);
    return this;
  }

  setPreset(name) {
    if (this.#disposed || !Object.hasOwn(PRESETS, name)) return false;
    this.#preset = name;
    return true;
  }

  dispatch(event) {
    if (this.#disposed || !event) return false;
    const {type, source, id, note, name, value, preset = this.preset, velocity = 1, pan = 0} = event;
    const now = this.currentTime;
    const at = Number.isFinite(event.at) ? Math.max(now, event.at) : now;
    if (type === 'control') {
      const normalized = controlValue(name, value);
      if (normalized === undefined) return false;
      // Panic restores the live knobs and discards future playback automation.
      if (!this.#bus || at === now) this.#controls[name] = normalized;
      this.#bus?.control(name, normalized, at);
      return true;
    }
    if (!this.#bus || typeof id !== 'string' || typeof source !== 'string') return false;
    if (type === 'noteOff') {
      const voice = this.#voices.get(id);
      if (!voice || voice.source !== source || at >= voice.releaseAt) return false;
      voice.stop(at);
      return true;
    }
    if (type !== 'noteOn' || !Number.isFinite(note) || note < 0 || note > 127 ||
        !Number.isFinite(velocity) || velocity <= 0 || !Number.isFinite(pan) ||
        !Object.hasOwn(PRESETS, preset) || this.#voices.has(id)) return false;
    const voice = new Voice(this.#ctx, this.#bus, PRESETS[preset],
      {id, source, at, note, velocity: Math.min(1, velocity), pan: clamp(pan, -1, 1)},
      () => this.#voices.delete(id));
    this.#voices.set(id, voice);
    this.#limitPolyphony(at, now);
    return true;
  }

  #limitPolyphony(at, now) {
    if (this.#voices.size <= MAX_VOICES) return;
    // Also check future starts. A live note can be inserted *before* notes
    // which are already scheduled by the transport.
    const relevant = [...this.#voices.values()].filter(v => v.end > at);
    if (relevant.length <= MAX_VOICES) return;
    const times = new Set([at, ...relevant.filter(v => v.start > at).map(v => v.start).sort((a,b) => a-b)]);
    for (const time of times) {
      const live = relevant.filter(v => v.start <= time && time < v.end);
      if (live.length <= MAX_VOICES) continue;
      // Prefer release tails, then the oldest note. A scheduled handoff
      // fades beforehand. A live handoff briefly overlaps for 8 ms.
      const candidates = live.filter(v => v.releaseAt <= time);
      const victim = (candidates.length ? candidates : live)
        .reduce((a, b) => a.start <= b.start ? a : b);
      const cut = Math.max(now, time - .008);
      victim.stop(cut, .008);
      victim.end = Math.min(victim.end, time);
    }
  }

  releaseSource(source, at = this.currentTime) {
    const time = Number.isFinite(at) ? Math.max(this.currentTime, at) : this.currentTime;
    for (const v of this.#voices.values()) {
      if (v.source === source) v.stop(time, .018);
    }
  }

  #silence() {
    for (const v of this.#voices.values()) {
      v.stop(this.currentTime, .001);
      v.disconnect();
    }
    this.#bus.dispose();
    this.#bus = null;
  }

  panic() {
    if (!this.#bus) return;
    // Disconnect the old wet returns immediately, including the delay loop.
    // Keep the analyser and destination connection stable for the renderer.
    this.#silence();
    this.#bus = new Mixer(this.#ctx, this.#room, this.#output.limiter, this.#controls);
  }

  async dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    if (this.#bus) this.#silence();
    this.#output?.limiter.disconnect();
    this.#output?.analyser.disconnect();
    this.#output = this.#room = null;
    if (this.#ownsContext && this.#ctx && this.#ctx.state !== 'closed') await this.#ctx.close();
    this.#ctx = null;
  }
}
