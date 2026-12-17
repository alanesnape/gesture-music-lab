import { InstrumentAudio, PRESETS, MAX_VOICES } from '../../src/engine/audio/index.js';

const rate = 32000;
const rounded = x => Math.round(1e6 * x) / 1e6;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function slice(buffer, start, end, ch = 0) {
  return buffer.getChannelData(ch).subarray(Math.floor(start * rate), Math.floor(end * rate));
}

function rms(...window) {
  const values = slice(...window);
  return Math.sqrt(values.reduce((sum, x) => sum + x * x, 0) / values.length);
}

function pitch(buf, start, end, ch) {
  const samples = slice(buf, start, end, ch);
  let count = 0;
  for (let i = 1; i < samples.length; i++) if (samples[i - 1] <= 0 && samples[i] > 0) count++;
  return count * rate / samples.length;
}

async function render(duration, score, settings = {}) {
  const context = new OfflineAudioContext(2, Math.ceil(rate * duration), rate);
  const audio = new InstrumentAudio({context});
  const control = (name, value, at) => audio.dispatch({type:'control', name, value, at});
  for (const [name, value] of Object.entries({delay:0, reverb:0, ...settings})) control(name, value);
  await audio.start();
  const on = (id, at, options = {}) => audio.dispatch({
    type:'noteOn', id, at, source:'keys', note:69, velocity:.9, ...options
  });
  const off = (id, at) => audio.dispatch({type:'noteOff', id, at, source:'keys'});
  try {
    const during = score({audio, context, control, on, off});
    const rendered = context.startRendering();
    if (during) await during;
    const buffer = await rendered;
    for (let i = 0; i < 2; i++) {
      check(buffer.getChannelData(i).every(x => Number.isFinite(x) && Math.abs(x) <= .9),
        'Limiter exceeded or nonfinite audio');
    }
    return buffer;
  } finally {
    await audio.dispose();
  }
}

export async function runOfflineTests() {
  const levels = {};
  for (const preset of Object.keys(PRESETS)) {
    const buffer = await render(.85, ({on, off}) => {
      check(on('tone', .05, {preset}) && off('tone', .65), 'Scheduled gate rejected');
    });
    const level = rms(buffer, .11, .61);
    check(level > .005 && rms(buffer, 0, .048) < .00001, 'Invalid onset or silence for ' + preset);
    levels[preset] = rounded(level);
  }

  const chord = await render(.6, ({audio, on}) => {
    for (let i = 0; i < MAX_VOICES * 2; i++) on('stack' + i, 0, {velocity:1});
    check(audio.activeVoices === MAX_VOICES, 'Voice cap failed');
    audio.releaseSource('keys', .25);
  }, {volume:1});
  const peak = chord.getChannelData(0).reduce((p, x) => Math.max(p, Math.abs(x)), 0);
  check(peak >= .79 && rms(chord, .32, .59) < .00001, 'Unexpected stacked chord level or tail');

  const released = await render(.9, ({audio, on, off}) => {
    on('held', .025);
    off('held', .76);
    on('future', .32);
    off('future', .75);
    on('other', .54, {source:'hand'});
    audio.releaseSource('keys', .18);
  });
  check(rms(released, .05, .16) > .01 && rms(released, .25, .53) < .00001 &&
    rms(released, .58, .8) > .01, 'Transport cancellation or source isolation failed');

  // Retrigger in the middle of a waveform, including an attack interrupted
  // after 4 ms. Inspect PCM around each edge, independent of the renderer UI.
  const edges = [.024, .028, .173, .314];
  const transitions = await render(.8, ({on, off}) => {
    for (let i = 0; i < edges.length - 1; i++) {
      on('edge' + i, edges[i], {note: 45 + i, preset: 'Soft Piano'});
      off('edge' + i, edges[i + 1]);
    }
  });
  let maxJump = 0;
  for (const time of edges) {
    const samples = slice(transitions, time - .002, time + .002);
    for (let i = 1; i < samples.length; i++) maxJump = Math.max(maxJump, Math.abs(samples[i] - samples[i - 1]));
  }
  check(maxJump < .04 && rms(transitions, .05, .12) > .01, 'Discontinuous note transition ' + maxJump);

  const early = await render(1.65, ({on, off}) => {
    on('short', .025, {preset:'Dream Pad'});
    off('short', .12);
  });
  check(rms(early, .045, .08) < rms(early, .09, .12) &&
    rms(early, .09, .12) > rms(early, .35, .39) &&
    rms(early, 1.59, 1.64) < .00001, 'Early release damaged the attack or release envelope');

  const moving = await render(1.15, ({on, control}) => {
    on('tone', .02, {preset:'Electric Piano', pan:1});
    control('bend', 12, .43);
    control('pan', -1, .7);
    control('cutoff', 80, .89);
  }, {width:1});
  const pitches = [pitch(moving, .28, .4, 1), pitch(moving, .56, .68, 1)];
  check(Math.abs(pitches[0] - 440) < 10 && Math.abs(pitches[1] - 880) < 10, 'Bend failed ' + pitches);
  check(rms(moving, .25, .4) < .0001 && rms(moving, .8, .89) > .01 &&
    rms(moving, .8, .89, 1) < .0001 && rms(moving, 1, 1.1) < .001, 'Pan or cutoff failed');

  const dynamics = await render(.86, ({audio, on, control}) => {
    on('soft', .025, {pan:-1, velocity:.16});
    audio.releaseSource('keys', .21);
    on('strong', .325, {pan:-1, velocity:.95});
    control('width', 1, .51);
    control('volume', 0, .65);
  }, {width:0});
  const strong = rms(dynamics, .36, .46);
  check(strong > 3 * rms(dynamics, .06, .16) &&
    Math.abs(strong - rms(dynamics, .36, .46, 1)) < .00001 &&
    rms(dynamics, .61, .65, 1) < .0001 && rms(dynamics, .61, .65) > .01 &&
    rms(dynamics, .79, .85) < .00001, 'Velocity, width or volume automation failed');

  const wet = await render(.95, async ({audio, context, on}) => {
    on('wet', .02);
    audio.releaseSource('keys', .09);
    on('queued', .64);
    const analyser = audio.analyser;
    await context.suspend(.46);
    audio.panic();
    check(!audio.activeVoices && audio.analyser === analyser, 'Panic retained voices or replaced analyser');
    on('restart', .8);
    await context.resume();
  }, {delay:.85, reverb:.75});
  const room = rms(wet, .14, .28);
  const echo = rms(wet, .31, .37);
  const silence = rms(wet, .49, .79);
  check(room > .0001 && echo > room && silence < .00001 && rms(wet, .83, .93) > .01,
    'Effects, panic or restart failed ' + [room, echo, silence]);

  return {levels, peak:rounded(peak), maxJump:rounded(maxJump), pitches:pitches.map(rounded),
    room:rounded(room), echo:rounded(echo), afterPanic:rounded(silence)};
}
