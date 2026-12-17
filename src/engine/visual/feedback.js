import { clamp, disc, halo, palettes, randomStream } from './scenes.js'

const TAU = 2 * Math.PI
const chains = [
  [0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20],
  [0, 5, 9, 13, 17, 0],
]
const tips = [4, 8, 12, 16, 20]
const finitePoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y)
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

function stroke(c, color, width, alpha) {
  c.lineWidth = width
  c.strokeStyle = color
  c.globalAlpha = alpha
  c.stroke()
}

function ring(c, x, y, r, color, width, alpha) {
  c.beginPath()
  c.arc(x, y, r, 0, TAU)
  stroke(c, color, width, alpha)
}

function trace(c, points, chain) {
  const start = points[chain[0]]
  c.moveTo(start.x, start.y)
  for (let i = 1; i < chain.length; i++) {
    const p = points[chain[i]]
    c.lineTo(p.x, p.y)
  }
}

function trail(c, history, index, time, unit, color) {
  if (!history.length) return
  const head = history.at(-1).points[index]
  for (let j = history.length - 1; j > 0; j--) {
    const from = history[j].points[index], to = history[j - 1].points[index]
    if (Math.hypot(head.x - to.x, head.y - to.y) < unit * 3) continue
    const fade = clamp(1 - (time - history[j - 1].time) / .42)
    c.beginPath()
    c.moveTo(from.x, from.y)
    c.lineTo(to.x, to.y)
    stroke(c, color, unit * 6 * fade, fade * .19)
    stroke(c, color, unit * 1.6 * fade, fade * .75)
  }
}

function skeleton(c, points, unit, color, ink) {
  const core = ink ? '#112f34' : '#f6ffff'
  const shade = ink ? '#f7f7eb' : '#06182a'
  c.beginPath()
  trace(c, points, chains.at(-1))
  c.globalAlpha = .1
  c.fillStyle = color
  c.fill()
  c.beginPath()
  for (const chain of chains) trace(c, points, chain)
  stroke(c, shade, unit * 5.2, .42)
  stroke(c, color, unit * 3.2, .9)
  stroke(c, core, unit * 1.26, .93)
  for (let j = 0; j < points.length; j++) {
    const { x, y } = points[j]
    if (tips.includes(j)) {
      halo(c, x, y, unit * 23, color, ink ? .32 : .86)
      ring(c, x, y, unit * 7.7, color, unit, .85)
      disc(c, x, y, unit * 4.4, core)
    } else {
      disc(c, x, y, unit * 3.16, shade, .86)
      ring(c, x, y, unit * 3.16, color, unit * 1.25, 1)
      disc(c, x, y, unit * 1.55, core)
    }
  }
}

export function prepareHands(frame, hands, project, previous) {
  const { time, unit, reducedMotion } = frame
  const next = new Map()
  for (const hand of hands.slice(0, 2)) {
    const { landmarks, center, gestures = {} } = hand
    const points = landmarks?.length === 21 && landmarks.every(finitePoint) ? landmarks.map(project) : null
    if (!points && !finitePoint(center)) continue
    const palm = finitePoint(center) ? project(center) : midpoint(points[0], points[9])
    const id = hand.id ?? hand.handedness
    const old = previous.get(id)
    const pose = gestures.fist ? 2 : gestures.pinch ? 1 : gestures.openPalm ? 3 : 0
    const anchor = pose === 1 && points ? midpoint(points[4], points[8]) : palm
    const onset = old?.pose === pose ? old.onset : time
    const history = old?.history ?? []
    const distance = old ? Math.hypot(palm.x - old.palm.x, palm.y - old.palm.y) : 0
    if (reducedMotion || !points || distance > unit * 90) history.length = 0
    if (points && !reducedMotion) {
      while (history.length && history[0].time < time - .42) history.shift()
      if (!history.length || time - history.at(-1).time >= 1 / 64) history.push({ points, time })
    }
    next.set(id, { pose, anchor, onset, history, palm, points })
  }
  return next
}

export function drawHands(c, frame, hands) {
  const { time, theme, unit, pulse, reducedMotion } = frame
  const ink = theme === 'Ink'
  c.save()
  c.lineJoin = c.lineCap = 'round'
  for (const { pose, anchor, onset, history, points } of hands.values()) {
    const color = palettes[theme][pose]
    for (const index of tips) trail(c, history, index, time, unit, color)
    const { x, y } = anchor
    const glow = pose === 1 ? .95 : pose === 2 ? .62 : .37
    halo(c, x, y, unit * (pose === 1 ? 78 : 102), color, glow * (ink ? .42 : 1))
    if (points) skeleton(c, points, unit, color, ink)
    if (!points || pose) {
      const r = unit * (pose === 1 ? 15 : pose === 2 ? 12 : 8)
      const age = clamp((time - onset) * 1.5)
      if (!reducedMotion && age < 1)
        ring(c, x, y, r + unit * age * 67, color, 1.45 * unit, .9 * (1 - age) ** 2)
      ring(c, x, y, r * (1 + pulse * .19), color, unit * 1.4, .94)
      disc(c, x, y, unit * (pose === 1 ? 6 : 3.4), ink ? color : '#ffffff')
      if (pose === 2) ring(c, x, y, r * .65, color, unit * 2.5, .9)
    }
  }
  c.restore()
}

function burst(out, position, note, time, color, unit) {
  const rnd = randomStream(Math.floor(note.note * 601 + time * 9709))
  const count = 5 + Math.floor(note.velocity * 13)
  for (let i = 0; i < count; i++) {
    const angle = TAU * rnd()
    const speed = unit * (32 + rnd() * 144) * (.6 + note.velocity * .75)
    out.push({
      ...position, color, born: note.at, life: .39 + rnd() * .81,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - unit * (23 + note.note * .54),
      size: unit * (.66 + rnd() * 2.03),
    })
  }
}

function sparks(c, particles, time, unit) {
  let active = 0
  for (const p of particles) {
    const age = time - p.born
    if (age < 0 || age >= p.life) continue
    particles[active++] = p
    const fade = 1 - age / p.life
    const x = p.x + p.vx * age, y = p.y + p.vy * age + age ** 2 * unit * 32
    const r = p.size * (.56 + .44 * fade)
    if (p.size > 2 * unit) halo(c, x, y, r * 4.8, p.color, fade * .36)
    disc(c, x, y, r, p.color, fade)
  }
  particles.length = active
}

export function drawMusic(c, frame, notes, particles, previous, hands) {
  const { w, h, time, theme, unit, reducedMotion, pulse, energy } = frame
  const next = new Set()
  const trigger = Array.from(hands.values()).find(hand => hand.pose === 1)
  c.save()
  for (const note of notes.slice(-24)) {
    const key = JSON.stringify([note.id, note.note, note.at])
    const pitch = .5 + Math.atan((note.note - 60) / 14) / Math.PI
    const color = palettes[theme][note.note % 4]
    const x = w * pitch
    const y = h * (.77 - .5 * pitch + .047 * Math.sin(note.note * .98))
    const hit = reducedMotion ? 0 : Math.exp(-6 * (time - note.at))
    const r = (4 + note.velocity * 6 + 6 * hit + 3 * pulse) * unit
    next.add(key)
    if (!reducedMotion && !previous.has(key) && time - note.at < .4)
      burst(particles, trigger?.anchor ?? { x, y }, note, time, color, unit)
    halo(c, x, y, r * (5 + 2 * energy), color, theme === 'Ink' ? .23 : .32 + note.velocity * .24)
    ring(c, x, y, r * 1.36, color, 1.3 * unit, .72)
    disc(c, x, y, r * .58, color)
    disc(c, x, y, r * .32, theme === 'Ink' ? '#251c1d' : '#ffffff')
  }
  if (particles.length > 224) particles.splice(0, particles.length - 224)
  sparks(c, particles, time, unit)
  c.restore()
  return next
}
