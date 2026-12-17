import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONTROLS, InstrumentAudio, PRESETS } from '../../src/engine/audio/index.js';
import { controlValue, makeRoom } from '../../src/engine/audio/mixer.js';
import { frequency, levelAt } from '../../src/engine/audio/voice.js';

test('no live audio before a user gesture, no lingering notes after disposal', async () => {
  const audio = new InstrumentAudio();
  assert.equal(audio.context, null);
  assert.equal(audio.analyser, null);
  assert.equal(audio.activeVoices, 0);
  assert.equal(audio.currentTime, 0);
  assert.equal(audio.preset, 'Soft Piano');
  assert.equal(audio.dispatch({ type:'noteOn', id:'k', source:'hand', note:60 }), false);
  assert.equal(audio.dispatch({ type:'control', name:'volume', value:.25 }), true);
  assert.equal(audio.setPreset('unknown'), false);
  assert.equal(audio.setPreset('Warm Synth'), true);
  assert.equal(audio.preset, 'Warm Synth');
  audio.releaseSource('hand');
  audio.panic();
  await audio.dispose();
  await audio.dispose();
  await assert.rejects(audio.start(), /disposed/);
});

test('eleven distinct, bounded synth configurations with positive attack and release', () => {
  assert.deepEqual(Object.keys(PRESETS), [
    'Soft Piano', 'Warm Synth', 'Bright Synth', 'Dream Pad', 'Deep Cello', 'Nylon Guitar',
    'Retro Synth', 'Electric Piano', 'Ambient Bells', 'Plucked Strings', 'Sub Bass'
  ]);
  for (const { adsr: [a, d, s, r], layers } of Object.values(PRESETS)) {
    assert.ok(a > 0 && d > 0 && s >= 0 && s <= 1 && r > 0);
    assert.ok(layers.length > 0 && layers.length <= 4);
    assert.ok(Object.isFrozen(layers));
  }
});

test('all controls have safe limits and reject invalid values', () => {
  for (const [name, value] of Object.entries(DEFAULT_CONTROLS)) {
    const [min, max] = ({cutoff:[80,18000], bend:[-12,12], pan:[-1,1]})[name] ?? [0,1];
    assert.equal(controlValue(name, value), value);
    assert.equal(controlValue(name, -1e6), min);
    assert.equal(controlValue(name, 1e6), max);
    assert.equal(controlValue(name, NaN), undefined);
  }
  assert.equal(controlValue('__proto__', 1), undefined);
});

test('pitch and future ADSR values are calculated against the audio clock', () => {
  assert.equal(frequency(69), 440);
  assert.equal(frequency(57), 220);
  const points = [[1, 0], [2, 1], [4, .5]];
  assert.deepEqual([0, 1, 1.25, 2, 3, 4, 7].map(t => levelAt(points, t)), [0, 0, .25, 1, .75, .5, .5]);
});

test('generated stereo room has a quiet onset, decorrelated sides and fading returns', () => {
  const impulse = makeRoom({
    sampleRate: 44100,
    createBuffer: (count, n) => {
      const channels = Array.from({length:count}, () => new Float32Array(n));
      return {getChannelData: i => channels[i]};
    }
  });
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);
  assert.equal(left.length, 70560);
  assert.ok(left.slice(0, 441).every(x => x === 0));
  assert.ok(left[485] > .2 && right[485] === 0);
  const energy = a => a.reduce((sum, x) => sum + x*x, 0);
  assert.ok(energy(left.slice(-4410)) < energy(left.slice(4410, 8820)) * .001);
});
