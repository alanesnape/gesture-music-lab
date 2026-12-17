export const DEFAULT_CONTROLS = Object.freeze({
  volume: .75, cutoff: 14000, bend: 0, width: .85, pan: 0, delay: .12, reverb: .18
});

export function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

export function controlValue(name, value) {
  if (!Object.hasOwn(DEFAULT_CONTROLS, name) || !Number.isFinite(value)) return;
  if (name === 'cutoff') return clamp(value, 80, 18000);
  if (name === 'bend') return clamp(value, -12, 12);
  return clamp(value, name === 'pan' ? -1 : 0, 1);
}

// A short stereo room. Independent diffuse tails and staggered early
// reflections keep the direct sound centered when the sends are raised.
export function makeRoom(ctx) {
  const rate = ctx.sampleRate;
  const impulse = ctx.createBuffer(2, Math.round(rate * 1.6), rate);
  for (let side = 0; side < 2; side++) {
    const samples = impulse.getChannelData(side);
    let seed = .216 + side * .35;
    for (let i = Math.floor(rate * .025); i < samples.length; i++) {
      seed = (seed * 31.107 + .029) % 1;
      samples[i] = (seed - .5) * Math.exp(-4.6 * i / rate) * Math.sqrt(100 / rate);
    }
    samples[Math.floor(rate * (.011 + side * .004))] = .23;
    samples[Math.floor(rate * (.029 - side * .007))] = -.16;
  }
  return impulse;
}

export function outputStage(ctx) {
  const limiter = ctx.createWaveShaper();
  const curve = new Float32Array(4097);
  // Hard upper bound even when many voices enter the feedback return.
  for (let i = 0; i < curve.length; i++) curve[i] = .899 * Math.tanh(2.3 * (i / 2048 - 1));
  limiter.curve = curve;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  limiter.connect(analyser).connect(ctx.destination);
  return {limiter, analyser};
}

export class Mixer {
  constructor(ctx, room, output, controls) {
    this.ctx = ctx;
    this.input = ctx.createBiquadFilter();
    this.input.type = 'lowpass';
    this.input.Q.value = -3;
    const pan = ctx.createStereoPanner();
    const volume = ctx.createGain();
    const echo = ctx.createDelay(1);
    echo.delayTime.value = .285;
    const damping = ctx.createBiquadFilter();
    damping.frequency.value = 3800;
    damping.Q.value = -3;
    const feedback = ctx.createGain();
    feedback.gain.value = .33;
    const delayWet = ctx.createGain();
    const roomWet = ctx.createGain();
    const convolver = ctx.createConvolver();
    convolver.normalize = false;
    convolver.buffer = room;
    this.input.connect(pan).connect(volume);
    pan.connect(echo).connect(damping).connect(feedback).connect(echo);
    damping.connect(delayWet).connect(volume);
    pan.connect(convolver).connect(roomWet).connect(volume);
    volume.connect(output);
    this.bend = ctx.createConstantSource();
    this.width = ctx.createConstantSource();
    this.nodes = [this.input, pan, echo, damping, feedback, delayWet,
      convolver, roomWet, volume, this.bend, this.width];
    this.params = {volume: volume.gain, pan: pan.pan, cutoff: this.input.frequency,
      delay: delayWet.gain, reverb: roomWet.gain, bend: this.bend.offset, width: this.width.offset};
    for (const [key, value] of Object.entries(controls)) this.control(key, value);
    this.bend.start();
    this.width.start();
  }

  control(name, value, at) {
    if (name === 'bend') value *= 100;
    if (name === 'cutoff') value = Math.min(value, this.ctx.sampleRate * .46);
    const param = this.params[name];
    if (at === undefined) param.value = value;
    else param.setTargetAtTime(value, at, .012);
  }

  dispose() {
    this.bend.stop();
    this.width.stop();
    for (const node of this.nodes) node.disconnect();
  }
}
