// Original, deterministic test skeleton. Lengths are in palm widths.
// Each row contains the digit base, in-plane splay, and three link lengths.
const chains = [
  [0.28, 0.23, 51, 0.35, 0.29, 0.24],
  [0.50, -0.46, 8, 0.38, 0.26, 0.21],
  [1 / 6, -0.54, 2, 0.43, 0.30, 0.23],
  [-1 / 6, -0.54, -3, 0.40, 0.27, 0.21],
  [-0.50, -0.46, -12, 0.32, 0.21, 0.18],
]

// Synthetic contact pose. The thumb and index meet in front of the palm.
// Linear interpolation gives a predictable tip gap for a pinch sweep.
const contact = [
  [0.5, 0.025, -0.22], [0.61, -0.19, -0.4], [0.63, -0.4, -0.495],
  [0.53, -0.739, -0.266], [0.575, -0.633, -0.493], [0.63, -0.4, -0.495],
]

/**
 * Pinch and curl range from 0 to 1. Curl can also be a thumb-to-pinky array.
 * Yaw about the vertical axis precedes clockwise image rotation (both radians).
 */
export function syntheticHand({
  x = 0.5, y = 0.5, handedness = 'Right', score = 0.98, scale = 0.12,
  rotation = 0, yaw = 0, pinch = 0, curl = 0, width = 1, height = 1, world = false,
} = {}) {
  const points = [[0, 0.5, 0]]
  chains.forEach(([u, v, degrees, ...lengths], finger) => {
    let p = [u, v, 0]
    points.push(p)
    const splay = degrees * Math.PI / 180
    const amount = Array.isArray(curl) ? curl[finger] : curl
    lengths.forEach((length, link) => {
      const bend = [65, 155, 220][link] * amount * Math.PI / 180
      const reach = length * Math.cos(bend)
      p = [
        p[0] + reach * Math.sin(splay),
        p[1] - reach * Math.cos(splay),
        p[2] - length * Math.sin(bend),
      ]
      const target = contact[3 * finger + link]
      points.push(target ? p.map((a, i) => a * (1 - pinch) + target[i] * pinch) : p)
    })
  })

  const local = points.map(([u, vertical, w]) => {
    // Place the center of the palm at the origin before rotating it.
    const v = vertical + 0.01
    const lateral = handedness === 'Right' ? u : -u
    const a = lateral * Math.cos(yaw) + w * Math.sin(yaw)
    return [
      a * Math.cos(rotation) - v * Math.sin(rotation),
      a * Math.sin(rotation) + v * Math.cos(rotation),
      w * Math.cos(yaw) - lateral * Math.sin(yaw),
    ]
  })
  const landmarks = local.map(([u, v, w]) => ({
    x: x + scale * u, y: y + scale * v * width / height, z: scale * w,
  }))
  const hand = { handedness, score, landmarks }
  if (world) {
    const origin = [0, 1, 2].map(i => local.reduce((sum, p) => sum + p[i], 0) / local.length)
    hand.worldLandmarks = local.map(([u, v, w]) => ({
      x: (u - origin[0]) * 0.08, y: (v - origin[1]) * 0.08, z: (w - origin[2]) * 0.08,
    }))
  }
  return hand
}
