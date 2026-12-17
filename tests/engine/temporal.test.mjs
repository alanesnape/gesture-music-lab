import test from 'node:test'
import assert from 'node:assert/strict'
import { GestureRecognizer, gestureDefaults } from '../../src/engine/gestures/index.js'
import { syntheticHand } from './fixtures.mjs'

const size = { width: 960, height: 540 }
const immediate = { smoothingMs: 0, debounceMs: 0 }
const closed = { pinch: 1 }
const pinchEdges = frame => frame.changes.filter(c => c.gesture === 'pinch').map(c => c.phase)

function camera(options) {
  const engine = new GestureRecognizer(options)
  const frame = (timestamp, ...poses) => engine.update({
    timestamp, ...size,
    hands: poses.map(p => p.landmarks ? p : syntheticHand({ ...size, ...p })),
  })
  return { engine, frame }
}

function close(a, b, tolerance = 1e-8) {
  assert.ok(Math.abs(a - b) < tolerance, `${a} should be near ${b}`)
}

test('pinching on entry stays silent until a stable release, then produces one edge per action', () => {
  const { frame } = camera({ smoothingMs: 0, debounceMs: 40 })
  for (const t of [0, 10, 75, 100]) {
    const sample = frame(t, closed)
    assert.equal(sample.hands[0].pinchStrength, 1)
    assert.equal(sample.hands[0].gestures.pinch, false)
    assert.equal(sample.hands[0].pinchReady, false)
    assert.deepEqual(sample.changes.map(c => c.phase), t ? [] : ['found'])
  }
  frame(120, {})
  frame(150, closed)
  assert.deepEqual(pinchEdges(frame(201, closed)), [])
  frame(230, {})
  assert.equal(frame(271, {}).hands[0].pinchReady, true)
  assert.deepEqual(pinchEdges(frame(290, closed)), [])
  const attack = frame(330, closed)
  assert.deepEqual(pinchEdges(attack), ['start'])
  assert.ok(attack.hands[0].pinchRate > 0)
  // The noisy sweep remains between the two thresholds. A single full
  // release is insufficient, even when followed by a long hold.
  for (const [t, pinch] of [[380, .55], [440, .62], [500, 0], [520, .55], [600, 1]]) {
    const sample = frame(t, { pinch })
    assert.equal(sample.hands[0].gestures.pinch, true)
    assert.deepEqual(pinchEdges(sample), [])
  }
  frame(620, {})
  const release = frame(660, {})
  assert.deepEqual(pinchEdges(release), ['end'])
  assert.ok(release.hands[0].pinchRate < 0)
  frame(680, closed)
  assert.deepEqual(pinchEdges(frame(720, closed)), ['start'])
})

test('open palm and fist require evidence across time and never overlap pinch', () => {
  const { frame } = camera()
  assert.equal(frame(0, {}).hands[0].gestures.openPalm, false)
  assert.equal(frame(50, {}).hands[0].gestures.openPalm, true)
  frame(65, { curl: 1 })
  frame(80, {})
  assert.equal(frame(130, {}).hands[0].gestures.openPalm, true)
  const events = []
  for (const t of [150, 180, 210, 240, 270, 300]) {
    const sample = frame(t, { curl: 1 })
    events.push(...sample.changes.map(c => [c.gesture, c.phase]))
    assert.ok(Object.values(sample.hands[0].gestures).filter(Boolean).length <= 1)
  }
  assert.deepEqual(events, [['openPalm', 'end'], ['fist', 'start']])
  assert.deepEqual(frame(350, { curl: 1 }).hands[0].gestures,
    { pinch: false, openPalm: false, fist: true })
})

test('low confidence, invalid observations and non-increasing times cannot advance a gesture', () => {
  const { frame } = camera({ ...immediate, minScore: .8 })
  const initial = frame(10, { score: .8 })
  for (const t of [10, 9, -1, NaN, Infinity]) assert.equal(frame(t, closed), null)
  const weak = frame(20, { score: .79, ...closed })
  assert.deepEqual(weak.hands, [])
  assert.deepEqual(weak.changes, [])
  const bad = syntheticHand({ ...size, ...closed })
  bad.landmarks[8].x = NaN
  assert.deepEqual(frame(30, bad).hands, [])
  const restored = frame(40, closed)
  assert.equal(restored.hands[0].id, initial.hands[0].id)
  assert.equal(restored.hands[0].gestures.pinch, false)
  assert.deepEqual(pinchEdges(restored), [])
})

test('occlusion freezes a hold, resets motion and never bridges partial presses', () => {
  const { frame } = camera({ smoothingMs: 0, debounceMs: 25 })
  const { id } = frame(0, {}).hands[0]
  frame(30, {})
  frame(40, closed)
  frame(50)
  assert.deepEqual(pinchEdges(frame(80, closed)), [])
  assert.deepEqual(pinchEdges(frame(115, closed)), [])
  frame(125, {})
  frame(155, {})
  frame(165, closed)
  assert.deepEqual(pinchEdges(frame(190, closed)), ['start'])
  const absent = frame(245)
  assert.deepEqual(absent.hands, [])
  assert.deepEqual(absent.changes, [])
  const back = frame(280, { x: .56, ...closed })
  assert.deepEqual(back.changes, [])
  assert.equal(back.hands[0].id, id)
  assert.equal(back.hands[0].gestures.pinch, true)
  assert.deepEqual(back.hands[0].velocity, { x: 0, y: 0, speed: 0 })
  assert.equal(back.hands[0].pinchRate, 0)
})

test('an empty watchdog frame expires a hold exactly once and reacquisition requires release', () => {
  const { frame } = camera({ ...immediate, lostAfterMs: 100 })
  const { id } = frame(0, {}).hands[0]
  assert.deepEqual(pinchEdges(frame(10, closed)), ['start'])
  assert.deepEqual(frame(109).changes, [])
  assert.deepEqual(frame(110).changes, [
    { type: 'gesture', phase: 'end', gesture: 'pinch', reason: 'timeout', id, handedness: 'Right' },
    { type: 'hand', phase: 'lost', reason: 'timeout', id, handedness: 'Right' },
  ])
  assert.deepEqual(frame(130).changes, [])
  const back = frame(160, closed)
  assert.notEqual(back.hands[0].id, id)
  assert.deepEqual(back.changes.map(c => c.phase), ['found'])
  assert.deepEqual(pinchEdges(frame(220, closed)), [])
  frame(230, {})
  assert.deepEqual(pinchEdges(frame(240, closed)), ['start'])
})

test('a stalled stream expires before matching, and reset releases once and permits a new clock', () => {
  const { frame, engine } = camera(immediate)
  frame(25, {})
  frame(70, closed)
  const stalled = frame(70 + gestureDefaults.lostAfterMs, closed)
  assert.deepEqual(stalled.changes.map(c => c.phase), ['end', 'lost', 'found'])
  assert.deepEqual(pinchEdges(stalled), ['end'])
  frame(300, {})
  frame(330, closed)
  const end = engine.reset('stop')
  assert.deepEqual(end.map(c => [c.phase, c.reason]), [['end', 'stop'], ['lost', 'stop']])
  assert.deepEqual(engine.reset(), [])
  const restart = frame(0, closed)
  assert.notEqual(restart.hands[0].id, end[0].id)
  assert.deepEqual(pinchEdges(restart), [])
})

test('hand IDs survive reversed arrays, crossing, wrong labels and coincident centers', () => {
  const { frame } = camera({ smoothingMs: 0 })
  const ids = new Map()
  for (let i = 0; i <= 12; i++) {
    const x = .2 + .05 * i
    const a = syntheticHand({ ...size, x, handedness: 'Left', pinch: i >= 5 ? 1 : 0 })
    const b = syntheticHand({ ...size, x: 1 - x, handedness: 'Right' })
    if (i >= 4 && i <= 8) [a.handedness, b.handedness] = [b.handedness, a.handedness]
    const sample = frame(30 * i, ...(i % 2 ? [a, b] : [b, a]))
    assert.deepEqual(pinchEdges(sample), [])
    if (i === 6) {
      assert.equal(sample.ambiguous, true)
      assert.deepEqual(sample.hands, [])
      assert.equal(sample.distance, null)
      continue
    }
    assert.equal(sample.hands.length, 2)
    for (const hand of sample.hands) {
      if (!i) ids.set(hand.handedness, hand.id)
      assert.equal(hand.id, ids.get(hand.handedness))
      close(hand.center.x, hand.handedness === 'Left' ? x : 1 - x)
    }
  }
  assert.equal(ids.size, 2)
})

test('noisy crossings retain ownership at six irregular sample rates', t => {
  let accepted = 0, withheld = 0
  for (const fps of [15, 24, 30, 60, 90, 120]) {
    for (let trial = 1; trial <= 50; trial++) {
      const engine = new GestureRecognizer({ smoothingMs: 0 })
      let seed = trial
      const random = () => {
        seed = seed * 16807 % 2147483647
        return seed / 2147483647
      }
      let owner
      // 20% timing jitter, ±0.004 image-width noise, and detector label
      // swaps concentrated in the interval containing the crossing.
      for (let ms = 0; ms <= 1000; ms += 1000 / fps * (.8 + .4 * random())) {
        const x = .18 + ms * .00064
        const a = syntheticHand({ x: x + .008 * (random() - .5), handedness: 'Left' })
        const b = syntheticHand({ x: 1 - x + .008 * (random() - .5), handedness: 'Right' })
        if (ms > 370 && ms < 630 && random() < .6) {
          [a.handedness, b.handedness] = [b.handedness, a.handedness]
        }
        const hands = random() < .5 ? [a, b] : [b, a]
        const sample = engine.update({ timestamp: ms, width: 1, height: 1, hands })
        if (sample.ambiguous) {
          withheld++
          assert.equal(sample.hands.length, 0)
          continue
        }
        accepted++
        assert.equal(sample.hands.length, 2)
        const left = sample.hands.find(h => h.handedness === 'Left')
        owner ??= left.id
        assert.equal(left.id, owner)
        close(left.center.x, x, .005)
      }
    }
  }
  assert.ok(accepted > 5 * withheld && withheld > 0)
  t.diagnostic(`${accepted} matched frames, ${withheld} ambiguous frames withheld`)
})

test('one ambiguous detection between stationary palms freezes both tracks', () => {
  const { frame } = camera(immediate)
  const left = { x: .42, handedness: 'Left' }
  const right = { x: .58, handedness: 'Right' }
  const ids = frame(0, left, right).hands.map(h => h.id)
  const uncertain = frame(40, closed)
  assert.equal(uncertain.ambiguous, true)
  assert.deepEqual(uncertain.changes, [])
  const back = frame(70, left, right)
  assert.deepEqual(back.hands.map(h => h.id), ids)
  assert.deepEqual(back.changes, [])
})

test('labels alone cannot resolve two identical predictions', () => {
  const { frame } = camera(immediate)
  const left = x => ({ x, handedness: 'Left' })
  const right = x => ({ x, handedness: 'Right' })
  const initial = frame(0, left(.30), right(.70))
  frame(40, left(.40), right(.60))
  const tied = frame(80, { ...left(.45), ...closed }, right(.55))
  assert.equal(tied.ambiguous, true)
  assert.deepEqual(tied.hands, [])
  assert.deepEqual(tied.changes, [])
  const clear = frame(120, right(.4), left(.6))
  assert.deepEqual(clear.hands.map(h => h.id), initial.hands.map(h => h.id))
  close(clear.hands[0].center.x, .6)
})

test('duplicate labels cannot create duplicate owners during absence or on entry', () => {
  const { frame } = camera(immediate)
  const left = { x: .18, handedness: 'Left' }
  const right = { x: .84, handedness: 'Right' }
  const extra = { x: .67, handedness: 'Right' }
  assert.equal(frame(0, extra, right).ambiguous, true)
  const owner = frame(10, left).hands[0]
  const collision = frame(40, extra, right)
  assert.equal(collision.ambiguous, true)
  assert.deepEqual(collision.changes, [])
  const both = frame(70, left, right)
  assert.equal(both.hands.length, 2)
  assert.equal(both.hands[0].id, owner.id)
  assert.deepEqual(both.changes.filter(c => c.type === 'hand').map(c => c.handedness), ['Right'])
  const weak = frame(100, { ...left, handedness: 'Right', score: .4, ...closed }, right)
  assert.deepEqual(weak.hands.map(h => h.handedness), ['Right'])
  const jitter = frame(130, { ...left, handedness: 'Right', score: .61, ...closed }, right)
  assert.deepEqual(jitter.hands.map(h => h.handedness), ['Left', 'Right'])
  assert.equal(jitter.hands[0].id, owner.id)
  assert.deepEqual(pinchEdges(jitter), [])
})

test('distance and movement honor the sensor aspect ratio and capture time', () => {
  const { frame } = camera({ ...immediate, velocitySmoothingMs: 0 })
  const left = { x: .25, y: .25, handedness: 'Left' }
  const right = { x: .55, y: .65, handedness: 'Right' }
  const pair = frame(0, left, right)
  const ratio = size.height / size.width
  close(pair.distance, Math.hypot(.3, .4 * ratio))
  const moved = frame(100, { ...left, x: .35, y: .20 })
  assert.equal(moved.distance, null)
  const { velocity, movement } = moved.hands[0]
  close(velocity.x, 1)
  close(velocity.y, -.5)
  close(velocity.speed, Math.hypot(1, -.5 * ratio))
  assert.deepEqual(movement, { horizontal: 'right', vertical: 'up' })
  const reversed = frame(200, left)
  assert.deepEqual(reversed.hands[0].movement, { horizontal: 'left', vertical: 'down' })
  const stopped = frame(250, left)
  assert.deepEqual(stopped.hands[0].movement, { horizontal: 'still', vertical: 'still' })
  assert.deepEqual(stopped.changes.map(c => [c.handedness, c.phase]),
    [['Right', 'end'], ['Right', 'lost']])
  assert.deepEqual(frame(260, left).changes, [])
})

test('time-based smoothing rejects synthetic tremor and gives the same step response at two rates', () => {
  const { frame } = camera({ smoothingMs: 50 })
  const baseline = frame(0, {}).hands[0].center.x
  for (let i = 1; i <= 60; i++) {
    const jitter = i % 2 ? .015 : -.015
    const sample = frame(i * 16, { x: .5 + jitter, pinch: .53 + jitter })
    assert.ok(Math.abs(sample.hands[0].center.x - baseline) < .006)
    assert.deepEqual(pinchEdges(sample), [])
  }
  function step(dt) {
    const { frame } = camera({ smoothingMs: 50 })
    frame(0, {})
    let position
    for (let t = dt; t <= 100; t += dt) position = frame(t, { x: .6 }).hands[0].center.x
    return position
  }
  close(step(20), step(50))
  close(step(20), baseline + .1 * (1 - Math.exp(-2)))
})

test('default filters report one pinch cycle in world space at every sample rate', () => {
  for (const fps of [15, 24, 30, 60, 90, 120]) {
    const { frame } = camera()
    const edges = []
    for (let i = 0; i < 2 * fps; i++) {
      const ms = i * 1000 / fps
      const sample = frame(ms, { world: true, pinch: ms >= 500 && ms < 1250 ? 1 : 0 })
      assert.equal(sample.hands[0].space, 'world')
      for (const phase of pinchEdges(sample)) edges.push({ phase, ms })
    }
    assert.deepEqual(edges.map(e => e.phase), ['start', 'end'])
    assert.ok(edges[0].ms >= 500 && edges[0].ms < 625)
    assert.ok(edges[1].ms >= 1250 && edges[1].ms < 1375)
  }
})

test('session calibration, hysteresis options and output isolation', () => {
  const { frame } = camera({ ...immediate, calibration: { open: .8, closed: .4 }, pinchEnter: .7 })
  const initial = frame(0, {})
  initial.hands[0].center.x = NaN
  initial.hands[0].landmarks[0].y = NaN
  initial.hands[0].velocity.speed = NaN
  const calibrated = frame(45, { pinch: .5 })
  assert.ok(calibrated.hands[0].pinchStrength > .7)
  assert.deepEqual(pinchEdges(calibrated), ['start'])
  assert.ok(Number.isFinite(calibrated.hands[0].velocity.speed))
  const failedFit = camera({ calibration: null })
  assert.deepEqual(failedFit.frame(0, {}).hands, [])
  assert.deepEqual(failedFit.frame(60, closed).changes, [])
  assert.throws(() => new GestureRecognizer({ pinchExit: .8 }), RangeError)
  assert.throws(() => new GestureRecognizer({ smoothingMs: -1 }), RangeError)
  assert.throws(() => new GestureRecognizer({ lostAfterMs: 0 }), RangeError)
})
