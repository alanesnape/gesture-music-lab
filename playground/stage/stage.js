import { InstrumentAudio, PRESETS } from '../../src/engine/audio/index.js';
import { PerformanceRecorder } from '../../src/engine/recording/index.js';
import { TakeBuilder, EventPlayer, retime } from '../../src/engine/performance/index.js';
import { $, text, segment, duration, createDisplay } from './display.js';
import { createLive } from './live.js';
import { createPractice } from './practice.js';
import { library } from './library.js';

const display = createDisplay();
const audio = new InstrumentAudio();
const clock = () => audio.currentTime;
const player = new EventPlayer(audio, { onEnd: replayEnded });
let recorder, builder, recording, starting, stopping, disposed, opening;
let aspect = '16:9', format = 'visualizer', mode = null, origin = 0, challenge, renderJob;
let meterData, lastDraw = -Infinity, command = 0, bannerTimer;
const live = createLive({
  audio, enable, notify, practice: () => challenge, log: () => builder,
  project: hands => format === 'camera' ? display.project(hands) : hands,
  blocked: () => player.playing || !!renderJob || !!stopping || !!starting,
  interrupted() {
    challenge.guide.pause(clock());
    if (mode === 'camera') stopRecording();
  },
});
challenge = createPractice({ enable, clock, rebuild: live.rebuild, clearHands: live.silence });
challenge.configure();
const takes = library({
  notify, stopAudio: panic,
  onTemplate(template) {
    panic();
    challenge.load(template);
    notify('Practice loaded. A new matching camera gesture advances each target.');
  },
});

function notify(message) {
  clearTimeout(bannerTimer);
  $('notice').hidden = !message;
  text('notice', message);
  if (message) bannerTimer = setTimeout(() => { $('notice').hidden = true; }, 8000);
}
async function enable() {
  if (disposed || document.hidden) return false;
  takes.pause();
  if (audio.context?.state === 'running' && audio.analyser) return true;
  try {
    opening ??= audio.start();
    await opening;
    return !disposed && !document.hidden && audio.context?.state === 'running';
  } catch {
    notify('Audio could not start. Check browser permissions and try again.');
    return false;
  } finally { opening = null; }
}
function panic() {
  command++;
  if (renderJob || starting) stopRecording();
  player.stop();
  live.silence();
  audio.panic();
  display.reset();
  text('replay', 'Replay');
  lock();
}
$('panic').onclick = () => { takes.pause(); panic(); };
window.addEventListener('keydown', event => { if (event.code === 'Escape') $('panic').click(); });
for (const name of Object.keys(PRESETS)) $('sound').add(new Option(name));
$('sound').onchange = () => {
  audio.setPreset($('sound').value);
  $('arrangement').value = 'selected';
};
$('themes').addEventListener('click', () => { $('arrangement').value = 'selected'; });
$('rate').innerHTML = $('speed').innerHTML;
segment('formats', value => {
  format = value;
  $('format-row').hidden = format === 'audio';
  updateAspect();
});
segment('ratios', value => { aspect = value; updateAspect(); });
function updateAspect() {
  const show = renderJob || format !== 'audio';
  $('view').classList.toggle('square', show && aspect === '1:1');
  $('view').classList.toggle('tall', show && aspect === '9:16');
  display.reset();
}

function lock() {
  const busy = !!(starting || stopping || recording);
  const replay = !!(player.playing || renderJob);
  for (const el of document.querySelectorAll('#formats button,#ratios button,#mic,#details,#library,#rate,#arrangement,#retake,#render,#use,#import,#lesson,#speed,#timing')) {
    el.disabled = busy || replay;
  }
  for (const el of document.querySelectorAll('#themes button,#sound,#camera,#start,#restart,#left,#modes button')) {
    el.disabled = replay || (busy && el.id === 'camera' && mode === 'camera');
  }
  $('record').disabled = !!stopping || (!busy && replay);
  $('record').classList.toggle('live', busy);
  $('clock').classList.toggle('live', busy);
  $('replay').disabled = busy;
  if (takes.current) {
    const empty = !takes.current.events.music.some(e => e.type === 'noteOn');
    $('use').disabled = busy || replay || empty;
    $('template').disabled = empty;
  }
  $('preview').controls = !busy && !replay;
  $('record').querySelector('span').textContent = stopping ? 'Finishing…' :
    starting ? 'Cancel' : recording ? renderJob ? 'Stop render' : 'Stop recording' : 'Record take';
  text('mic-state', !renderJob && $('mic').checked ? recording ? 'Recording' : 'On request' : 'Off');
}
$('mic').onchange = lock;
const levels = () => ({ musicGain: Number($('musicGain').value), micGain: Number($('micGain').value) });
$('musicGain').oninput = $('micGain').oninput = () => recorder?.setLevels(levels());

function idle() {
  starting = stopping = recording = renderJob = builder = mode = null;
  updateAspect();
  lock();
}
function failed(error) {
  player.stop();
  idle();
  notify('Could not finish recording. ' + error.message);
}
function complete(result) {
  if (disposed) return;
  player.stop();
  const events = renderJob || builder?.finish(result.startedAt + result.duration);
  const ratio = mode === 'audio' ? '' : aspect;
  if (renderJob && result.duration + .03 < events.duration) {
    // Do not attach a full-length performance to a truncated video.
    notify('Render interrupted. The original take is still in My takes.');
    idle();
    return;
  }
  idle();
  if (!events) return;
  takes.add(result, events, ratio);
  if (result.reason !== 'user') notify('Capture was interrupted. Review the available recording.');
}

async function begin(rebuild = null) {
  if (recording || stopping || starting || player.playing) return;
  mode = rebuild ? 'visualizer' : format;
  if (mode === 'camera' && (!live.camera || $('feed').readyState < 2)) {
    notify('Start the camera first. Only camera video includes your image.');
    mode = null;
    return;
  }
  const turn = ++command;
  starting = true;
  renderJob = rebuild;
  notify('');
  updateAspect();
  lock();
  try {
    const ready = await enable();
    if (command !== turn) return;
    if (!ready) return idle();
    live.silence();
    audio.panic();
    if (rebuild) challenge.guide.pause(clock());
    display.prepare(aspect);
    if (mode !== 'audio') draw();
    recorder ??= new PerformanceRecorder({
      context: audio.context, output: audio.analyser, canvas: display.clean,
      onStop: complete, onError: failed,
    });
    const start = await recorder.start({
      mode, microphone: !rebuild && $('mic').checked, ...levels(),
    });
    if (!starting || turn !== command || disposed) return;
    origin = start;
    recording = true;
    starting = false;
    if (rebuild) player.play(rebuild, start);
    else builder = new TakeBuilder({
      startedAt: start, bpm: challenge.bpm, theme: display.theme,
      instrument: audio.preset, details: $('details').checked,
    });
    lock();
  } catch (error) {
    if (turn !== command) return;
    if (recorder?.state === 'recording') await recorder.stop().catch(() => {});
    idle();
    if (error.name !== 'AbortError') notify('Recording unavailable. ' + error.message);
  }
}
async function stopRecording() {
  if (stopping || (!starting && !recording)) return;
  command++;
  const cancelled = starting;
  stopping = true;
  lock();
  try {
    const result = await recorder?.stop();
    if (!result && cancelled) idle();
  } catch (error) { if (stopping) failed(error); }
}
$('record').onclick = () => (starting || recording ? stopRecording() : begin());
$('retake').onclick = () => {
  $('review').hidden = true;
  $('view').scrollIntoView({ block: 'start' });
  begin();
};
function arrangement() {
  const replace = $('arrangement').value === 'selected';
  return retime(takes.current.events, Number($('rate').value), {
    instrument: replace ? $('sound').value : undefined, theme: replace ? display.theme : undefined,
    details: $('details').checked && takes.current.events.details,
  });
}
function replayEnded() {
  if (renderJob) stopRecording();
  text('replay', 'Replay');
  lock();
}
$('replay').onclick = async () => {
  if (player.playing) return panic();
  const turn = ++command;
  if (!await enable() || turn !== command) return;
  live.silence();
  audio.panic();
  display.reset();
  challenge.guide.pause(clock());
  player.play(arrangement());
  text('replay', 'Stop replay');
  $('view').scrollIntoView({ block: 'start' });
  lock();
};
$('render').onclick = () => {
  $('view').scrollIntoView({ block: 'start' });
  begin(arrangement());
};

function volume() {
  if (!audio.analyser) return 0;
  meterData ??= new Float32Array(audio.analyser.fftSize);
  audio.analyser.getFloatTimeDomainData(meterData);
  let sum = 0;
  for (const sample of meterData) sum += sample * sample;
  return Math.sqrt(sum / meterData.length);
}

function draw() {
  const now = audio.context ? clock() : performance.now() / 1000;
  const replay = player.snapshot();
  const guideState = challenge.update(live.camera, !!replay);
  const notes = replay?.notes ?? live.notes;
  const camera = !replay && live.camera && format === 'camera';
  const elapsed = Math.max(0, now - origin);
  builder?.scene(display.theme, now);
  const beat = replay?.beat ?? (guideState.active && challenge.guide.started ? guideState.beat :
    (recording ? elapsed : now) * challenge.bpm / 60);
  display.draw({
    time: now, beat, guideState, notes, hands: replay?.hands ?? live.hands,
    replayTheme: replay?.theme ?? renderJob?.theme,
    level: volume(), camera, recording: mode, standby: !replay && !live.camera && !recording,
  });
  text('clock', duration(recording ? elapsed : replay?.time ?? 0));
  text('input', replay ? renderJob ? 'Rendering' : 'Event replay' :
    live.camera ? camera ? 'Camera' : 'Hand tracking' : 'Simulated hands');
  $('input').classList.toggle('live', live.camera && !replay);
  text('note', notes.length ? [...new Set(notes.map(n => n.symbol))].join(' · ') : replay ? 'Replaying' : 'Ready to play');
  live.paint();
}
function tick(time) {
  if (disposed) return;
  requestAnimationFrame(tick);
  if (time - lastDraw < (recording ? 28 : 16) || document.hidden) return;
  lastDraw = time;
  draw();
}
requestAnimationFrame(tick);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  challenge.guide.pause(clock());
  takes.pause();
  stopRecording();
  panic();
});
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  disposed = true;
  recorder?.dispose();
  player.stop();
  live.dispose();
  takes.dispose();
  display.dispose();
  audio.dispose();
});
