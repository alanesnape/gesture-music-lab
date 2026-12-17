import { VisualEngine, THEMES, createProjection } from '../../src/engine/visual/index.js';
import { drawGuide } from '../../src/engine/ghost/index.js';
import { syntheticHand } from '../gestures/synthetic.js';

export const $ = id => document.getElementById(id);
export function text(id, value) {
  if ($(id).textContent !== value) $(id).textContent = value;
}
export function duration(seconds) {
  const pad = v => String(Math.floor(v)).padStart(2, '0');
  return pad(seconds / 60) + ':' + pad(seconds % 60);
}
export function segment(id, change) {
  const parent = $(id);
  parent.onclick = event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    for (const sibling of parent.children) sibling.setAttribute('aria-pressed', String(sibling === button));
    change(button.dataset.value || button.textContent);
  };
}

export const sizes = { '16:9': [1280,720], '9:16': [720,1280], '1:1': [900,900] };

export function createDisplay() {
  const clean = document.createElement('canvas');
  const preview = new VisualEngine($('scene'));
  const renderer = new VisualEngine(clean);
  const guide = $('guide');
  const feed = $('feed');
  const meter = Array.from({ length: 12 }, (_, n) => {
    const led = document.createElement('i');
    led.style.height = 5 + n + 'px';
    $('meter').append(led);
    return led;
  });
  let theme = 'Aurora';
  for (const name of THEMES) {
    const button = document.createElement('button');
    const thumb = document.createElement('canvas');
    const sample = new VisualEngine(thumb);
    sample.resize(130, 56, 1.5);
    sample.render({ theme: name, time: 0, reducedMotion: true });
    sample.dispose();
    button.append(thumb, name);
    button.setAttribute('aria-pressed', String(name === theme));
    button.onclick = () => {
      theme = name;
      for (const child of $('themes').children) child.setAttribute('aria-pressed', String(child === button));
    };
    $('themes').append(button);
  }
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  $('reduce').checked = preference.matches;
  const motion = () => { $('reduce').checked = preference.matches; };
  preference.addEventListener('change', motion);

  function resize() {
    const ratio = Math.min(2.5, window.devicePixelRatio || 1);
    preview.resize($('view').clientWidth, $('view').clientHeight, ratio);
    guide.width = $('scene').width;
    guide.height = $('scene').height;
  }
  const observer = new ResizeObserver(resize);
  observer.observe($('view'));
  resize();

  // A separate canvas is the only input to captureStream. No UI, guide
  // or preview canvas is ever copied. Camera mode is a clean mirrored crop.
  function prepare(aspect) {
    renderer.resize(...sizes[aspect], 1);
    renderer.reset();
  }
  function cameraPicture() {
    const w = clean.width, h = clean.height, ctx = renderer.ctx;
    ctx.fillStyle = '#090b14';
    ctx.fillRect(0, 0, w, h);
    if (!feed.videoWidth || !feed.videoHeight || feed.readyState < 2) return;
    const factor = Math.max(w / feed.videoWidth, h / feed.videoHeight);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(-factor, factor);
    ctx.drawImage(feed, -feed.videoWidth / 2, -feed.videoHeight / 2);
    ctx.restore();
  }
  function draw({ time, beat, notes, level, hands, camera, recording, guideState, standby, replayTheme }) {
    const reducedMotion = $('reduce').checked;
    const frame = { time, theme: replayTheme || theme, hands, notes, level, beat, reducedMotion };
    if (recording === 'camera') cameraPicture();
    else if (recording === 'visualizer') renderer.render(frame);
    const demo = standby && !hands.length && guideState.mode === 'Guided';
    // This reference hand appears on the local monitor only.
    const idle = demo ? syntheticHand({
      x: guideState.leftHanded ? .31 : .69, y: .64, handedness: guideState.leftHanded ? 'Right' : 'Left',
      width: preview.width, height: preview.height, scale: Math.min(.18, .25 * preview.height / preview.width),
      rotation: guideState.leftHanded ? .12 : -.12,
    }) : null;
    preview.render({ ...frame, video: camera ? feed : null,
      hands: demo ? [{ ...idle, center: idle.landmarks[9], id: 'demo', pinchStrength: 0, gestures: { openPalm: true } }] : hands });
    drawGuide(guide, guideState, { reducedMotion, mirror: true });
    for (const [i, led] of meter.entries()) led.classList.toggle('on', level > .002 + i * .018);
  }
  return {
    clean, prepare, draw, get theme() { return theme; },
    // Project to the camera crop before judging the correction arrow.
    // Keep unmirrored axes here. The overlay performs the final reflection.
    project(hands) {
      const w = preview.width, h = preview.height;
      const project = createProjection(w, h, false, feed);
      return hands.map(hand => {
        const point = project(hand.center);
        return { ...hand, center: { x: point.x / w, y: point.y / h } };
      });
    },
    reset() { preview.reset(); renderer.reset(); },
    dispose() {
      preference.removeEventListener('change', motion);
      observer.disconnect();
      preview.dispose();
      renderer.dispose();
    },
  };
}
