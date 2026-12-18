import { animateScene, clamp, landscape, palettes } from './scenes.js'
import { prepareHands, drawHands, drawMusic } from './feedback.js'

export const THEMES = Object.freeze(Object.keys(palettes))

function cover(width, height, video) {
  if (!video?.videoWidth || !video.videoHeight) return { width, height }
  const k = Math.max(width / video.videoWidth, height / video.videoHeight)
  return { width: video.videoWidth * k, height: video.videoHeight * k }
}

/** Maps normalized sensor points to CSS pixels, including center crop. */
export function createProjection(width, height, mirror = true, video = null) {
  const box = cover(width, height, video)
  return ({ x, y }) => ({
    x: width / 2 + (x - .5) * box.width * (mirror ? -1 : 1),
    y: height / 2 + (y - .5) * box.height,
  })
}

function camera(c, w, h, video, mirror) {
  const box = cover(w, h, video)
  c.save()
  c.translate(w / 2, h / 2)
  if (mirror) c.scale(-1, 1)
  c.drawImage(video, -box.width / 2, -box.height / 2, box.width, box.height)
  c.restore()
  c.fillStyle = '#0510224d'
  c.fillRect(0, 0, w, h)
}

/** Passive renderer. No animation loop, audio clock, camera or DOM listeners are owned here. */
export class VisualEngine {
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: false })
    if (!this.ctx) throw new Error('A 2D canvas is required')
    this.resize(canvas.width || 1, canvas.height || 1)
  }

  resize(cssWidth, cssHeight, dpr = 1) {
    if (!this.canvas) return
    if (![cssWidth, cssHeight, dpr].every(n => Number.isFinite(n) && n > 0)) return
    if (cssWidth === this.width && cssHeight === this.height && dpr === this.dpr) return
    this.width = cssWidth
    this.height = cssHeight
    this.dpr = dpr
    this.canvas.width = Math.max(1, Math.round(cssWidth * dpr))
    this.canvas.height = Math.max(1, Math.round(cssHeight * dpr))
    this.backdrop = null
    this.reset()
  }

  reset() {
    this.particles = []
    this.hands = new Map()
    this.keys = new Set()
    this.lastTime = null
    this.untimed = new Map()
    this.energy = 0
  }

  render({ time = 0, theme = 'Aurora', hands = [], notes = [], level = 0, beat = 0,
    mirror = true, reducedMotion = false, video = null } = {}) {
    if (!this.ctx || !Number.isFinite(time)) return
    if (!THEMES.includes(theme)) theme = 'Aurora'
    if (!video?.videoWidth || !video.videoHeight || video.readyState < 2) video = null
    const space = [theme, mirror, reducedMotion, video?.videoWidth, video?.videoHeight].join('/')
    if (this.space !== space || (this.lastTime !== null && (time < this.lastTime || time - this.lastTime > 1))) this.reset()
    this.space = space
    const dt = this.lastTime === null ? 1 : time - this.lastTime
    this.lastTime = time
    const active = []
    const untimed = new Map()
    let drive = 0
    for (const n of notes) {
      if (!Number.isInteger(n.note) || n.note < 0 || n.note > 127 || !(n.velocity > 0) || n.at > time) continue
      const velocity = clamp(n.velocity)
      let at = n.at
      if (!Number.isFinite(at)) {
        const key = n.id ?? n.note
        at = this.untimed.get(key) ?? time
        untimed.set(key, at)
      }
      active.push({ id: n.id, note: n.note, velocity, at })
      drive = Math.max(drive, velocity)
    }
    this.untimed = untimed
    const volume = clamp(Math.sqrt(Math.max(0, level)) * 1.55)
    const target = Math.max(volume, drive * .58)
    this.energy += (target - this.energy) * (1 - Math.exp(-dt * (target > this.energy ? 20 : 5)))
    const pulse = reducedMotion || beat === null ? 0 : this.energy * Math.exp((Math.floor(beat) - beat) * 5)
    const { ctx: c, width: w, height: h } = this
    const frame = {
      w, h, time, theme, reducedMotion, pulse, energy: reducedMotion ? 0 : this.energy,
      unit: Math.max(.78, Math.min(1.65, Math.min(w, h) / 480)),
    }
    c.save()
    c.setTransform(this.canvas.width / w, 0, 0, this.canvas.height / h, 0, 0)
    if (video) camera(c, w, h, video, mirror)
    else {
      if (!this.backdrop || this.theme !== theme) {
        this.backdrop = landscape(this.canvas, theme)
        this.theme = theme
      }
      const t = reducedMotion ? 0 : time
      const drift = theme === 'Aurora' || theme === 'Galaxy'
      const zoom = drift && !reducedMotion ? .031 + .015 * Math.sin(t * .34) + frame.energy * .014 : 0
      const dx = zoom * (.5 + .42 * Math.sin(t * .48))
      const dy = zoom * (.5 + .4 * Math.cos(t * .37))
      c.drawImage(this.backdrop, -w * dx, -h * dy, w * (1 + zoom), h * (1 + zoom))
      animateScene(c, w, h, theme, t, frame.energy + pulse * .3)
    }
    this.hands = prepareHands(frame, hands, createProjection(w, h, mirror, video), this.hands)
    this.keys = drawMusic(c, frame, active, this.particles, this.keys, this.hands)
    drawHands(c, frame, this.hands)
    c.restore()
  }

  dispose() {
    this.reset()
    this.canvas = this.ctx = this.backdrop = null
  }
}
