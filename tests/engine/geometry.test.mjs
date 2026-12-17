import test from 'node:test'
import assert from 'node:assert/strict'
import { measureHand } from '../../src/engine/gestures/geometry.js'
import { calibratePinch } from '../../src/engine/calibration/index.js'
import { syntheticHand } from './fixtures.mjs'

function near(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `Expected ${actual} ≈ ${expected}`)
}

test('finger labels, hinge angles and full curl on an articulated chain', () => {
  const open = measureHand(syntheticHand())
  assert.deepEqual(open.fingers.map(f => f.name), ['thumb', 'index', 'middle', 'ring', 'pinky'])
  for (const finger of open.fingers) {
    assert.ok(finger.extension > 0.9)
    near(finger.bends[1], 0)
    near(finger.bends[2], 0)
  }

  const fist = measureHand(syntheticHand({ curl: 1 }))
  for (const finger of fist.fingers) {
    assert.ok(finger.flexion > 0.8)
    near(finger.bends[1], Math.PI / 2) // Synthetic links at 65 and 155 degrees.
    near(finger.bends[2], 65 * Math.PI / 180)
  }
})

test('all 32 binary finger poses on each hand retain their independent counts', () => {
  for (const handedness of ['Left', 'Right']) {
    for (let mask = 0; mask < 32; mask++) {
      const curl = Array.from({ length: 5 }, (_, digit) => (mask >> digit) & 1)
      const hand = syntheticHand({ handedness, curl, yaw: -0.7, rotation: 1.3 })
      const result = measureHand(hand)
      assert.equal(result.fingerCount, curl.filter(c => c === 0).length)
      result.fingers.forEach((finger, i) => {
        assert.equal(finger.extended, !curl[i])
        assert.ok(finger.extension >= 0 && finger.extension <= 1)
        near(finger.flexion + finger.extension, 1)
      })
    }
  }
})

test('translation, palm size, image aspect and clockwise roll preserve 3D shape', () => {
  const pose = { pinch: 0.4, curl: [0, 0, 0.2, 0.6, 0.9] }
  const reference = measureHand(syntheticHand({ ...pose, scale: 0.1 }))
  for (const [width, height] of [[1, 1], [1920, 1080], [480, 640]]) {
    for (const rotation of [-3.1, -Math.PI / 2, 0, Math.PI / 2, 3.1]) {
      for (const scale of [0.05, 0.14]) {
        const options = { width, height, rotation, scale, x: 0.32, y: 0.56 }
        const actual = measureHand(syntheticHand({ ...pose, ...options }), options)
        near(actual.center.x, options.x)
        near(actual.center.y, options.y)
        near(actual.wristRotation, rotation)
        near(actual.scale, reference.scale * scale / 0.1)
        near(actual.pinchDistance, reference.pinchDistance)
        near(actual.pinchStrength, reference.pinchStrength)
        actual.fingers.forEach((f, i) => near(f.extension, reference.fingers[i].extension))
      }
    }
  }
})

test('normal points out of either palm and follows 3D yaw and screen roll', () => {
  for (const handedness of ['Left', 'Right']) {
    for (const world of [true, false]) {
      for (const [yaw, label] of [[0, 'camera'], [Math.PI / 2, 'edge'], [2.8, 'away']]) {
        const rotation = -0.6
        const hand = syntheticHand({ yaw, rotation, handedness, world })
        const { palmNormal, palmFacing } = measureHand(hand)
        near(palmNormal.x, -Math.sin(yaw) * Math.cos(rotation))
        near(palmNormal.y, -Math.sin(yaw) * Math.sin(rotation))
        near(palmNormal.z, -Math.cos(yaw))
        assert.equal(palmFacing, label)
      }
    }
  }
})

test('pinch distance uses depth even if the tips coincide on the screen', () => {
  const hand = syntheticHand({ pinch: 1 })
  const contact = measureHand(hand)
  near(contact.pinchDistance, 0)
  near(contact.pinchStrength, 1)
  hand.landmarks[8].z += contact.scale
  const apart = measureHand(hand)
  near(apart.pinchDistance, 1)
  near(apart.pinchStrength, 0)
})

test('world shape uses meters throughout while center, roll and tracking scale use the image', () => {
  const image = syntheticHand({ x: 0.47, rotation: 0.37, scale: 0.17, pinch: 1 })
  const reference = measureHand(image)
  const world = syntheticHand({ world: true, pinch: 0.6, yaw: 0.3 })
  const expected = measureHand(world)
  const combined = { ...image, worldLandmarks: world.worldLandmarks }
  const actual = measureHand(combined)
  assert.equal(actual.space, 'world')
  assert.equal(reference.space, 'image')
  near(actual.scale, reference.scale)
  near(actual.wristRotation, reference.wristRotation)
  assert.deepEqual(actual.center, reference.center)
  near(actual.pinchDistance, expected.pinchDistance)
  assert.ok(actual.pinchDistance > 0)
  assert.deepEqual(actual.palmNormal, expected.palmNormal)
  assert.deepEqual(actual.fingers, expected.fingers)
})

test('closed, open and intermediate pinches support a personal range', () => {
  const distances = pinch => measureHand(syntheticHand({ pinch })).pinchDistance
  const released = [0.11, 0.10, 0.09, 0.12, 0.08].map(distances)
  const pinched = [0.85, 0.84, 0.87, 0.86, 0.83].map(distances)
  const calibration = calibratePinch(released, pinched)
  near(calibration.open, distances(0.11))
  near(calibration.closed, distances(0.84))
  let last = 0
  for (let n = 0; n <= 20; n++) {
    const pinch = n / 20
    const { pinchStrength } = measureHand(syntheticHand({ pinch }), { calibration })
    assert.ok(pinchStrength >= last && pinchStrength <= 1)
    if (pinch < 0.1) near(pinchStrength, 0)
    if (pinch > 0.85) near(pinchStrength, 1)
    last = pinchStrength
  }
  near(measureHand(syntheticHand({ pinch: 0.475 }), { calibration }).pinchStrength, 0.5)
})

test('calibration excludes invalid inputs, resists extremes and declines overlapping poses', () => {
  const open = Object.freeze([0, 1, 0.9, 1.1, 1, -1, NaN])
  const closed = Object.freeze([0.2, 0.1, 20, 0.1, 0.1, Infinity])
  assert.deepEqual(calibratePinch(open, closed), { open: 0.9, closed: 0.2 })
  assert.equal(calibratePinch(open, closed.slice(0, 4)), null)
  assert.equal(calibratePinch(null, closed), null)
  assert.equal(calibratePinch(open, open), null)
  assert.equal(calibratePinch(closed, open), null)
  assert.equal(calibratePinch([0.3, 0.4, 0.7, 0.8, 0.9], [0.1, 0.2, 0.3, 0.5, 0.6]), null)
})

test('a failed calibration cannot silently re-enable generic pinch detection', () => {
  const hand = syntheticHand({ pinch: 1 })
  const calibration = calibratePinch([], [])
  assert.equal(measureHand(hand, { calibration }), null)
  assert.equal(measureHand(hand, { calibration: undefined }).pinchStrength, 1)
})

test('incomplete, nonfinite, collapsed and collinear observations return null', () => {
  for (const invalid of [null, {}, { ...syntheticHand(), handedness: 'Unknown' }]) {
    assert.equal(measureHand(invalid), null)
  }
  for (const key of ['landmarks', 'worldLandmarks']) {
    for (const damage of [
      p => p.pop(),
      p => { delete p[3] },
      p => { p[16].x = NaN },
      p => { p[2].z = Infinity },
      p => { p[3] = p[4] },
      p => { p[17] = p[5] },
      p => p.fill(p[0]),
      p => p.forEach((point, i) => Object.assign(point, { x: 0.4, y: i / 23, z: 0 })),
    ]) {
      const hand = syntheticHand({ world: key === 'worldLandmarks' })
      damage(hand[key])
      assert.equal(measureHand(hand), null)
    }
  }
  const hand = syntheticHand()
  for (const bad of [
    { width: 0 }, { height: -1 }, { width: Infinity }, { height: NaN },
    { calibration: { open: 0, closed: 0 } }, { calibration: { open: Infinity, closed: 0 } },
  ]) assert.equal(measureHand(hand, bad), null)
})

test('measurement leaves both detector arrays intact', () => {
  const hand = syntheticHand({ world: true, rotation: 0.3, pinch: 0.8 })
  const saved = structuredClone(hand)
  const result = measureHand(hand)
  assert.deepEqual(measureHand(hand), result)
  assert.deepEqual(hand, saved)
})
