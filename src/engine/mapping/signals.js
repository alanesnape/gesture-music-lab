import { CONTINUOUS_SOURCES, GESTURE_SOURCES, route } from './routes.js'

const unit = n => Math.max(0, Math.min(n, 1))

// These signals all have the same [0, 1] domain. Missing data stays missing.
function sample(source, hand, distance) {
  switch (source) {
    case 'height': return Number.isFinite(hand.center?.y) ? 1 - unit(hand.center.y) : null
    case 'x': return Number.isFinite(hand.center?.x) ? unit(hand.center.x) : null
    case 'pinchDistance': return Number.isFinite(hand.pinchDistance) ? unit(hand.pinchDistance) : null
    case 'wristRotation':
      return Number.isFinite(hand.wristRotation) ? unit(0.5 + hand.wristRotation / Math.PI) : null
    case 'speed': {
      const speed = hand.velocity?.speed ?? hand.movement?.speed
      return Number.isFinite(speed) ? unit(speed) : null
    }
    case 'fingerCount': return Number.isInteger(hand.fingerCount) ? unit(hand.fingerCount / 5) : null
    case 'distance': return Number.isFinite(distance) ? unit(distance) : null
  }
}

export function centered(target) {
  return target === 'bend' || target === 'pan'
}

function shape(raw, { target, sensitivity, deadZone, invert }) {
  const x = invert ? 1 - raw : raw
  const signal = centered(target) ? 2 * x - 1 : x
  const magnitude = unit((Math.abs(signal) - deadZone) * sensitivity / (1 - deadZone))
  return Math.sign(signal) * magnitude || 0
}

function scale(value, target) {
  switch (target) {
    case 'cutoff': return 80 * Math.pow(18000 / 80, value)
    case 'bend': return 12 * value
    case 'dynamics': return 0.25 + 0.75 * value
    default: return value
  }
}

// Selections use a dwell time. A new attack can commit a simultaneous change
// immediately. Continuous values instead use a time-constant low-pass filter.
function fingerPattern(hand) {
  const digits = hand.fingers
  if (!Array.isArray(digits) || digits.length !== 5 ||
      !Array.from(digits).every(f => typeof f?.extended === 'boolean')) return null
  return digits.map(f => f.extended ? '1' : '0').join('')
}

export function readSignal(binding, state, hand, distance, timestamp, attack) {
  const { target, smoothingMs } = binding
  if (binding.source === 'fingerPattern') {
    const index = binding.patterns[fingerPattern(hand)]
    if (index === undefined) {
      delete state.candidate
      return
    }
    return select(index, state, timestamp, attack, smoothingMs)
  }
  const raw = sample(binding.source, hand, distance)
  if (raw === null) {
    delete state.candidate
    return
  }
  const value = shape(raw, binding)
  if (target === 'select') {
    return select(Math.round(value * 5), state, timestamp, attack, smoothingMs)
  }

  const dt = timestamp - state.time
  const alpha = smoothingMs && state.time !== undefined ? -Math.expm1(-dt / smoothingMs) : 1
  state.time = timestamp
  state.filtered = alpha === 1 ? value : state.filtered + alpha * (value - state.filtered)
  if (Math.abs(value - state.filtered) < 1e-6) state.filtered = value
  return scale(state.filtered, target)
}

function select(index, state, timestamp, attack, smoothingMs) {
  if (state.candidate !== index) {
    state.candidate = index
    state.since = timestamp
  }
  if (index === state.last) return
  if (state.last !== undefined && !attack && timestamp - state.since < smoothingMs) return
  state.last = index
  return index
}

// Compare excursions from the first reliable sample, in normalized units.
// Require a larger excursion in speed because it accompanies positional motion.
const thresholds = {
  height: 0.13, x: 0.13, pinchDistance: 0.22, wristRotation: 0.13,
  speed: 0.65, fingerCount: 0.18, distance: 0.14,
}

export class Learner {
  constructor(target, options) {
    this.target = target
    this.options = { ...options }
    this.baselines = new Map()
    const { hand, source } = this.options
    this.discrete = target === 'trigger' || GESTURE_SOURCES.includes(source)
    if (source !== undefined) this.sources = [source]
    else if (this.discrete) this.sources = GESTURE_SOURCES
    else if (hand === 'Both') this.sources = ['distance']
    else if (target === 'select') this.sources = ['fingerCount']
    else this.sources = CONTINUOUS_SOURCES.filter(s => s !== 'fingerCount' && (!hand || s !== 'distance'))
    // Reject invalid learning requests before changing any performance state.
    const check = route({ ...options, source: this.sources[0], target,
      patterns: source === 'fingerPattern' && !options.patterns ? { '00000': 0 } : options.patterns })
    if (options.patterns) this.options.patterns = check.patterns
  }

  lost(id) {
    this.baselines.delete(id)
    for (const baseline of this.baselines.values()) baseline.delete('distance')
  }

  observe(hands, starts, distance) {
    const matches = h => !this.options.hand || this.options.hand === 'Both' || this.options.hand === h.handedness
    if (this.sources[0] === 'fingerPattern') {
      // Learn one named slot while preserving any other configured shapes.
      const hand = hands.find(matches)
      if (!hand) return
      const bits = fingerPattern(hand)
      if (!bits) return
      return route({ ...this.options, target: this.target, hand: hand.handedness,
        patterns: { ...this.options.patterns, [bits]: this.options.index ?? 0 } })
    }
    const bind = (hand, source) => route({ ...this.options, source, hand: hand.handedness, target: this.target })
    if (this.discrete) {
      const edge = starts.find(e => matches(e) && this.sources.includes(e.gesture))
      if (edge) return bind(edge, edge.gesture)
      return
    }

    let best
    let greatest = 1
    for (const hand of hands) {
      if (!matches(hand)) continue
      if (!this.baselines.has(hand.id)) this.baselines.set(hand.id, new Map())
      const baseline = this.baselines.get(hand.id)
      for (const source of this.sources) {
        const value = sample(source, hand, distance)
        if (value === null) continue
        if (!baseline.has(source)) baseline.set(source, value)
        const strength = Math.abs(value - baseline.get(source)) / thresholds[source]
        if (strength >= greatest) {
          greatest = strength
          best = bind(hand, source)
        }
      }
    }
    return best
  }
}
