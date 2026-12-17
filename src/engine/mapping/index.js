import { GESTURE_SOURCES, MAPPING_PRESETS, inRange, route } from './routes.js'
import { Learner, centered, readSignal } from './signals.js'

export { GESTURE_SOURCES, CONTINUOUS_SOURCES, CONTROL_TARGETS, MAPPING_PRESETS } from './routes.js'

// One mapper consumes a single ordered GestureStream subscription. Only small
// scalar summaries survive a frame. The player owns harmony and audio timing.
export class GestureMapper {
  #send
  #onLearn
  #minScore
  #routes = []
  #learner
  #held = new Map()
  #filters = new Map()
  #serial = 0
  #session
  #sequence = 0
  #time = -Infinity

  constructor({ preset = 'Beginner', send = () => {}, onLearn = () => {}, minScore = 0.6 } = {}) {
    if (typeof send !== 'function' || typeof onLearn !== 'function') throw new TypeError('Expected callbacks')
    this.#send = send
    this.#onLearn = onLearn
    this.#minScore = inRange('minScore', minScore, 0, 1)
    this.setPreset(preset)
  }

  get routes() {
    return this.#routes.map(r => r.patterns ? { ...r, patterns: { ...r.patterns } } : { ...r })
  }

  setPreset(name) {
    if (!Object.hasOwn(MAPPING_PRESETS, name)) throw new RangeError('Unknown preset')
    this.setRoutes(MAPPING_PRESETS[name])
  }

  setRoutes(routes) {
    if (!Array.isArray(routes)) throw new TypeError('Expected routes array')
    const next = Array.from(routes, route)
    this.#clear()
    this.#routes = next
  }

  get learning() {
    return this.#learner?.target ?? null
  }

  learn(target, options = {}) {
    const learner = new Learner(target, options)
    this.#clear()
    this.#learner = learner
  }

  cancelLearn() {
    this.#learner = null
  }

  #end(id) {
    const held = this.#held.get(id)
    this.#held.delete(id)
    if (held?.note) this.#send({ ...held.note, phase: 'end' })
  }

  #forget(binding) {
    const state = this.#filters.get(binding)
    this.#filters.delete(binding)
    if (centered(binding.target) && state?.last) {
      this.#send({ type: 'control', name: binding.target, value: 0 })
    }
  }

  #clear() {
    this.cancelLearn()
    for (const id of this.#held.keys()) this.#end(id)
    for (const binding of this.#filters.keys()) this.#forget(binding)
  }

  reset() {
    this.#clear()
    this.#session = undefined
    this.#sequence = 0
    this.#time = -Infinity
  }

  handle(event) {
    const { session, sequence, type, phase, id, gesture } = event
    if (session !== undefined && session !== this.#session) {
      if (session < this.#session) return
      if (this.#session !== undefined) this.reset()
      this.#session = session
    }
    if (sequence !== undefined) {
      if (sequence <= this.#sequence) return
      this.#sequence = sequence
    }

    if (type === 'reset') {
      this.#clear()
      this.#time = -Infinity
    } else if (type === 'hand' && phase === 'lost') {
      this.#end(id)
      this.#learner?.lost(id)
      for (const [binding, state] of this.#filters) {
        if (binding.hand === 'Both' || state.id === id) this.#forget(binding)
      }
    } else if (type === 'gesture' && GESTURE_SOURCES.includes(gesture)) {
      const current = this.#held.get(id)
      if (phase === 'end' && current?.gesture === gesture) this.#end(id)
      if (phase === 'start' && current?.gesture !== gesture) {
        this.#end(id)
        this.#held.set(id, { gesture, pending: true, hand: event.handedness, observation: event.observationId })
      }
    } else if (type === 'frame') {
      this.#frame(event)
    }
  }

  #frame({ timestamp, ambiguous, hands, observationId, distance }) {
    if (!Number.isFinite(timestamp) || timestamp <= this.#time || !Array.isArray(hands)) return
    this.#time = timestamp
    const visible = ambiguous ? [] : hands.filter(h =>
      h && h.id != null && Number.isFinite(h.score) && h.score >= this.#minScore && h.score <= 1 &&
      (h.handedness === 'Left' || h.handedness === 'Right'))
    if (visible.length !== 2) distance = null

    // Every edge gets exactly one opportunity. Reappearance after an occlusion
    // cannot resurrect a rejected edge, or retrigger a held one.
    const starts = []
    for (const [id, held] of this.#held) {
      if (!held.pending) continue
      held.pending = false
      const hand = visible.find(h => h.id === id && h.handedness === held.hand)
      if (hand && held.observation === observationId && hand.gestures?.[held.gesture] !== false) {
        starts.push({ id, gesture: held.gesture, handedness: held.hand })
      }
    }

    if (this.#learner) {
      const learned = this.#learner.observe(visible, starts, distance)
      if (learned) {
        this.#routes = [...this.#routes.filter(r => r.target !== learned.target), learned]
        this.cancelLearn()
        this.#onLearn({ ...learned })
      }
      return
    }

    const edges = this.#routes.filter(r => starts.some(e => e.gesture === r.source && e.handedness === r.hand))
    const attacking = edges.some(r => r.target === 'trigger')
    const velocity = this.#controls(visible, distance, timestamp, attacking)
    // Both continuous selection and discrete selection precede all attacks.
    for (const binding of edges) {
      if (binding.target === 'select') this.#send({ type: 'select', index: binding.index })
    }
    for (const edge of starts) {
      const trigger = edges.find(r => r.target === 'trigger' && r.hand === edge.handedness && r.source === edge.gesture)
      const held = this.#held.get(edge.id)
      if (!trigger || !held) continue
      held.note = {
        type: 'trigger', phase: 'start', id: `gesture-${++this.#serial}`,
        velocity: Math.min(1, velocity * trigger.sensitivity),
      }
      this.#send({ ...held.note })
    }
  }

  #controls(visible, distance, timestamp, attacking) {
    let velocity = 0.8
    for (const binding of this.#routes) {
      const { source, hand, target } = binding
      if (GESTURE_SOURCES.includes(source)) continue
      const input = hand === 'Both' ? visible[0] : visible.find(h => h.handedness === hand)
      let state = this.#filters.get(binding)
      if (!input || (hand === 'Both' && distance == null)) {
        if (state) delete state.candidate
        continue
      }
      if (state?.id !== input.id) {
        if (state) this.#forget(binding)
        state = { id: input.id }
        this.#filters.set(binding, state)
      }
      const value = readSignal(binding, state, input, distance, timestamp, attacking)
      if (value === undefined) continue
      if (target === 'select') this.#send({ type: 'select', index: value })
      else if (target === 'dynamics') velocity = value
      else if (value !== state.last) {
        state.last = value
        this.#send({ type: 'control', name: target, value })
      }
    }
    return velocity
  }
}
