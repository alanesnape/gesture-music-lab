import { DEFAULT_PINCH, validPinchRange } from '../calibration/index.js'

// Hand Landmarker layout: wrist, then five consecutive four-point chains.
// https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web
const DIGITS = ['thumb', 'index', 'middle', 'ring', 'pinky']
const KNUCKLES = [5, 9, 13, 17]
const EPS = 1e-6
const clamp = value => Math.min(1, Math.max(0, value))
const delta = (p, q) => ({ x: p.x - q.x, y: p.y - q.y, z: p.z - q.z })
const norm = v => Math.hypot(v.x, v.y, v.z)
const dot = (p, q) => p.x * q.x + p.y * q.y + p.z * q.z
const cross = (p, q) => ({
  x: p.y * q.z - p.z * q.y,
  y: p.z * q.x - p.x * q.z,
  z: p.x * q.y - p.y * q.x,
})
const angle = (p, q) => Math.atan2(norm(cross(p, q)), dot(p, q))

function unit(v, tolerance = EPS) {
  const length = norm(v)
  if (!Number.isFinite(length) || length <= tolerance) return null
  return { x: v.x / length, y: v.y / length, z: v.z / length }
}

function complete(points) {
  if (!Array.isArray(points) || points.length !== 21) return false
  for (const p of points) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return false
  }
  return true
}

// Estimate size independently in each space. The median limits the effect
// of a single foreshortened span and stays independent of finger positions.
function palmScale(p) {
  return [
    norm(delta(p[5], p[17])),
    norm(delta(p[9], p[0])),
    norm(delta(p[13], p[0])),
  ].sort((a, b) => a - b)[1]
}

function forward(p) {
  const center = { x: 0, y: 0, z: 0 }
  for (const i of KNUCKLES) {
    center.x += p[i].x / 4
    center.y += p[i].y / 4
    center.z += p[i].z / 4
  }
  return delta(center, p[0])
}

// Weiszfeld iteration for the screen-space geometric median of four
// wrist-to-knuckle midpoints. Work in equal units before restoring image y.
function palmCenter(p, scale, aspect) {
  const anchors = KNUCKLES.map(i => ({
    x: (p[i].x + p[0].x) / 2, y: (p[i].y + p[0].y) / 2,
  }))
  let x = anchors.reduce((sum, a) => sum + a.x / 4, 0)
  let y = anchors.reduce((sum, a) => sum + a.y / 4, 0)
  const tolerance = scale * EPS
  for (let step = 0; step < 20; step++) {
    let dx = 0, dy = 0, weight = 0
    for (const a of anchors) {
      const w = 1 / Math.max(tolerance, Math.hypot(a.x - x, a.y - y))
      dx += (a.x - x) * w
      dy += (a.y - y) * w
      weight += w
    }
    x += dx / weight
    y += dy / weight
    if (Math.hypot(dx, dy) <= weight * tolerance) break
  }
  return { x, y: y / aspect }
}

function measureDigit(p, digit, axis, normal, tolerance) {
  const start = 1 + 4 * digit
  const links = [0, 1, 2].map(i => unit(delta(p[start + i + 1], p[start + i]), tolerance))
  if (links.includes(null)) return null
  const [a, b, c] = links

  // A finger can fan out while remaining straight. Project the first link
  // into the flexion plane. The thumb instead swings from its own CMC axis.
  let base
  if (digit === 0) {
    const radial = unit(delta(p[1], p[0]), tolerance)
    if (!radial) return null
    base = angle(radial, a)
  } else {
    const depth = Math.abs(dot(normal, a))
    const reach = dot(axis, a)
    if (Math.hypot(depth, reach) <= EPS) return null
    base = Math.atan2(depth, reach)
  }
  const middle = angle(a, b)
  const distal = angle(b, c)
  // A right angle at the base or a mean right angle at the two remaining
  // joints counts as fully curled. This is a prototype control convention.
  const flexion = clamp(Math.max(base, (middle + distal) / 2) / (Math.PI / 2))
  const extension = 1 - flexion
  return { name: DIGITS[digit], bends: [base, middle, distal], flexion, extension, extended: extension > 0.5 }
}

/**
 * Anatomical handedness and unmirrored sensor coordinates (+y down, +z away).
 * Center is normalized, scale is in image widths, clockwise roll is in radians.
 * World data, when supplied, controls all 3D shape measurements together.
 * A failed calibration (null) or invalid observation returns null.
 * Omit calibration to use prototype defaults. Tracking owns confidence and time.
 */
export function measureHand(hand, { width = 1, height = 1, calibration = DEFAULT_PINCH } = {}) {
  if (!hand || !['Left', 'Right'].includes(hand.handedness) || !complete(hand.landmarks)) return null
  if (hand.worldLandmarks != null && !complete(hand.worldLandmarks)) return null
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null
  if (!validPinchRange(calibration)) return null

  const aspect = height / width
  const image = hand.landmarks.map(({ x, y, z }) => ({ x, y: y * aspect, z }))
  const scale = palmScale(image)
  const projected = forward(image)
  const span = Math.hypot(projected.x, projected.y)
  if (!Number.isFinite(scale) || scale <= EPS || !Number.isFinite(span) || span <= scale * EPS) return null

  const p = hand.worldLandmarks ?? image
  const size = p === image ? scale : palmScale(p)
  if (!Number.isFinite(size) || size <= EPS) return null
  const tolerance = size * EPS
  const axis = unit(forward(p), tolerance)
  const across = unit(delta(p[5], p[17]), tolerance)
  if (!axis || !across) return null
  // Reverse winding on the left so both normals point out of the palm.
  const palmNormal = unit(hand.handedness === 'Right' ? cross(across, axis) : cross(axis, across))
  if (!palmNormal) return null
  const fingers = DIGITS.map((_, i) => measureDigit(p, i, axis, palmNormal, tolerance))
  if (fingers.includes(null)) return null
  const pinchDistance = norm(delta(p[4], p[8])) / size
  const center = palmCenter(image, scale, aspect)
  if (![pinchDistance, center.x, center.y].every(Number.isFinite)) return null

  return {
    center, scale, fingers,
    fingerCount: fingers.filter(f => f.extended).length,
    pinchDistance,
    pinchStrength: clamp((calibration.open - pinchDistance) / (calibration.open - calibration.closed)),
    wristRotation: Math.atan2(projected.x, -projected.y),
    palmNormal,
    palmFacing: Math.abs(palmNormal.z) < 0.5 ? 'edge' : palmNormal.z < 0 ? 'camera' : 'away',
    space: p === image ? 'image' : 'world',
  }
}
