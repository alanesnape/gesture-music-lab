import test from 'node:test'
import assert from 'node:assert/strict'
import { GestureStream } from '../../src/engine/index.js'
import { GestureMapper } from '../../src/engine/mapping/index.js'
import { PerformanceBus } from '../../src/engine/music/performance.js'
import { syntheticHand } from '../../playground/gestures/synthetic.js'

const size = { width: 960, height: 600 }
const pinch = { pinch: 1 }
const fist = { curl: 1 }
const chord = slot => [48 + slot, 52 + slot, 55 + slot]

function instrument(t, preset = 'Beginner') {
  let timestamp = 0
  let slot = 0
  const events = []
  const errors = []
  const learned = []
  const bus = new PerformanceBus({ clock: () => timestamp / 1000, send: event => events.push(event) })
  // The host resolves the selected slot only on attack. The bus owns held pitches.
  const mapper = new GestureMapper({
    preset,
    onLearn: binding => learned.push(binding),
    send(action) {
      if (action.type === 'select') slot = action.index
      else if (action.type === 'control') bus.handle(action)
      else if (action.type === 'trigger') {
        const key = { source: 'gesture', id: action.id }
        bus.handle(action.phase === 'start'
          ? { type: 'press', ...key, notes: chord(slot), velocity: action.velocity }
          : { type: 'release', ...key })
      }
    },
  })

  const stream = new GestureStream({ source: 'synthetic' })
  const unsubscribe = stream.subscribe(event => {
    // GestureStream isolates subscriber exceptions. Surface them to the runner.
    try { mapper.handle(event) } catch (error) { errors.push(error) }
  })
  t.after(() => {
    stream.dispose()
    unsubscribe()
    assert.deepEqual(errors, [])
    assert.deepEqual(bus.held, [])
    assert.deepEqual(off().map(e => e.id), on().map(e => e.id))
  })

  function play(frames, right = {}, left = null) {
    for (let i = 0; i < frames; i++) {
      timestamp += 30
      const hands = []
      if (right) hands.push(syntheticHand({ ...size, handedness: 'Right', x: 0.68, ...right }))
      if (left) hands.push(syntheticHand({ ...size, handedness: 'Left', x: 0.32, ...left }))
      stream.push({ ...size, timestamp, hands })
    }
  }

  const on = () => events.filter(e => e.type === 'noteOn')
  const off = () => events.filter(e => e.type === 'noteOff')
  const value = name => events.findLast(e => e.type === 'control' && e.name === name)?.value
  return { play, on, off, value, learned, stream, bus, mapper }
}

test('stable pinch strikes once, bridges a brief dropout and rearms after release', t => {
  const { play, on, off, bus } = instrument(t)
  play(9)
  play(40, pinch)
  play(3, { ...pinch, score: 0.2 })
  play(10, pinch)
  assert.deepEqual(on().map(e => e.note), chord(0))
  assert.equal(new Set(on().map(e => e.at)).size, 1)
  assert.equal(bus.held.length, 1)
  assert.equal(off().length, 0)
  play(9)
  assert.deepEqual(off().map(e => e.id), on().map(e => e.id))
  play(10, pinch)
  play(10)
  assert.equal(new Set(on().map(e => e.id)).size, 6)
  assert.deepEqual(off().map(e => e.id), on().map(e => e.id))
})

test('tracking timeout and stream reset clear sounding voices without striking on closed reentry', t => {
  const { play, stream, bus, on, off } = instrument(t)
  play(9)
  play(10, pinch)
  play(12, null)
  assert.equal(off().length, 3)
  assert.equal(bus.held.length, 0)
  play(12, pinch)
  assert.equal(on().length, 3)
  play(9)
  play(10, pinch)
  assert.equal(on().length, 6)
  stream.reset('camera-switch')
  stream.reset('paused')
  assert.deepEqual(off().map(e => e.id), on().map(e => e.id))
  assert.equal(bus.held.length, 0)
  play(10, pinch)
  assert.equal(on().length, 6)
  play(9)
  play(10, pinch)
  assert.equal(on().length, 9)
})

test('changing a preset and editing a route release live notes and require fresh gesture edges', t => {
  const { play, mapper, bus, on, off } = instrument(t)
  play(9)
  play(10, pinch)
  mapper.setPreset('Free Play')
  assert.equal(off().length, 3)
  play(12, pinch)
  assert.equal(on().length, 3)
  play(9)
  play(10, pinch)
  assert.equal(on().length, 6)
  const routes = mapper.routes
  routes.find(r => r.target === 'trigger').source = 'fist'
  mapper.setRoutes(routes)
  assert.equal(bus.held.length, 0)
  assert.deepEqual(off().map(e => e.id), on().map(e => e.id))
  play(9)
  play(10, pinch)
  assert.equal(on().length, 6)
  play(9)
  play(10, fist)
  assert.equal(on().length, 9)
  play(9)
  assert.equal(off().length, 9)
})

test('two synthetic hands select the chord, modulate controls and retain the attacked pitches', t => {
  const { play, value, on, off, bus } = instrument(t, 'Expressive')
  play(10, {}, {})
  const initial = Object.fromEntries(['volume', 'width', 'bend', 'cutoff'].map(name => [name, value(name)]))
  const moving = { ...pinch, y: 0.36, rotation: 0.55 }
  play(12, moving, {})
  assert.deepEqual(on().map(e => e.note), chord(5))
  assert.ok(on().every(e => e.velocity > 0.25 && e.velocity <= 1))
  assert.ok(value('volume') > initial.volume)
  assert.ok(value('bend') > initial.bend)
  play(14, moving, { ...pinch, x: 0.21 })
  assert.ok(value('width') > initial.width)
  assert.ok(value('cutoff') < initial.cutoff)
  play(14, moving, fist)
  assert.deepEqual(bus.held[0].notes, chord(5))
  play(10, {}, fist)
  assert.deepEqual(off().map(e => e.id), on().map(e => e.id))
  play(10, pinch, fist)
  assert.deepEqual(on().slice(3).map(e => e.note), chord(0))
  assert.ok(on().at(-1).velocity < on()[0].velocity)
  play(12, null)
  assert.equal(value('bend'), 0)
  assert.equal(bus.held.length, 0)
})

test('Gesture Learn consumes the demonstrated pose and routes the next distinct performance', t => {
  const { play, mapper, learned, on, off } = instrument(t)
  play(10)
  mapper.learn('trigger')
  play(16, fist)
  assert.equal(learned.length, 1)
  assert.equal(learned[0].source, 'fist')
  assert.equal(mapper.learning, null)
  assert.equal(on().length, 0)
  play(9)
  play(10, pinch)
  assert.equal(on().length, 0)
  play(9)
  play(10, fist)
  assert.equal(on().length, 3)
  play(10)
  assert.deepEqual(off().map(e => e.id), on().map(e => e.id))
})

test('Gesture Learn detects gradual vertical motion and supplies the mapped controller to the bus', t => {
  const { play, mapper, learned, value, on } = instrument(t)
  play(10)
  mapper.learn('delay')
  play(5)
  for (let k = 1; k <= 18; k++) play(1, { y: 0.5 - k * 0.012 })
  play(10, { y: 0.284 })
  assert.equal(learned.length, 1)
  assert.equal(learned[0].source, 'height')
  const raised = value('delay')
  play(15, { y: 0.51 })
  assert.ok(raised > value('delay'))
  assert.equal(on().length, 0)
})
