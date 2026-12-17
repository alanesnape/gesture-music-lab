import { GestureMapper, MAPPING_PRESETS, GESTURE_SOURCES, CONTINUOUS_SOURCES, CONTROL_TARGETS } from '../../src/engine/mapping/index.js';
import { el, fill } from './panel.js';

const names = {
  trigger: 'Play chord', select: 'Select chord', volume: 'Volume', cutoff: 'Cutoff',
  bend: 'Pitch bend', width: 'Stereo width', pan: 'Pan', dynamics: 'Dynamics',
  delay: 'Delay', reverb: 'Reverb', pinch: 'Pinch', openPalm: 'Open palm',
  fist: 'Fist', height: 'Height', x: 'Horizontal', pinchDistance: 'Pinch gap',
  wristRotation: 'Wrist roll', speed: 'Speed', fingerCount: 'Fingers', fingerPattern: 'Finger pattern', distance: 'Hand distance',
};
const options = keys => keys.map(key => [key, names[key]]);
const describe = route => route.hand + ' · ' + names[route.source];

export function mappingEditor(send, live) {
  const dialog = el('mapping'), target = el('target'), signal = el('signal');
  const profile = el('profile'), learn = el('learn'), feedback = el('learn-status');
  const mapper = new GestureMapper({ send, onLearn(route) {
    sync();
    feedback.textContent = describe(route) + ' now controls ' + names[route.target] + '.';
  } });
  fill(profile, Object.keys(MAPPING_PRESETS));
  fill(target, options(['trigger', 'select', ...CONTROL_TARGETS]));

  function fields() {
    const discrete = GESTURE_SOURCES.includes(signal.value);
    const patterns = signal.value === 'fingerPattern';
    el('zoneLabel').hidden = el('invertLabel').hidden = discrete || patterns;
    el('timeLabel').hidden = discrete;
    el('patternsLabel').hidden = !patterns;
    el('slotLabel').hidden = !((discrete || patterns) && target.value === 'select');
    el('sensitivityLabel').hidden = (discrete || patterns) && target.value === 'select';
    el('side').disabled = signal.value === 'distance';
  }

  function cancel(message = '') {
    mapper.cancelLearn();
    learn.textContent = 'Gesture Learn';
    feedback.textContent = message;
  }

  function loadRoute() {
    cancel();
    const current = mapper.routes.find(r => r.target === target.value);
    const choices = target.value === 'trigger' ? GESTURE_SOURCES : target.value === 'select'
      ? ['fingerPattern', ...CONTINUOUS_SOURCES, ...GESTURE_SOURCES] : CONTINUOUS_SOURCES;
    fill(signal, options(choices));
    signal.value = current?.source ?? (target.value === 'select' ? 'fingerCount' : choices[0]);
    el('side').value = current?.hand === 'Left' ? 'Left' : 'Right';
    el('sensitivity').value = current?.sensitivity ?? 1;
    el('zone').value = current?.deadZone ?? .03;
    el('smooth').value = current?.smoothingMs ?? 60;
    el('slot').value = (current?.index ?? 0) + 1;
    el('patterns').value = Object.entries(current?.patterns ?? { '01000': 0, '00100': 1, '01100': 2, '11111': 3 })
      .map(([shape, slot]) => shape + '=' + (slot + 1)).join(' ');
    el('invert').checked = !!current?.invert;
    fields();
  }

  function sync() {
    const rows = mapper.routes;
    el('list').replaceChildren();
    for (const route of rows) {
      const row = document.createElement('div');
      const link = document.createElement('button'), remove = document.createElement('button');
      const label = document.createElement('span');
      label.textContent = names[route.target];
      link.textContent = describe(route);
      link.append(label);
      link.onclick = () => { target.value = route.target; loadRoute(); };
      remove.textContent = '×';
      remove.setAttribute('aria-label', 'Remove ' + names[route.target]);
      remove.onclick = () => {
        mapper.setRoutes(rows.filter(r => r !== route));
        sync();
      };
      row.append(link, remove);
      el('list').append(row);
    }
    const trigger = rows.find(r => r.target === 'trigger');
    const select = rows.find(r => r.target === 'select');
    el('hint').textContent = (trigger ? describe(trigger) + ' to play. ' : 'No trigger assigned. ') +
      (select ? describe(select) + ' to select. ' : '') + 'Camera frames stay on this device.';
    loadRoute();
  }

  function settings() {
    const patterns = {};
    if (signal.value === 'fingerPattern') {
      for (const pair of el('patterns').value.trim().split(/\s+/).filter(Boolean)) {
        const match = /^([01]{5})=(\d+)$/.exec(pair);
        if (!match || Object.hasOwn(patterns, match[1])) throw Error('Use unique shapes like 01000=1 00100=2.');
        patterns[match[1]] = Number(match[2]) - 1;
      }
    }
    return {
      patterns: Object.keys(patterns).length ? patterns : undefined,
      hand: el('side').value, sensitivity: el('sensitivity').valueAsNumber,
      deadZone: el('zone').valueAsNumber, smoothingMs: el('smooth').valueAsNumber,
      invert: el('invert').checked, index: el('slot').valueAsNumber - 1,
    };
  }
  el('edit').onclick = () => { sync(); dialog.showModal(); };
  el('close').onclick = () => dialog.close();
  dialog.onclose = () => cancel();
  profile.onchange = el('restore').onclick = () => { mapper.setPreset(profile.value); sync(); };
  target.onchange = loadRoute;
  signal.onchange = () => { cancel(); fields(); };
  el('route').onsubmit = event => {
    event.preventDefault();
    try {
      mapper.setRoutes([...mapper.routes.filter(r => r.target !== target.value),
        { ...settings(), target: target.value, source: signal.value }]);
      sync();
      feedback.textContent = 'Mapping updated.';
    } catch (error) { cancel(error.message); }
  };
  learn.onclick = () => {
    if (mapper.learning) return cancel();
    if (!live()) return cancel('Start the camera first, then open Mappings and choose Gesture Learn.');
    try {
      // Let the performer demonstrate the signal. A two-hand distance needs both hands.
      const config = settings();
      if (signal.value === 'distance') Object.assign(config, { source: 'distance', hand: 'Both' });
      if (signal.value === 'fingerPattern') config.source = 'fingerPattern';
      mapper.learn(target.value, config);
      learn.textContent = 'Cancel learn';
      feedback.textContent = config.hand === 'Both' ? 'Move your palms apart.' :
        target.value === 'trigger' ? 'Make a new gesture with your ' + config.hand.toLowerCase() + ' hand.' :
        target.value === 'select' ? 'Change your finger count.' : 'Move one control clearly, keeping other movements small.';
    } catch (error) { cancel(error.message); }
  };
  sync();
  return {
    active: () => dialog.open,
    handle(event) {
      // Editing is silent. The camera can still teach one mapping at a time.
      if (!dialog.open || mapper.learning || event.phase === 'end' || event.phase === 'lost' || event.type === 'reset') {
        mapper.handle(event);
      }
      if (event.type === 'reset') cancel();
    },
    reset() { mapper.reset(); cancel(); },
  };
}
