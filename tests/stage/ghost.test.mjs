import test from 'node:test'
import assert from 'node:assert/strict'
import { GhostGuide, drawGuide } from '../../src/engine/ghost/index.js'
import { GestureStream } from '../../src/engine/index.js'
import { syntheticHand } from '../../playground/gestures/synthetic.js'

const c = { symbol: 'C', notes: [60, 64, 67], gesture: 'pinch', beats: 2 }
const d = { symbol: 'Dm', notes: [62, 65, 69], gesture: 'fist', beats: 1 }
const hit = (time, id, extras = {}) => ({ time, id, notes: [67, 60, 64], handedness: 'Right', gesture: 'pinch', ...extras })
const start = (options = {}) => {
  const guide = new GhostGuide({ steps: [c, c], bpm: 60, ...options })
  guide.start(0)
  return guide
}

test('a held observation can match perfectly without ever earning a hit', () => {
  const stream = new GestureStream({ source: 'synthetic' })
  const guide = start()
  const edges = []
  stream.subscribe(e => {
    if (e.gesture === 'pinch' && e.phase === 'start') edges.push(e.observationId)
  })
  const size = { width: 960, height: 540 }
  for (let i = 0; i < 42; ++i) {
    const pinch = (i >= 6 && i < 22) || i >= 30 ? 1 : 0
    const hand = syntheticHand({ ...size, ...guide.target, pinch })
    const { hands } = stream.push({ ...size, hands: [hand], timestamp: i * 40 })
    const time = i * .04
    guide.observe({ time, hands })
    if (i === 4) {
      assert.ok(guide.snapshot(time).ready)
      assert.match(guide.snapshot(time).hint, /thumb and index/)
    }
    if (i === 13) {
      assert.equal(guide.snapshot(time).match, 1)
      assert.equal(guide.snapshot(time).hits, 0)
      assert.ok(guide.strike(hit(time, edges[0])))
    }
    if (i === 20) {
      assert.equal(guide.snapshot(time).progress, .5)
      assert.match(guide.snapshot(time).hint, /reset/)
      assert.equal(guide.strike(hit(time, edges[0])), false)
    }
  }
  assert.equal(edges.length, 2)
  assert.ok(guide.strike(hit(1.64, edges[1])))
  assert.equal(guide.snapshot(2).progress, 1)
  assert.ok(guide.snapshot(2).completed)
  assert.equal(guide.strike(hit(3, 80)), false)
  stream.dispose()
})

test('wrong chord, octave, side, gesture, replay and inaudible edges give no credit', () => {
  const guide = start({ leftHanded: true, mode: 'Assisted' })
  const left = { handedness: 'Left' }
  assert.deepEqual(guide.snapshot(0).target, { x: .68, y: .6 })
  assert.equal(guide.strike(hit(.1, 'right')), false)
  assert.match(guide.snapshot(.15).hint, /left/)
  assert.equal(guide.strike(hit(.2, 'fist', { ...left, gesture: 'fist' })), false)
  assert.equal(guide.strike(hit(.3, 'octave', { ...left, notes: [72, 64, 67] })), false)
  assert.equal(guide.strike(hit(.4, 'notes', { ...left, notes: [60, 64] })), false)
  assert.match(guide.snapshot(.41).hint, /Select C/)
  assert.equal(guide.strike(hit(.5, 'notes', left)), false)
  assert.equal(guide.strike(hit(.3, 'late', left)), false)
  for (const extra of [{ phase: 'end' }, { source: 'keyboard' }, { source: 'preview' }, { source: 'synthetic' },
    { source: 'touch' }, { muted: true }, { id: undefined }]) {
    assert.equal(guide.strike(hit(.6, 'skip', { ...left, ...extra })), false)
  }
  assert.equal(guide.snapshot(100).hits, 0)
  assert.ok(guide.strike(hit(100, 'new', left)))
  guide.stop()
  assert.equal(guide.strike(hit(101, 'after', left)), false)
  guide.start(102)
  assert.equal(guide.strike(hit(101, 'old', left)), false)
  assert.equal(guide.snapshot(103).hits, 0)
})

test('timed targets change on half-open beat boundaries and missed targets remain unearned', () => {
  const guide = start({ selfPaced: false, steps: [c, d, c] })
  assert.equal(guide.snapshot(1.999).index, 0)
  assert.equal(guide.snapshot(2).step.symbol, 'Dm')
  assert.equal(guide.snapshot(2).next.symbol, 'C')
  assert.equal(guide.snapshot(2).progress, .4)
  assert.equal(guide.strike(hit(2, 1)), false)
  const extras = { notes: d.notes, gesture: d.gesture }
  assert.ok(guide.strike(hit(2.2, 2, extras)))
  assert.equal(guide.strike(hit(2.8, 3, extras)), false)
  assert.ok(guide.strike(hit(3, 4)))
  assert.equal(guide.snapshot(5).hits, 2)
  assert.equal(guide.snapshot(5).active, false)
  assert.equal(guide.strike(hit(5, 5)), false)
  const offset = start({ selfPaced: false, bpm: 90 })
  offset.start(100)
  assert.equal(offset.snapshot(100 + 4 / 3).index, 1)
  const sparse = start({ selfPaced: false, steps: [c, d, c] })
  assert.equal(sparse.snapshot(120).hits, 0)
  assert.equal(sparse.snapshot(120).progress, 1)
})

test('speed, pause, resume and restart preserve the beat without a frame loop', () => {
  const guide = start({ selfPaced: false })
  guide.setSpeed(2, 1)
  assert.equal(guide.snapshot(1.5).index, 1)
  guide.pause(1.75)
  assert.equal(guide.snapshot(40).beat, 2.5)
  assert.equal(guide.strike(hit(40, 1)), false)
  guide.setSpeed(.5, 41)
  guide.resume(42)
  assert.equal(guide.snapshot(43).beat, 3)
  assert.equal(guide.snapshot(45).completed, true)
  guide.start(77)
  assert.equal(guide.snapshot(77).beat, 0)
  assert.equal(guide.snapshot(77).hits, 0)
  const untimed = start({ selfPaced: false, steps: [{ ...c, beats: null }] })
  assert.equal(untimed.snapshot(120).progress, 0)
  assert.ok(untimed.snapshot(120).selfPaced)
})

test('corrections identify the least complete finger and clear with stale or missing hands', () => {
  const guide = start({ steps: [d, { ...c, gesture: 'openPalm' }] })
  const fingers = [1, 1, 1, 0, 1].map(flexion => ({ flexion, extension: 1 - flexion }))
  const hands = [{ handedness: 'Right', fingers, center: guide.target }]
  guide.observe({ time: 0, hands })
  assert.match(guide.snapshot(0).hint, /Curl your ring finger/)
  assert.equal(guide.snapshot(0).match, .75)
  assert.equal(guide.snapshot(.5).match, 0)
  guide.observe({ time: 1, hands })
  guide.observe({ time: .9, hands: [] })
  assert.ok(guide.strike(hit(1, 42, d)))
  assert.match(guide.snapshot(1).hint, /Extend your index finger/)
  guide.observe({ time: 1.1, hands: [] })
  assert.equal(guide.snapshot(1.1).match, 0)
})

function recordCanvas(width, height) {
  const ops = []
  const ctx = new Proxy({}, { get: (_, key) => (...args) => {
    ops.push([key, ...args])
    return { addColorStop() {} }
  } })
  return { width, height, getContext: () => ctx, ops }
}

test('overlay clears when inactive, mirrors once, and honors guidance and reduced motion', () => {
  const freestyle = start({ mode: 'Freestyle' })
  assert.equal(freestyle.snapshot(0).hint, '')
  assert.equal(freestyle.strike(hit(1, 2)), false)
  const blank = recordCanvas(600, 600)
  drawGuide(blank, freestyle.snapshot(1))
  assert.deepEqual(blank.ops, [['clearRect', 0, 0, 600, 600]])
  for (const [w, h] of [[1280,720],[720,1280],[960,960]]) {
    for (const gesture of ['pinch', 'fist', 'openPalm']) {
      const guide = start({ steps: [{ ...c, gesture }] })
      function render(time, mirror = true) {
        const canvas = recordCanvas(w, h)
        guide.draw(canvas, guide.snapshot(time), { reducedMotion: true, mirror })
        return canvas.ops
      }
      const fixed = render(.1)
      assert.deepEqual(fixed, render(1.5))
      assert.ok(fixed.some(op => op[0] === 'bezierCurveTo'))
      assert.ok(Math.abs(fixed.find(op => op[0] === 'translate')[1] / w - .68) < 1e-9)
      assert.equal(render(0, false).find(op => op[0] === 'translate')[1], w * .32)
    }
  }
  const assisted = recordCanvas(800, 800)
  drawGuide(assisted, start({ mode: 'Assisted' }).snapshot(.6))
  assert.ok(assisted.ops.some(op => op[0] === 'arc'))
  assert.ok(!assisted.ops.some(op => op[0] === 'bezierCurveTo'))
})
