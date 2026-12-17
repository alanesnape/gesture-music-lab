import test from 'node:test'
import assert from 'node:assert/strict'
import {
  GestureMapper, MAPPING_PRESETS, CONTINUOUS_SOURCES, CONTROL_TARGETS,
} from '../../src/engine/mapping/index.js'

const right = {
  id: 11, handedness: 'Right', score: 0.9, center: { x: 0.7, y: 0.25 },
  wristRotation: 0.25, pinchDistance: 0.1, fingerCount: 2, velocity: { speed: 0.3 },
}
const left = { ...right, id: 22, handedness: 'Left', fingerCount: 4, pinchDistance: 0.9 }
const trigger = { source: 'pinch', target: 'trigger', hand: 'Right' }
const volume = { source: 'height', target: 'volume', deadZone: 0, smoothingMs: 0 }

function fixture(options = {}) {
  const log = []
  const learned = []
  const mapper = new GestureMapper({ send: a => log.push(a), onLearn: r => learned.push(r), ...options })
  let sequence = 0
  const emit = event => mapper.handle({ session: 0, sequence: ++sequence, ...event })
  const frame = (timestamp, hands = [right], extra = {}) =>
    emit({ type: 'frame', timestamp, observationId: timestamp, hands, ...extra })
  const edge = (timestamp, hand = right, gesture = 'pinch', phase = 'start') =>
    emit({ type: 'gesture', timestamp, observationId: timestamp, id: hand.id, handedness: hand.handedness, gesture, phase })
  const notes = () => log.filter(a => a.type === 'trigger')
  return { log, learned, mapper, emit, edge, frame, notes }
}

test('preset lists are complete, distinct and protected against edits', () => {
  const names = ['Beginner', 'Expressive', 'Free Play', 'Virtual Cello', 'Electronic Performance']
  assert.deepEqual(Object.keys(MAPPING_PRESETS), names)
  const lists = new Set()
  for (const preset of names) {
    const { mapper, edge, frame, notes } = fixture({ preset })
    const snapshot = mapper.routes
    lists.add(JSON.stringify(snapshot))
    snapshot[0].hand = 'Left'
    assert.notDeepEqual(snapshot, mapper.routes)
    assert.throws(() => { MAPPING_PRESETS[preset][0].hand = 'Left' }, TypeError)
    edge(1)
    frame(1)
    assert.equal(notes().length, 1)
    mapper.reset()
    assert.equal(notes()[1].phase, 'end')
  }
  assert.equal(lists.size, names.length)
})

test('same-observation controls, selection and speed precede an attack, even during selection dwell', () => {
  const { frame, edge, log, notes } = fixture({ preset: 'Expressive' })
  frame(10, [right, { ...left, fingerCount: 1 }], { distance: 0.4 })
  edge(20)
  assert.equal(notes().length, 0)
  frame(20, [right, left], { distance: 0.7 })
  assert.deepEqual(log.filter(e => e.type === 'select').map(e => e.index), [1, 4])
  assert.deepEqual(log.filter(e => e.type === 'control').map(e => e.name), ['volume', 'cutoff', 'bend', 'width', 'width'])
  assert.equal(log.at(-1).type, 'trigger')
  assert.ok(notes()[0].velocity > 0.25 && notes()[0].velocity < 0.8)
})

test('a held pinch survives occlusion. Duplicate starts, wrong releases and a late loss are harmless', () => {
  const { frame, edge, emit, notes } = fixture()
  edge(1)
  frame(1)
  frame(2, [])
  frame(3, [right], { ambiguous: true })
  edge(4)
  frame(4)
  edge(5, right, 'fist', 'end')
  assert.equal(notes().length, 1)
  edge(6, right, 'pinch', 'end')
  emit({ type: 'hand', phase: 'lost', id: right.id })
  assert.deepEqual(notes()[1], { ...notes()[0], phase: 'end' })
  assert.equal(notes().length, 2)
  edge(7)
  frame(7)
  assert.notEqual(notes()[0].id, notes()[2].id)
  emit({ type: 'hand', phase: 'lost', id: right.id })
  assert.deepEqual(notes()[3], { ...notes()[2], phase: 'end' })
})

test('never strike from a stale, mismatched, ambiguous, low-confidence or cancelled onset', () => {
  for (const [time, hands, extra] of [
    [2, [right]], [1, [left]], [1, [right], { ambiguous: true }],
    [1, [{ ...right, score: 0.59 }]], [1, [{ ...right, gestures: { pinch: false } }]],
    [1, [{ ...right, score: NaN }]], [1, [{ ...right, id: 99 }]],
  ]) {
    const { frame, edge, notes } = fixture()
    edge(1)
    frame(time, hands, extra)
    frame(3)
    assert.deepEqual(notes(), [])
    edge(4, right, 'pinch', 'end')
    edge(5)
    edge(5, right, 'pinch', 'end')
    frame(5)
    assert.deepEqual(notes(), [])
  }
})

test('reset, loss, session transitions and configuration changes release and center once', () => {
  for (const action of ['reset', 'lost', 'session', 'preset', 'routes', 'learn', 'stream']) {
    const { frame, edge, log, notes, mapper, emit } = fixture({ preset: 'Expressive' })
    edge(1)
    frame(1)
    if (action === 'reset') mapper.reset()
    if (action === 'lost') emit({ type: 'hand', phase: 'lost', id: right.id })
    if (action === 'session') emit({ type: 'hand', phase: 'found', session: 1, id: 30 })
    if (action === 'preset') mapper.setPreset('Beginner')
    if (action === 'routes') mapper.setRoutes([])
    if (action === 'learn') mapper.learn('trigger')
    if (action === 'stream') emit({ type: 'reset' })
    mapper.reset()
    assert.deepEqual(notes().map(x => x.phase), ['start', 'end'])
    assert.deepEqual(log.at(-1), { type: 'control', name: 'bend', value: 0 })
    assert.equal(log.filter(x => x.name === 'bend').length, 2)
  }
})

test('atomic validation and editable snapshots isolate the live configuration', () => {
  const { frame, edge, notes, mapper } = fixture()
  const snapshot = mapper.routes
  edge(1)
  frame(1)
  for (const invalid of [
    { target: 'x' }, { source: 'fist' }, { hand: 'Both' }, { sensitivity: 0 }, { deadZone: NaN },
    { smoothingMs: -1 }, { invert: 1 }, { index: 2.5 }, { index: 128 }, { source: 'toString' },
  ]) assert.throws(() => mapper.setRoutes([trigger, { ...volume, ...invalid }]))
  assert.throws(() => mapper.setPreset('constructor'))
  assert.throws(() => mapper.learn('unknown'))
  assert.deepEqual(mapper.routes, snapshot)
  assert.equal(notes().length, 1)
  mapper.setRoutes(snapshot)
  snapshot[0].hand = 'Left'
  assert.equal(mapper.routes[0].hand, 'Right')
})

test('timestamp smoothing is independent of frame count, supports bypass and rejects time reversal', () => {
  function transition(times, smoothingMs) {
    const { frame, log, mapper } = fixture()
    mapper.setRoutes([{ ...volume, smoothingMs }])
    frame(0, [{ ...right, center: { y: 1 } }])
    for (const time of times) frame(time, [{ ...right, center: { y: 0 } }])
    frame(50, [{ ...right, center: { y: 1 } }])
    return log.at(-1).value
  }
  assert.ok(Math.abs(transition([100], 100) - (1 - Math.exp(-1))) < 1e-10)
  assert.ok(Math.abs(transition([10, 45, 70, 100], 100) - transition([100], 100)) < 1e-10)
  assert.equal(transition([100], 0), 1)
})

test('dead zones, sensitivity, inversion, log frequency and two-hand gating respect their ranges', () => {
  const { frame, log, mapper } = fixture()
  mapper.setRoutes([
    { source: 'wristRotation', target: 'bend', deadZone: 0.2, smoothingMs: 0 },
    { ...volume, sensitivity: 2, invert: true },
    { source: 'pinchDistance', target: 'cutoff', smoothingMs: 0, deadZone: 0 },
    { source: 'distance', target: 'width', smoothingMs: 0, deadZone: 0 },
  ])
  frame(0, [{ ...right, pinchDistance: 0.5 }], { distance: 0.9 })
  assert.deepEqual(log.map(x => x.value), [0, 0.5, 1200])
  frame(1, [{ ...right, wristRotation: -Math.PI, pinchDistance: 3 }, left], { distance: 1.9 })
  assert.deepEqual(log.slice(-3).map(x => x.value), [-12, 18000, 1])
})

test('continuous sources yield bounded finite controls and skip missing measurements', () => {
  const { frame, log, mapper } = fixture()
  const limits = { bend: [-12, 12], pan: [-1, 1], cutoff: [80, 18000] }
  const targets = CONTROL_TARGETS.filter(t => t !== 'dynamics')
  let ts = 0
  for (const source of CONTINUOUS_SOURCES) {
    mapper.setRoutes(targets.map(target => ({ source, target, sensitivity: 4 })))
    log.length = 0
    frame(++ts, [{ id: 11, score: 1, handedness: 'Right' }])
    assert.equal(log.length, 0)
    frame(++ts, [right, left], { distance: 0.7 })
    assert.equal(log.length, targets.length)
    for (const { name, value } of log) {
      const [min, max] = limits[name] ?? [0, 1]
      assert.ok(Number.isFinite(value) && value >= min && value <= max)
    }
  }
})

test('finger-count chatter is debounced without repeated selections', () => {
  const { frame, log } = fixture()
  for (const [t, n] of [[0, 1], [10, 2], [30, 1], [50, 2], [90, 2], [140, 2], [150, 2]]) {
    frame(t, [{ ...left, fingerCount: n }])
  }
  assert.deepEqual(log.map(x => x.index), [1, 2])
})

test('custom discrete selection works even if its event and its route both follow trigger', () => {
  const { frame, edge, mapper, log } = fixture()
  mapper.setRoutes([trigger, { source: 'fist', hand: 'Left', target: 'select', index: 7 }])
  edge(0)
  edge(0, left, 'fist')
  frame(0, [right, left])
  assert.deepEqual(log[0], { type: 'select', index: 7 })
  assert.equal(log[1].phase, 'start')
})

test('gesture learn captures a valid new edge without sounding it and replaces only that target', () => {
  const { log, frame, edge, learned, mapper, notes } = fixture()
  mapper.learn('trigger', { hand: 'Left' })
  edge(0)
  frame(0)
  assert.equal(mapper.learning, 'trigger')
  edge(1, left, 'fist')
  frame(1, [left, right])
  assert.deepEqual(log, [])
  assert.equal(mapper.learning, null)
  assert.deepEqual(mapper.routes.filter(r => r.target === 'trigger'), learned)
  assert.equal(learned[0].source, 'fist')
  frame(2, [left])
  assert.equal(notes().length, 0)
  edge(3, left, 'fist', 'end')
  edge(4, left, 'fist')
  frame(4, [left])
  assert.equal(notes().length, 1)
})

test('continuous learn uses movement, ignores jitter, supports cancellation and learns count or separation', () => {
  const { mapper, learned, frame, log } = fixture()
  mapper.learn('delay', { invert: true })
  frame(0)
  frame(1, [{ ...right, center: { x: 0.69, y: 0.24 } }])
  assert.equal(learned.length, 0)
  frame(2, [{ ...right, center: { x: 0.7, y: 0.8 } }])
  assert.equal(learned[0].source, 'height')
  assert.equal(learned[0].invert, true)
  mapper.learn('select')
  frame(3, [left])
  frame(4, [{ ...left, fingerCount: 5 }])
  assert.equal(learned[1].hand, 'Left')
  assert.equal(learned[1].source, 'fingerCount')
  mapper.learn('width')
  frame(5, [left, right], { distance: 0.25 })
  frame(6, [left, right], { distance: 0.5 })
  assert.equal(learned[2].source, 'distance')
  assert.equal(learned[2].hand, 'Both')
  mapper.learn('pan')
  mapper.cancelLearn()
  assert.equal(mapper.learning, null)
  assert.deepEqual(log, [])
})

test('concurrent hands have independent note lifetimes, with stale sequences and sessions ignored', () => {
  const { mapper, notes, edge, frame, emit } = fixture()
  mapper.setRoutes([trigger, { ...trigger, hand: 'Left' }])
  edge(1)
  edge(1, left)
  frame(1, [right, left])
  assert.equal(notes().length, 2)
  emit({ type: 'reset', sequence: 2 })
  assert.equal(notes().length, 2)
  edge(2, left, 'pinch', 'end')
  assert.deepEqual(notes()[2], { ...notes()[1], phase: 'end' })
  emit({ type: 'hand', phase: 'found', session: 1, id: 37 })
  assert.deepEqual(notes()[3], { ...notes()[0], phase: 'end' })
  edge(3)
  frame(3)
  assert.equal(notes().length, 4)
})

test('two-hand learning restarts its baseline on loss and can be constrained to separation', () => {
  const { mapper, learned, frame, emit } = fixture()
  mapper.learn('width', { hand: 'Both' })
  frame(1, [left, right], { distance: 0.5 })
  emit({ type: 'hand', phase: 'lost', id: right.id })
  const next = { ...right, id: 122, center: { x: 0.01, y: 0.9 } }
  frame(2, [left, next], { distance: 0.2 })
  assert.equal(learned.length, 0)
  frame(3, [left, next], { distance: 0.45 })
  assert.equal(learned[0].source, 'distance')
})

test('finger combinations with identical counts select different slots and can be learned', () => {
  const { mapper, frame, log, learned } = fixture()
  const shape = bits => ({ ...left, fingerCount: 1, fingers: Array.from(bits, b => ({ extended: b === '1' })) })
  const patterns = { '01000': 0, '00100': 3 }
  const binding = { hand: 'Left', source: 'fingerPattern', target: 'select', patterns }
  mapper.setRoutes([binding])
  patterns['00100'] = 99
  frame(0, [shape('01000')])
  frame(50, [shape('00100')])
  frame(60, [shape('10000')])
  frame(130, [shape('00100')])
  frame(200, [shape('00100')])
  assert.deepEqual(log.map(e => e.index), [0, 3])
  mapper.learn('select', { ...mapper.routes[0], index: 2 })
  frame(300, [shape('00010')])
  assert.deepEqual(learned[0].patterns, { '01000': 0, '00100': 3, '00010': 2 })
  assert.equal(log.length, 2)
  frame(400, [shape('00010')])
  assert.equal(log.at(-1).index, 2)
  assert.throws(() => mapper.setRoutes([{ ...binding, patterns: { '11112': 0 } }]))
  assert.throws(() => mapper.setRoutes([{ ...binding, target: 'volume' }]))
})
