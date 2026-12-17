// Gesture Music Lab, adapted from Gesture Synth by Eric Wei. See ../LICENSE.

const videoEl = document.querySelector("#webcam");
const canvasEl = document.querySelector("#overlay");
const ctx = canvasEl.getContext("2d");
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
let sounding = false;
document.addEventListener("gesturelab:pitches", ({ detail }) => { sounding = detail.notes.length > 0; });

function drawEnergy(ctx, volume, voicing, tilt, roman) {
  if (!voicing) return;
  const width = ctx.canvas.width;
  const centerY = ctx.canvas.height - 56;
  const chaos = (tilt + 1) / 2;
  const phase = performance.now() * .004;
  const colors = {
    I: "232,161,61", II: "210,50,120", III: "180,40,150", IV: "240,210,40",
    V: "245,120,30", VI: "230,40,40", VII: "100,200,250"
  };
  const color = colors[roman?.toUpperCase()] || "150,150,150";
  const brightness = roman ? (roman === roman.toUpperCase() ? 1 : .7) : .3;
  ctx.save();
  ctx.shadowBlur = 10 + volume * 20;
  ctx.shadowColor = `rgba(${color},${.5 * brightness})`;
  ctx.strokeStyle = `rgba(${color},${brightness})`;
  ctx.lineCap = "round";
  // One ribbon per voicing finger. Wrist height sets width and lateral tilt adds jitter.
  for (let line = 0; line < voicing; line++) {
    const baseline = centerY + (line - (voicing - 1) / 2) * 12;
    ctx.beginPath();
    for (let x = 0; x <= width; x += 10) {
      const wave = Math.sin(x * .005 + phase + line * .5) * 20;
      const jitter = (Math.random() - .5) * chaos * 25 * Math.sin(x * (.05 + chaos * .15) + phase);
      const y = baseline + wave + jitter;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineWidth = Math.max(1, 1 + volume * 8 - line * .5);
    ctx.stroke();
  }
  ctx.restore();
}

// The full camera frame and its normalized landmarks share this centered rectangle.
function fitCameraFrame(sourceWidth, sourceHeight, canvasWidth, canvasHeight) {
  if (!sourceWidth || !sourceHeight) return null;
  const scale = Math.min(canvasWidth / sourceWidth, canvasHeight / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return { x: (canvasWidth - width) / 2, y: (canvasHeight - height) / 2, width, height };
}

function projectHand(landmarks, frame) {
  if (!landmarks?.length || !frame) return null;
  return landmarks.map(point => ({
    x: frame.x + (1 - point.x) * frame.width,
    y: frame.y + point.y * frame.height
  }));
}

const CHORD_LIGHT_HUES = {
  I: 36,
  II: 326,
  III: 294,
  IV: 55,
  V: 22,
  VI: 2,
  VII: 190
};

// Stamps are local to the drawing layer. Reuse the soft light around each
// star instead of asking the browser to blur 64–190 shapes on every frame.
const starHalos = new Map();
function starHalo(hue) {
  if (starHalos.has(hue)) return starHalos.get(hue);
  const tile = document.createElement("canvas");
  tile.width = tile.height = 80;
  const light = tile.getContext("2d");
  const fade = light.createRadialGradient(40,40,0,40,40,40);
  for (let i=0; i<=12; i++) {
    const radius = i/12;
    fade.addColorStop(radius, `hsla(${hue+18},100%,68%,${Math.exp(-8*radius*radius)})`);
  }
  light.fillStyle=fade;
  light.fillRect(0,0,80,80);
  starHalos.set(hue,tile);
  return tile;
}

class OpticalParticleField {
  constructor(canvas) {
    this.canvas = canvas;
    this.particles = [];
    this.pulses = [];
    this.lastChord = null;
    this.lastTime = performance.now();
  }

  resize() {
    const area = this.canvas.width * this.canvas.height;
    const maximum = motionPreference.matches ? 72 : 190;
    const desired = Math.max(64, Math.min(maximum, Math.round(area / 7500)));

    while (this.particles.length < desired) {
      this.particles.push(this.makeParticle(true));
    }
    if (this.particles.length > desired) this.particles.length = desired;
  }

  makeParticle(randomPosition = false) {
    const edge = Math.floor(Math.random() * 4);
    let x = Math.random() * this.canvas.width;
    let y = Math.random() * this.canvas.height;

    if (!randomPosition) {
      if (edge === 0) x = -12;
      if (edge === 1) x = this.canvas.width + 12;
      if (edge === 2) y = -12;
      if (edge === 3) y = this.canvas.height + 12;
    }

    return {
      x,
      y,
      vx: (Math.random() - 0.5) * 0.45,
      vy: (Math.random() - 0.5) * 0.45,
      size: 0.6 + Math.random() * 1.8,
      alpha: 0.2 + Math.random() * 0.7,
      phase: Math.random() * Math.PI * 2
    };
  }

  drawAtRest(ctx) {
    this.lastChord = null;
    this.pulses.length = 0;
    ctx.fillStyle = "#87827a";
    for (const point of this.particles) {
      ctx.globalAlpha = point.alpha * .5;
      ctx.fillRect(point.x, point.y, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  chordHue(chord) {
    return CHORD_LIGHT_HUES[chord?.toUpperCase()] ?? 36;
  }

  drawRibbons(ctx, time, hue, volume, tilt) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";

    for (let ribbon = 0; ribbon < 3; ribbon++) {
      const phase = time * (0.00022 + ribbon * 0.000035) + ribbon * 2.1;
      const centerY = this.canvas.height * (0.3 + ribbon * 0.2);
      const bend = Math.sin(phase) * this.canvas.height * (0.08 + volume * 0.05);
      const direction = tilt * this.canvas.width * 0.12;
      const gradient = ctx.createLinearGradient(0, centerY, this.canvas.width, centerY + bend);
      gradient.addColorStop(0, `hsla(${hue + ribbon * 12}, 90%, 60%, 0)`);
      gradient.addColorStop(0.48, `hsla(${hue + ribbon * 12}, 95%, 72%, ${0.035 + volume * 0.065})`);
      gradient.addColorStop(1, `hsla(${hue + 55}, 90%, 62%, 0)`);

      ctx.beginPath();
      ctx.moveTo(-40, centerY + Math.sin(phase) * 50);
      ctx.bezierCurveTo(
        this.canvas.width * 0.3 + direction,
        centerY - 130 - bend,
        this.canvas.width * 0.7 + direction,
        centerY + 130 + bend,
        this.canvas.width + 40,
        centerY - Math.cos(phase) * 70
      );
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 1 + volume * 2.4;
      ctx.shadowBlur = 18 + volume * 28;
      ctx.shadowColor = `hsla(${hue}, 100%, 68%, 0.5)`;
      ctx.stroke();
    }

    ctx.restore();
  }

  drawPulse(ctx, pulse, hue) {
    ctx.beginPath();
    ctx.arc(pulse.x, pulse.y, pulse.radius, 0, Math.PI * 2);
    ctx.strokeStyle = `hsla(${hue}, 100%, 72%, ${pulse.alpha})`;
    ctx.lineWidth = 1.2 + pulse.alpha * 3;
    ctx.shadowBlur = 22;
    ctx.shadowColor = `hsl(${hue}, 100%, 68%)`;
    ctx.stroke();
  }

  render(ctx, state, timestamp) {
    this.resize();
    const dt = Math.min(2, Math.max(0.35, (timestamp - this.lastTime) / 16.67));
    this.lastTime = timestamp;

    const hue = this.chordHue(state.chord);
    const volume = Math.max(0, Math.min(1, state.volume || 0));
    const tilt = Math.max(-1, Math.min(1, state.tilt || 0));
    const leftPoint = state.left?.[8];
    const rightPoint = state.right?.[8];
    // Keep chord color and the live hand contours while removing independent motion.
    if (motionPreference.matches) {
      this.pulses.length = 0;
      this.lastChord = state.chord;
      this.drawRibbons(ctx, 0, hue, volume, tilt);
      for (const particle of this.particles) {
        ctx.fillStyle = `hsla(${hue}, 75%, 76%, ${particle.alpha * 0.55})`;
        ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
      }
      return;
    }
    const attractors = [
      leftPoint && { ...leftPoint, role: "source" },
      rightPoint && { ...rightPoint, role: "shaper" }
    ].filter(Boolean);

    if (state.chord && state.chord !== this.lastChord) {
      const origin = attractors.length
        ? attractors.reduce((sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }), { x: 0, y: 0 })
        : { x: this.canvas.width / 2, y: this.canvas.height / 2 };
      origin.x /= Math.max(1, attractors.length);
      origin.y /= Math.max(1, attractors.length);
      this.pulses.push({ x: origin.x, y: origin.y, radius: 8, alpha: 0.9 });
    }
    this.lastChord = state.chord;

    this.drawRibbons(ctx, timestamp, hue, volume, tilt);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";

    const glow = starHalo(hue);
    const blur = 8 + volume * 18;
    const extent = 2 * blur;
    const damping = Math.pow(0.982, dt);
    const maxSpeed = 1.3 + volume * 3.8;
    for (let index = 0; index < this.particles.length; index++) {
      const particle = this.particles[index];
      const flowAngle =
        Math.sin(particle.y * 0.006 + timestamp * 0.00035 + particle.phase) * 1.8 +
        Math.cos(particle.x * 0.004 - timestamp * 0.00022);
      const idleEnergy = 0.012 + volume * 0.035;
      particle.vx += Math.cos(flowAngle) * idleEnergy * dt;
      particle.vy += Math.sin(flowAngle) * idleEnergy * dt;

      attractors.forEach((point) => {
        const dx = point.x - particle.x;
        const dy = point.y - particle.y;
        const distance = Math.max(24, Math.hypot(dx, dy));
        const radius = point.role === "source" ? 300 : 250;
        if (distance >= radius) return;

        const influence = 1 - distance / radius;
        const swirlDirection = point.role === "source" ? 1 : (tilt >= 0 ? -1 : 1);
        const energy = (0.035 + volume * 0.085) * influence * dt;
        particle.vx += (dx / distance) * energy;
        particle.vy += (dy / distance) * energy;
        particle.vx += (-dy / distance) * energy * swirlDirection * (1.4 + state.qualityIndex * 0.18);
        particle.vy += (dx / distance) * energy * swirlDirection * (1.4 + state.qualityIndex * 0.18);

        if (index % 9 === 0 && distance < 150) {
          ctx.beginPath();
          ctx.moveTo(point.x, point.y);
          ctx.lineTo(particle.x, particle.y);
          ctx.strokeStyle = `hsla(${hue + (point.role === "shaper" ? 38 : 0)}, 100%, 72%, ${0.03 + influence * 0.12})`;
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
      });

      particle.vx *= damping;
      particle.vy *= damping;
      const speed = Math.hypot(particle.vx, particle.vy);
      if (speed > maxSpeed) {
        particle.vx = (particle.vx / speed) * maxSpeed;
        particle.vy = (particle.vy / speed) * maxSpeed;
      }

      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;

      const margin = 28;
      if (particle.x < -margin) particle.x = this.canvas.width + margin;
      if (particle.x > this.canvas.width + margin) particle.x = -margin;
      if (particle.y < -margin) particle.y = this.canvas.height + margin;
      if (particle.y > this.canvas.height + margin) particle.y = -margin;

      const shimmer = 0.72 + Math.sin(timestamp * 0.002 + particle.phase) * 0.28;
      const size = Math.max(0.5, particle.size * (0.8 + volume * 0.9) * shimmer);
      const alpha = particle.alpha * (0.28 + volume * 0.5);
      // A tiny disc blurred with sigma=blur/2 spreads its light over a
      // Gaussian with peak alpha * disc area / (2*pi*sigma^2).
      ctx.globalAlpha = alpha * 2 * size * size / (blur * blur);
      ctx.drawImage(glow,particle.x-extent,particle.y-extent,2*extent,2*extent);
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, size, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${hue + (index % 5) * 7}, 95%, 72%, ${alpha})`;
      ctx.fill();
    }

    ctx.shadowBlur = blur;
    ctx.shadowColor = `hsl(${hue + 18}, 100%, 68%)`;
    attractors.forEach((point, index) => {
      const radius = 32 + volume * 68 + state.qualityIndex * 5;
      const halo = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius);
      halo.addColorStop(0, `hsla(${hue + index * 38}, 100%, 78%, ${0.16 + volume * 0.18})`);
      halo.addColorStop(0.35, `hsla(${hue + index * 38}, 100%, 62%, ${0.08 + volume * 0.1})`);
      halo.addColorStop(1, `hsla(${hue}, 100%, 55%, 0)`);
      ctx.fillStyle = halo;
      ctx.fillRect(point.x - radius, point.y - radius, radius * 2, radius * 2);
    });

    this.pulses = this.pulses.filter((pulse) => {
      pulse.radius += (3.4 + volume * 5.5) * dt;
      pulse.alpha *= Math.pow(0.955, dt);
      this.drawPulse(ctx, pulse, hue);
      return pulse.alpha > 0.025 && pulse.radius < Math.max(this.canvas.width, this.canvas.height);
    });

    ctx.restore();
  }
}

const opticalParticleField = new OpticalParticleField(canvasEl);

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [17, 0]
];

const PALM_OUTLINE = [0, 1, 2, 5, 9, 13, 17];

function drawHandContour(ctx, points, hue, energy, hueShift = 0) {
  if (!points) return;

  const activeHue = hue + hueShift;
  const glowStrength = 0.38 + energy * 0.55;

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.beginPath();
  PALM_OUTLINE.forEach((pointIndex, index) => {
    const point = points[pointIndex];
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
  const palmGlow = ctx.createRadialGradient(
    points[9].x,
    points[9].y,
    0,
    points[9].x,
    points[9].y,
    115 + energy * 55
  );
  palmGlow.addColorStop(0, `hsla(${activeHue}, 100%, 72%, ${0.11 + energy * 0.1})`);
  palmGlow.addColorStop(0.55, `hsla(${activeHue + 28}, 100%, 58%, 0.045)`);
  palmGlow.addColorStop(1, `hsla(${activeHue}, 100%, 52%, 0)`);
  ctx.fillStyle = palmGlow;
  ctx.fill();

  ctx.beginPath();
  HAND_CONNECTIONS.forEach(([from, to]) => {
    ctx.moveTo(points[from].x, points[from].y);
    ctx.lineTo(points[to].x, points[to].y);
  });
  ctx.strokeStyle = `hsla(${activeHue}, 100%, 62%, ${0.085 + energy * 0.08})`;
  ctx.lineWidth = 13 + energy * 5;
  ctx.shadowBlur = 30 + energy * 30;
  ctx.shadowColor = `hsl(${activeHue}, 100%, 62%)`;
  ctx.stroke();

  ctx.strokeStyle = `hsla(${activeHue + 8}, 100%, 84%, ${0.58 + glowStrength * 0.3})`;
  ctx.lineWidth = 1.4 + energy * 1.6;
  ctx.shadowBlur = 13 + energy * 18;
  ctx.stroke();

  [4, 8, 12, 16, 20].forEach((tipIndex) => {
    const tip = points[tipIndex];
    const tipRadius = 3.2 + energy * 5;
    const tipGlow = ctx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, tipRadius * 4);
    tipGlow.addColorStop(0, `hsla(${activeHue + 20}, 100%, 92%, ${0.9 * glowStrength})`);
    tipGlow.addColorStop(0.25, `hsla(${activeHue}, 100%, 66%, ${0.5 * glowStrength})`);
    tipGlow.addColorStop(1, `hsla(${activeHue}, 100%, 55%, 0)`);
    ctx.fillStyle = tipGlow;
    ctx.fillRect(tip.x - tipRadius * 4, tip.y - tipRadius * 4, tipRadius * 8, tipRadius * 8);
  });

  ctx.restore();
}

function drawTrackingLine(ctx, points, ink) {
  if (!points) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const [from, to] of HAND_CONNECTIONS) {
    ctx.moveTo(points[from].x, points[from].y);
    ctx.lineTo(points[to].x, points[to].y);
  }
  // A dark edge keeps the tracked joints readable over both light and dark video.
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(17,17,17,.76)";
  ctx.stroke();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = ink;
  for (const index of [4, 8, 12, 16, 20]) {
    const { x, y } = points[index];
    ctx.beginPath();
    ctx.arc(x, y, 2.7, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}

function drawFrame(displayMode, canvasWidth, canvasHeight, frame) {
  ctx.fillStyle = "#111111";
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  if (displayMode === "camera" && videoEl.readyState >= 2 && frame) {
    ctx.save();
    ctx.translate(frame.x + frame.width, frame.y);
    ctx.scale(-1, 1);
    ctx.drawImage(videoEl, 0, 0, frame.width, frame.height);
    ctx.restore();
  }
}

export function resizeView() {
  const width = Math.max(1, Math.round(canvasEl.clientWidth));
  const height = Math.max(1, Math.round(canvasEl.clientHeight));
  if (width !== canvasEl.width || height !== canvasEl.height) {
    canvasEl.width = width;
    canvasEl.height = height;
  }
  opticalParticleField.resize();
}

export function renderView(displayMode, left, right, volume, tilt, chord, qualityIndex, timestamp) {
  const frame = fitCameraFrame(videoEl.videoWidth, videoEl.videoHeight, canvasEl.width, canvasEl.height);
  const leftPoints = projectHand(left, frame);
  const rightPoints = projectHand(right, frame);
  drawFrame(displayMode, canvasEl.width, canvasEl.height, frame);
  if (displayMode === "starfield" && sounding) {
    opticalParticleField.render(ctx, { left: leftPoints, right: rightPoints, volume, tilt, chord, qualityIndex }, timestamp);
    const hue = opticalParticleField.chordHue(chord);
    drawHandContour(ctx, leftPoints, hue, volume, 0);
    drawHandContour(ctx, rightPoints, hue, volume, 38);
    if (!motionPreference.matches) drawEnergy(ctx, volume, qualityIndex, tilt, chord);
    return;
  }
  if (displayMode === "starfield") opticalParticleField.drawAtRest(ctx);
  drawTrackingLine(ctx, leftPoints, "#f3efe6");
  drawTrackingLine(ctx, rightPoints, "#d8d0c3");
}
