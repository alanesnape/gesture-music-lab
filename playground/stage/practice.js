import { GhostGuide } from '../../src/engine/ghost/index.js';
import { parseProgression } from '../../src/engine/music/index.js';
import { $, segment, text } from './display.js';

const names = { pinch: 'Pinch', fist: 'Fist', openPalm: 'Open palm' };
const defaultSteps = parseProgression('Cmaj7 Em7 Am7 Fmaj7', { octave: 3 });
const mixed = ['pinch','fist','openPalm','pinch'];

export function createPractice({ enable, clock, rebuild, clearHands }) {
  let mode = 'Guided', imported, lesson, guide;
  function configure() {
    const exercise = $('lesson').value;
    lesson = exercise === 'imported' ? imported : {
      bpm: 90, steps: defaultSteps.map((step, i) =>
        ({ ...step, gesture: exercise === 'poses' ? mixed[i] : 'pinch' })),
    };
    guide = new GhostGuide({
      ...lesson, mode, selfPaced: $('timing').value === 'free', speed: Number($('speed').value),
      leftHanded: $('left').checked,
    });
    $('practice').hidden = mode === 'Freestyle';
    $('free').hidden = mode !== 'Freestyle';
    clearHands();
    rebuild(lesson.steps);
  }

  segment('modes', name => { mode = name; configure(); });
  $('timing').onchange = $('left').onchange = $('lesson').onchange = configure;
  $('speed').onchange = () => guide.setSpeed(Number($('speed').value), clock());
  $('restart').onclick = configure;
  $('start').onclick = async () => {
    if (!await enable()) return;
    const now = clock(), state = guide.snapshot(now);
    if (state.active) guide.pause(now);
    else if (state.paused) guide.resume(now);
    else guide.start(now);
  };
  function update(live, replaying) {
    const state = guide.snapshot(clock());
    const { step, next, index, match, active, paused, completed } = state;
    text('tempo', Math.round(state.bpm * state.speed) + ' BPM');
    text('start', active ? 'Pause practice' : paused ? 'Resume practice' : completed ? 'Practice again' : 'Start practice');
    text('goal', step.symbol);
    text('move', names[step.gesture]);
    text('next', next ? 'Next · ' + next.symbol + ' / ' + names[next.gesture] : 'Last step');
    text('step', (index + 1) + ' / ' + lesson.steps.length + ' · ' + state.hits + ' hits');
    if (completed) text('accuracy', 'Complete');
    else text('accuracy', !live ? 'Demo' : active ? Math.round(match * 100) + '% match' : state.handedness + ' hand');
    const phase = state.selfPaced ? state.progress : state.stepProgress;
    $('progress').firstElementChild.style.width = 100 * phase + '%';
    const side = state.handedness.toLowerCase();
    text('hint', !live && !completed ? 'Start the camera for live practice. Use your ' + side + ' hand to play.' :
      state.hint || 'Choose a chord with your other hand. Start practice when ready.');
    if (replaying) return { ...state, active: false };
    if (!guide.started && mode !== 'Freestyle') {
      return { ...state, active: true, beat: performance.now() / 1000 * state.bpm * state.speed / 60, selfPaced: true };
    }
    return state;
  }
  return {
    configure, update,
    load(data) {
      imported = data;
      if (!$('lesson').querySelector('[value=imported]')) $('lesson').add(new Option('From performance','imported'));
      $('lesson').value = 'imported';
      if (mode === 'Freestyle') $('modes').firstElementChild.click();
      else configure();
      $('view').scrollIntoView({ block: 'start' });
    },
    get guide() { return guide; },
    get bpm() { return guide.bpm * guide.speed; },
  };
}
