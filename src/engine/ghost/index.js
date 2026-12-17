import { drawGuide } from './overlay.js'
export { drawGuide }

const digits = ['thumb', 'index finger', 'middle finger', 'ring finger', 'little finger']
const clamp = value => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
const positive = value => Number.isFinite(value) && value > 0
const validTime = value => Number.isFinite(value) && value >= 0
const pitchKey = notes => Array.isArray(notes) && notes.length &&
  notes.every(n => Number.isInteger(n) && n >= 0 && n <= 127)
  ? [...notes].sort((a, b) => a - b).join(',') : null

// Only keep transient scalar measurements. Landmarks do not enter the lesson.
function measure(hand) {
  if (!hand) return null
  const point = hand.center
  const center = Number.isFinite(point?.x) && Number.isFinite(point?.y)
    ? { x: clamp(point.x), y: clamp(point.y) } : null
  return {
    center, pinch: clamp(hand.pinchStrength), pinchReady: hand.pinchReady,
    gestures: { ...hand.gestures },
    fist: digits.map((_, i) => clamp(hand.fingers?.[i]?.flexion)),
    openPalm: digits.map((_, i) => clamp(hand.fingers?.[i]?.extension)),
  }
}

function assess(hand, gesture, handedness, target) {
  const pinch = gesture === 'pinch'
  const basic = {
    match: 0, ready: false, focusFinger: pinch ? 0 : 1,
    hint: `Show your ${handedness.toLowerCase()} hand.`,
  }
  if (!hand) return basic

  // The recognizer uses the four long fingers for fist and open palm.
  // Emphasize the least complete finger so there is just one correction.
  const values = pinch ? null : hand[gesture].slice(1)
  const match = pinch ? hand.pinch : values.reduce((a, b) => a + b, 0) / 4
  const focusFinger = pinch ? 1 : 1 + values.indexOf(Math.min(...values))
  const ready = !hand.gestures[gesture] && (!pinch || hand.pinchReady !== false)
  const { center } = hand
  let hint
  if (hand.gestures[gesture] || !ready) {
    hint = pinch ? 'Separate thumb and index to reset.'
      : gesture === 'fist' ? 'Open your hand to reset.' : 'Relax your fingers to reset.'
  } else if (center && Math.hypot(center.x - target.x, center.y - target.y) > 0.18) {
    hint = 'Move your palm toward the guide.'
  } else if (pinch) {
    hint = match < 0.5 ? 'Bring thumb and index together.' : 'Touch your index tip to your thumb.'
  } else {
    hint = `${gesture === 'fist' ? 'Curl' : 'Extend'} your ${digits[focusFinger]}.`
  }
  return { match, ready, hint, focusFinger }
}

/**
 * Read-only follower of the stage clock (seconds). A frame can change the
 * feedback, never the score. The host pairs a fresh live start edge with a
 * confirmed audible attack before calling strike, rearming only on release.
 * Its performance id identifies one attack, not a hand or a held note.
 */
export class GhostGuide {
  constructor({ steps = [], bpm = 90, mode = 'Guided', selfPaced = true,
    speed = 1, leftHanded = false, target = { x: leftHanded ? 0.68 : 0.32, y: 0.60 } } = {}) {
    if (!['Guided', 'Assisted', 'Freestyle'].includes(mode)) throw new RangeError('Invalid guide mode')
    if (!positive(speed)) throw new RangeError('Invalid guide speed')
    if (!target || ![target.x, target.y].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) {
      throw new RangeError('Invalid guide target')
    }
    this.mode = mode
    this.leftHanded = !!leftHanded
    this.handedness = this.leftHanded ? 'Left' : 'Right'
    this.target = Object.freeze({ x: target.x, y: target.y })
    this.speed = speed
    this.selfPaced = selfPaced || !positive(bpm) || steps.some(s => !positive(s.beats))
    this.bpm = positive(bpm) ? bpm : 90
    this.ends = []
    this.total = 0
    this.steps = steps.map(step => {
      if (!pitchKey(step.notes) || !['pinch', 'openPalm', 'fist'].includes(step.gesture)) {
        throw new TypeError('A guide step needs a playable chord and gesture')
      }
      const beats = positive(step.beats) ? step.beats : 1
      this.total += beats
      this.ends.push(this.total)
      return Object.freeze({ ...step, beats, notes: Object.freeze([...step.notes]) })
    })
    this.stop()
  }

  stop() {
    this.started = false
    this.paused = false
    this.anchor = this.anchorBeat = this.stepBeat = 0
    this.observedAt = this.lastAttack = -Infinity
    this.hand = this.error = null
    this.ids = new Set()
    this.hits = 0
    this.scored = -1
  }

  start(time) {
    if (!validTime(time)) throw new RangeError('Invalid start time')
    this.stop()
    this.anchor = time
    this.started = this.mode !== 'Freestyle' && this.steps.length > 0
  }

  beatAt(time) {
    if (!this.started || this.paused) return this.anchorBeat
    return this.anchorBeat + Math.max(0, time - this.anchor) * this.speed * this.bpm / 60
  }

  setSpeed(speed, time) {
    if (!positive(speed) || !validTime(time) || time < this.anchor) throw new RangeError('Invalid speed change')
    this.anchorBeat = this.beatAt(time)
    this.anchor = time
    this.speed = speed
  }

  pause(time) {
    if (!this.started || this.paused || !validTime(time) || time < this.anchor) return
    this.anchorBeat = this.beatAt(time)
    this.paused = true
    this.hand = this.error = null
    this.anchor = time
  }

  resume(time) {
    if (!this.paused || !validTime(time) || time < this.anchor) return
    this.paused = false
    this.anchor = time
  }

  observe({ time, hands }) {
    if (!this.started || this.paused || !validTime(time) || time < this.anchor || time <= this.observedAt) return
    this.observedAt = time
    const candidates = hands.filter(h => h.handedness === this.handedness)
    this.hand = candidates.length === 1 ? measure(candidates[0]) : null
  }

  // Half-open windows [begin, end), independent of how often frames arrive.
  cursor(beat) {
    if (this.selfPaced) return this.hits
    // Subtracting a nonzero anchor can round an exact boundary down.
    const i = this.ends.findIndex(end => beat + 1e-9 < end)
    return i < 0 ? this.steps.length : i
  }

  strike({ time, handedness, gesture, notes, id, source = 'gesture', phase = 'start', muted = false }) {
    if (!this.started || this.paused || !validTime(time) || time < this.anchor ||
        time <= this.lastAttack || this.ids.has(id) ||
        !(Number.isSafeInteger(id) || (typeof id === 'string' && id.trim())) ||
        muted || phase !== 'start' || !['gesture', 'camera'].includes(source)) return false

    const beat = this.beatAt(time)
    const index = this.cursor(beat)
    const step = this.steps[index]
    if (!step) return false
    this.lastAttack = time
    this.ids.add(id)
    if (index === this.scored) return false
    let hint
    if (handedness !== this.handedness) hint = `Use your ${this.handedness.toLowerCase()} hand.`
    else if (gesture !== step.gesture) hint = {
      pinch: 'Touch thumb and index.', fist: 'Curl your fingers into a fist.', openPalm: 'Open your palm.',
    }[step.gesture]
    else if (pitchKey(notes) !== pitchKey(step.notes)) hint = `Select ${step.symbol} and try again.`
    if (hint) {
      this.error = { hint, index, until: time + 1.4 }
      return false
    }
    this.error = null
    this.hits++
    this.scored = index
    this.stepBeat = beat
    return true
  }

  snapshot(time) {
    const beat = this.beatAt(time)
    const cursor = this.cursor(beat)
    const completed = this.started && cursor >= this.steps.length
    const active = this.started && !this.paused && !completed && time >= this.anchor
    const index = Math.max(0, Math.min(cursor, this.steps.length - 1))
    const step = this.steps[index] ?? null
    const next = this.steps[index + 1] ?? null
    const startBeat = this.selfPaced ? this.stepBeat : this.ends[index - 1] ?? 0
    const stepProgress = completed ? 1 : clamp((beat - startBeat) / step?.beats)
    const progress = completed ? 1 : clamp(this.selfPaced ? this.hits / this.steps.length : beat / this.total)
    const hand = active && time >= this.observedAt && time - this.observedAt <= 0.32 ? this.hand : null
    const feedback = assess(hand, step?.gesture, this.handedness, this.target)
    if (this.mode === 'Freestyle' || !this.started) feedback.hint = ''
    else if (completed) feedback.hint = `Complete · ${this.hits}/${this.steps.length} hits`
    else if (this.paused) feedback.hint = 'Practice paused.'
    else if (this.scored === index) feedback.hint = next ? 'Release for the next gesture.' : 'Hold through the beat.'
    else if (this.error?.index === index && time < this.error.until) feedback.hint = this.error.hint
    return {
      ...feedback, active, completed, paused: this.paused, index, step, next, beat,
      stepProgress, progress, hits: this.hits, scored: this.scored === index,
      mode: this.mode, selfPaced: this.selfPaced, bpm: this.bpm, speed: this.speed,
      leftHanded: this.leftHanded, handedness: this.handedness,
      target: this.target, center: hand?.center ?? null,
    }
  }

  draw(canvas, snapshot, options) {
    drawGuide(canvas, snapshot, options)
  }
}
