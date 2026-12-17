import { measureHand } from './geometry.js'
import { associate, updateAnchor } from '../tracking/identity.js'
import { gain, blend, filterPoints, Debounce } from '../filters/temporal.js'

// Prototype values for the synthetic sequences. All intervals are milliseconds.
export const gestureDefaults = Object.freeze({
  smoothingMs: 32, velocitySmoothingMs: 60, debounceMs: 36, lostAfterMs: 220,
  minScore: 0.6, movementThreshold: 0.08,
  pinchEnter: 0.75, pinchExit: 0.45,
  openEnter: 0.78, openExit: 0.60,
  fistEnter: 0.76, fistExit: 0.58,
})

function configure(options) {
  const settings = { ...gestureDefaults, ...options }
  for (const key of Object.keys(gestureDefaults)) {
    if (!Number.isFinite(settings[key]) || settings[key] < 0) throw new RangeError(key)
  }
  if (settings.minScore > 1 || settings.lostAfterMs === 0) throw new RangeError('score or timeout')
  for (const key of ['pinch', 'open', 'fist']) {
    const enter = settings[key + 'Enter']
    if (enter > 1 || enter <= settings[key + 'Exit']) throw new RangeError(key + ' hysteresis')
  }
  return Object.freeze(settings)
}

function change(track, type, phase, gesture, reason) {
  const event = { type, phase, id: track.id, handedness: track.handedness }
  if (gesture) event.gesture = gesture
  if (reason) event.reason = reason
  return event
}

function lose(track, reason) {
  const changes = []
  if (track.active) changes.push(change(track, 'gesture', 'end', track.active, reason))
  changes.push(change(track, 'hand', 'lost', null, reason))
  return changes
}

// Preserve an already held gesture through a brief gap, but discard partial
// evidence, permission to start a pinch, and the derivative across that gap.
function interrupt(track) {
  track.previous = null
  track.pinchReady = false
  track.preparation = new Debounce()
  track.onset = new Debounce()
  track.release = new Debounce()
}

function pose(hand, active, options) {
  // Use the four long fingers for gross hand shape. The thumb may be
  // outside a relaxed fist, or folded into the palm on an otherwise open hand.
  const digits = hand.fingers.slice(1)
  const flexion = digits.reduce((sum, f) => sum + f.flexion, 0) / digits.length
  const extension = digits.reduce((sum, f) => sum + f.extension, 0) / digits.length
  const held = (name, score, enter, exit) => active === name ? score > exit : score >= enter
  if (held('fist', flexion, options.fistEnter, options.fistExit)) return 'fist'
  if (held('pinch', hand.pinchStrength, options.pinchEnter, options.pinchExit)) return 'pinch'
  if (held('openPalm', extension, options.openEnter, options.openExit)) return 'openPalm'
  return null
}

function updatePose(track, raw, filtered, now, options, changes) {
  const observed = pose(raw, track.active, options)
  const smoothed = pose(filtered, track.active, options)
  const dwell = options.debounceMs
  // Never turn smoothing artifacts (e.g. fast finger motion) into an onset.
  const inFist = observed === 'fist' || smoothed === 'fist'
  if (inFist) track.pinchReady = false
  const ready = !inFist && Math.max(raw.pinchStrength, filtered.pinchStrength) <= options.pinchExit
  if (track.preparation.update(ready || null, now, dwell)) track.pinchReady = true

  const leaving = track.active && observed !== track.active && smoothed !== track.active
  if (track.release.update(leaving ? track.active : null, now, dwell)) {
    changes.push(change(track, 'gesture', 'end', track.active))
    track.active = null
  }
  const eligible = observed === smoothed && observed !== track.active &&
    (observed !== 'pinch' || track.pinchReady)
  if (track.onset.update(eligible ? observed : null, now, dwell) && !track.active) {
    track.active = observed
    if (observed === 'pinch') track.pinchReady = false
    changes.push(change(track, 'gesture', 'start', observed))
  }
}

function processHand(track, observation, now, context, options, changes) {
  const { hand, measurement } = observation
  const old = track.previous
  const dt = old ? now - track.anchor.time : 0
  const weight = gain(dt, options.smoothingMs)
  const sample = {
    handedness: track.handedness, score: hand.score,
    landmarks: filterPoints(old?.landmarks, hand.landmarks, weight),
    worldLandmarks: filterPoints(old?.worldLandmarks, hand.worldLandmarks, weight),
  }
  const current = !old && hand.handedness === track.handedness ? measurement : measureHand(sample, context)
  if (!current) return null
  const { center, pinchStrength } = current
  const rateGain = gain(dt, options.velocitySmoothingMs)
  const rate = (previous, delta) => blend(previous, delta * 1000 / dt, rateGain)
  const x = old ? rate(old.velocity.x, center.x - old.center.x) : 0
  const y = old ? rate(old.velocity.y, center.y - old.center.y) : 0
  const pinchRate = old ? rate(old.pinchRate, pinchStrength - old.pinchStrength) : 0
  const vertical = y * context.height / context.width
  const velocity = { x, y, speed: Math.hypot(x, vertical) }
  const direction = (v, negative, positive) =>
    Math.abs(v) <= options.movementThreshold ? 'still' : (v < 0 ? negative : positive)

  updateAnchor(track, measurement, now)
  updatePose(track, measurement, current, now, options, changes)
  track.previous = { ...sample, center: { ...center }, velocity: { ...velocity }, pinchStrength, pinchRate }
  return {
    ...current, id: track.id, handedness: track.handedness, score: sample.score,
    landmarks: sample.landmarks.map(p => ({ ...p })),
    velocity, pinchRate, pinchReady: track.pinchReady,
    movement: { horizontal: direction(x, 'left', 'right'), vertical: direction(vertical, 'up', 'down') },
    gestures: {
      openPalm: track.active === 'openPalm', pinch: track.active === 'pinch', fist: track.active === 'fist',
    },
  }
}

/**
 * One instance per stream. Timestamps are strictly increasing capture times
 * in milliseconds. Input coordinates and directions are in sensor space.
 * No predicted or missing hand is exposed as an observed control.
 */
export class GestureRecognizer {
  #tracks = []
  #serial = 0
  #time = -Infinity

  constructor(options = {}) {
    this.options = configure(options)
  }

  reset(reason = 'reset') {
    const changes = this.#tracks.flatMap(t => lose(t, reason))
    this.#tracks = []
    this.#time = -Infinity
    return changes
  }

  update({ timestamp, width, height, hands }) {
    if (!Number.isFinite(timestamp) || timestamp < 0 || timestamp <= this.#time) return null
    const options = this.options
    const context = { width, height, calibration: options.calibration }
    const observed = []
    if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0 &&
        Array.isArray(hands)) {
      for (const hand of hands) {
        if (!Number.isFinite(hand?.score) || hand.score < options.minScore || hand.score > 1 ||
            !['Left', 'Right'].includes(hand.handedness)) continue
        const measurement = measureHand(hand, context)
        if (measurement) observed.push({ hand, measurement })
      }
    }
    this.#time = timestamp
    const changes = []
    // Expire first, even if the next frame already contains both hands again.
    this.#tracks = this.#tracks.filter(track => {
      if (timestamp - track.anchor.time < options.lostAfterMs) return true
      changes.push(...lose(track, 'timeout'))
      return false
    })
    const aspect = height / width
    const { pairs, ambiguous } = observed.length > 2
      ? { pairs: [], ambiguous: true }
      : associate(this.#tracks, observed, timestamp, aspect)
    const visible = []
    for (const { track, observation } of pairs) {
      const owner = track ?? { id: ++this.#serial, handedness: observation.hand.handedness, active: null }
      if (!track) {
        interrupt(owner)
        this.#tracks.push(owner)
        changes.push(change(owner, 'hand', 'found'))
      }
      const result = processHand(owner, observation, timestamp, context, options, changes)
      if (result) visible.push(result)
    }
    for (const track of this.#tracks) {
      if (track.anchor.time !== timestamp && track.previous) interrupt(track)
    }
    visible.sort((a, b) => a.id - b.id)
    const [a, b] = visible.map(hand => hand.center)
    const distance = b ? Math.hypot(a.x - b.x, (a.y - b.y) * aspect) : null
    return { timestamp, width, height, hands: visible, distance, changes, ambiguous }
  }
}
