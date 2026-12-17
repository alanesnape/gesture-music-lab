export const el = id => document.getElementById(id);
export function fill(select, options) {
  select.replaceChildren(...options.map(item => Array.isArray(item)
    ? new Option(item[1], item[0]) : new Option(item, item)));
}

const pct = v => Math.round(100 * v) + '%';
const mix = [
  ['volume', 'Volume', pct], ['cutoff', 'Cutoff', v => v < 1000 ? Math.round(v) + ' Hz' : (v / 1000).toFixed(1) + 'k'],
  ['width', 'Width', pct], ['pan', 'Pan', v => Math.abs(v) < 0.01 ? 'Center' : (v < 0 ? 'L ' : 'R ') + Math.round(Math.abs(v) * 100)],
  ['delay', 'Delay', pct], ['reverb', 'Reverb', pct],
];

export function mixer(defaults, control) {
  const updates = {};
  for (const [key, title, format] of mix) {
    const toUnit = v => key === 'pan' ? (v + 1) / 2 : key === 'cutoff' ? Math.log(v / 80) / Math.log(225) : v;
    const toValue = v => key === 'pan' ? v * 2 - 1 : key === 'cutoff' ? 80 * Math.pow(225, v) : v;
    const item = document.createElement('label');
    item.className = 'mix';
    item.innerHTML = '<span class="dial"><input type="range" min="0" max="1000" step="1"></span><span></span><output class="mix-value"></output>';
    item.children[1].textContent = title;
    const dial = item.firstElementChild, input = dial.firstElementChild;
    input.setAttribute('aria-label', title);
    input.title = 'Drag vertically or use arrow keys. Double click to reset.';
    let origin;
    const update = value => {
      const unit = Math.max(0, Math.min(1, toUnit(value)));
      input.value = Math.round(1000 * unit);
      dial.style.setProperty('--arc', 270 * unit + 'deg');
      input.setAttribute('aria-valuetext', format(value));
      item.lastElementChild.textContent = format(value);
    };
    updates[key] = update;
    input.oninput = () => control(key, toValue(input.valueAsNumber / 1000));
    input.ondblclick = () => control(key, defaults[key]);
    input.onpointerdown = e => {
      if (e.button !== 0) return;
      e.preventDefault();
      input.focus({ preventScroll: true });
      input.setPointerCapture(e.pointerId);
      origin = { value: input.valueAsNumber / 1000, x: e.clientX, y: e.clientY };
    };
    input.onpointermove = e => {
      if (!origin || !input.hasPointerCapture(e.pointerId)) return;
      const v = origin.value + (origin.y - e.clientY + e.clientX - origin.x) / 160;
      control(key, toValue(Math.min(1, Math.max(0, v))));
    };
    input.onlostpointercapture = () => { origin = null; };
    update(defaults[key]);
    el('mix').append(item);
  }
  return (key, value) => updates[key]?.(value);
}

function canvas2d(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const dpr = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

// Decorative contours respond to the local output level. No capture or storage.
let samples, level = 0;
export function contours(analyser, preset, time) {
  const { ctx, w, h } = canvas2d(el('wave'));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let amp = 0;
  if (analyser && !reduce) {
    if (samples?.length !== analyser.fftSize) samples = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(samples);
    for (const x of samples) amp += x * x;
    amp = Math.min(1, Math.sqrt(amp / samples.length) * 8);
  }
  level = Math.max(level * .91, amp);
  const phase = preset * 0.71 + (reduce ? 0 : time / 2100);
  const stroke = ctx.createLinearGradient(w * .25, 0, w, 0);
  stroke.addColorStop(0, '#75edbe00');
  stroke.addColorStop(.35, '#69e6bc52');
  stroke.addColorStop(.66, '#8ef2c8cd');
  stroke.addColorStop(1, '#cffcca60');
  ctx.lineWidth = .9;
  ctx.strokeStyle = stroke;
  for (let j = 0; j < 29; j++) {
    const v = j / 28 - .5;
    ctx.beginPath();
    for (let i = 0; i <= 130; i++) {
      const u = i / 130;
      const y = Math.sin(8.7 * u + phase + v * 2) * (.21 + v * .16) +
        .09 * Math.sin(13 * u - phase - 2 * v);
      ctx.lineTo(w * (.23 + .77 * u), h * (.5 + v * .41 + (1 + level * .55) * y));
    }
    ctx.stroke();
  }
}

export function handView(frame, live) {
  const { ctx, w, h } = canvas2d(el('hands'));
  const video = el('video');
  const width = frame?.width || video.videoWidth || 640;
  const height = frame?.height || video.videoHeight || 480;
  const scale = Math.min(w / width, h / height);
  const x = (w - width * scale) / 2, y = (h - height * scale) / 2;
  if (live && video.readyState >= 2) {
    ctx.save();
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.globalAlpha = .7;
    ctx.drawImage(video, x, y, width * scale, height * scale);
    ctx.restore();
  }
  for (const hand of frame?.hands ?? []) {
    const color = hand.handedness === 'Left' ? '#8ae4c5' : '#ffbb89';
    const pts = hand.landmarks.map(p => [x + (1 - p.x) * width * scale, y + p.y * height * scale]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    for (const path of [[0,1,2,3,4],[0,5,9,13,17,0],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]]) {
      ctx.beginPath();
      for (const index of path) ctx.lineTo(...pts[index]);
      ctx.stroke();
    }
    for (let i = 0; i < pts.length; i++) {
      ctx.fillStyle = i && i % 4 === 0 ? '#fff' : color;
      ctx.beginPath();
      ctx.arc(...pts[i], i % 4 ? 2.4 : 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (hand.gestures.pinch) {
      ctx.beginPath();
      ctx.arc(...pts[4], 10, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
