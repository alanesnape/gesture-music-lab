// Only this adapter imports the camera/landmark layer. Loading the instrument
// does not initialize any model, device, storage or audio context.
import { GestureStream } from '../../src/engine/events/index.js';
import { syntheticHand } from '../gestures/synthetic.js';
import { bindHold } from './inputs.js';
import { el, handView } from './panel.js';

const size = { width: 640, height: 480 };
const sample = pinch => syntheticHand({ ...size, handedness: 'Right', x: .66, y: .68,
  scale: .255, rotation: .18, pinch, world: true });

export function gestureInput({ enable, notify, editor }) {
  const demo = el('demo'), camera = el('camera');
  const simulator = new GestureStream({ source: 'simulator' });
  let frame, mode = 'idle', pressing, since, timer, request = 0;
  const consume = event => {
    if (event.type === 'frame') frame = event;
    if (event.type === 'reset') frame = null;
    editor.handle(event);
  };
  simulator.subscribe(consume);
  let engine;
  const cameraOptions = {
    video: el('video'), onState({ state, reason }) {
      mode = state;
      const fallback = ['stopped','idle','error'].includes(mode);
      if (state === 'error') {
        const detail = reason === 'model-unavailable' ? 'Run npm ci and npm run model.' : 'Check camera access.';
        notify('Camera unavailable (' + reason + '). ' + detail + ' Keyboard and touch are still on.');
      }
      frame = null;
      editor.reset();
      camera.querySelector('span').textContent = fallback ? 'Start camera' :
        state === 'paused' ? 'Resume camera' : 'Stop camera';
      demo.hidden = !fallback;
      el('input').textContent = fallback ? 'Simulation' : state === 'running' ? 'Live · mirrored' : state;
      el('detail').textContent = fallback ? 'Right hand' : '';
    },
  };

  function cancelDemo() {
    if (!pressing) return;
    pressing = null;
    clearInterval(timer);
    demo.classList.remove('active');
    simulator.reset('released');
    editor.reset();
  }
  function simulate() {
    const now = performance.now();
    // Observe a stable open hand, then close. Every trigger must traverse
    // GestureStream, the same edge detector that handles real camera input.
    const pinch = Math.max(0, Math.min(1, (now - since - 70) / 75));
    simulator.push({ timestamp: now, ...size, hands: [sample(pinch)] });
  }
  bindHold(demo, async id => {
    if (pressing || demo.hidden) return;
    pressing = id;
    demo.classList.add('active');
    if (!await enable()) return cancelDemo();
    if (id !== pressing || demo.hidden) return;
    since = performance.now();
    simulate();
    timer = setInterval(simulate, 24);
  }, id => { if (pressing === id) cancelDemo(); });
  camera.onclick = async () => {
    const turn = ++request;
    cancelDemo();
    if (['running','loading','requesting'].includes(mode)) return engine.stop();
    notify('');
    if (!await enable() || turn !== request) return;
    try {
      if (!engine) {
        const { createGestureEngine } = await import('../../src/engine/index.js');
        if (turn !== request || document.hidden) return;
        engine = createGestureEngine(cameraOptions);
        engine.subscribe(consume);
      }
      if (mode === 'paused') await engine.resume();
      else await engine.start();
    } catch {
      engine?.stop();
      notify('Camera module unavailable. You can still play with touch, keyboard or MIDI.');
    }
  };

  const idle = { ...size, hands: [{ ...sample(0), gestures: {} }] };
  return {
    live: () => mode === 'running',
    paint() {
      handView(frame ?? (demo.hidden ? null : idle), mode === 'running');
      if (mode === 'running') {
        const visible = frame?.hands ?? [];
        const message = visible.length ? visible.map(h => h.handedness + ' ' + h.fingerCount).join(' · ') : 'Waiting for hands';
        if (el('detail').textContent !== message) el('detail').textContent = message;
      }
    },
    silence() {
      request++;
      cancelDemo();
      editor.reset();
    },
    cancelDemo,
    dispose() {
      cancelDemo();
      simulator.dispose();
      engine?.dispose();
    },
  };
}
