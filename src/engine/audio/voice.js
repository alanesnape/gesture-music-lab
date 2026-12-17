export function frequency(note) {
  return 440 * 2 ** ((note - 69) / 12);
}

// Keep the breakpoints ourselves. AudioParam.value is the render-time value,
// which can be quite different from the level at a scheduled release.
export function levelAt(points, time) {
  let [x, y] = points[0];
  if (time < x) return 0;
  for (const [next, level] of points.slice(1)) {
    if (time <= next) return y + (level - y) * (time - x) / (next - x);
    x = next;
    y = level;
  }
  return y;
}

export class Voice {
  constructor(ctx, bus, patch, {id, source, note, velocity, pan, at}, onEnd) {
    this.id = id;
    this.source = source;
    this.start = at;
    this.end = this.releaseAt = Infinity;
    this.bus = bus;
    this.onEnd = onEnd;
    this.nodes = [];
    this.oscillators = [];
    const [attack, decay, sustain, release] = patch.adsr;
    this.release = release;
    const pitch = frequency(note);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = -3;
    const limit = ctx.sampleRate * .45;
    const body = Math.min(limit, 170 + pitch * patch.body);
    filter.frequency.setValueAtTime(Math.min(limit, body + patch.brightness * velocity), at);
    filter.frequency.setTargetAtTime(body, at + attack, patch.sweep);

    const envelope = ctx.createGain();
    this.gain = envelope.gain;
    const peak = .235 * velocity;
    const top = at + attack;
    this.points = [[at, 0], [top, peak], [top + decay * .24, peak * (.44 + .56 * sustain)],
      [top + decay, peak * sustain]];
    this.gain.setValueAtTime(0, at);
    for (const [time, value] of this.points.slice(1)) this.gain.linearRampToValueAtTime(value, time);

    const panner = ctx.createStereoPanner();
    this.spread = ctx.createGain();
    this.spread.gain.value = pan;
    bus.width.connect(this.spread).connect(panner.pan);
    filter.connect(envelope).connect(panner).connect(bus.input);
    this.nodes.push(filter, envelope, panner, this.spread);
    for (const [wave, ratio, cents, strength, fade] of patch.layers) {
      if (pitch * ratio >= ctx.sampleRate / 2 && this.oscillators.length) continue;
      const osc = ctx.createOscillator();
      const layer = ctx.createGain();
      osc.type = wave;
      osc.frequency.value = Math.min(limit, pitch * ratio);
      osc.detune.value = cents;
      bus.bend.connect(osc.detune);
      layer.gain.setValueAtTime(strength, at);
      if (fade) layer.gain.setTargetAtTime(0, at + attack, fade);
      osc.connect(layer).connect(filter);
      this.nodes.push(osc, layer);
      this.oscillators.push(osc);
      osc.start(at);
    }
    this.oscillators[0].onended = () => this.disconnect();
  }

  stop(time, duration = this.release) {
    if (time >= this.end) return;
    const silent = time <= this.start;
    if (!silent && time + duration >= this.end && time >= this.releaseAt) return;
    const level = levelAt(this.points, time);
    const end = silent ? time : Math.min(this.end, time + duration);
    this.releaseAt = time;
    this.end = end;
    this.gain.cancelScheduledValues(time);
    this.points = this.points.filter(([t]) => t < time);
    // Restore the end of the truncated ramp to preserve its original slope.
    if (silent) this.gain.setValueAtTime(0, time);
    else this.gain.linearRampToValueAtTime(level, time);
    this.points.push([time, level]);
    if (!silent) {
      for (const [t, value] of [[time + (end - time) * .39, level * .17], [end, 0]]) {
        this.gain.linearRampToValueAtTime(value, t);
        this.points.push([t, value]);
      }
    }
    // A note canceled before its onset never needs to stay on the audio clock.
    const stopAt = silent ? this.bus.ctx.currentTime : end;
    for (const osc of this.oscillators) osc.stop(stopAt);
    if (silent) this.disconnect();
  }

  disconnect() {
    if (!this.onEnd) return;
    this.oscillators[0].onended = null;
    this.bus.width.disconnect(this.spread);
    for (const osc of this.oscillators) this.bus.bend.disconnect(osc.detune);
    for (const node of this.nodes) node.disconnect();
    this.onEnd();
    this.onEnd = null;
  }
}
