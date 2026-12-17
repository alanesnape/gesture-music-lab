// Exponential smoothing parameterized by elapsed milliseconds. A constant
// input covers 1 − exp(−1) of the gap in one time constant at any frame rate.
export function gain(dt, timeConstant) {
  return timeConstant === 0 ? 1 : -Math.expm1(-dt / timeConstant)
}

export function blend(a, b, weight) {
  return a + (b - a) * weight
}

export function filterPoints(previous, points, weight) {
  return points?.map(({ x, y, z }, i) => {
    if (!previous || weight === 1) return { x, y, z }
    const p = previous[i]
    return { x: blend(p.x, x, weight), y: blend(p.y, y, weight), z: blend(p.z, z, weight) }
  })
}

// A changed candidate restarts its observation interval. Passing null
// cancels it immediately, including on a single missing or uncertain frame.
export class Debounce {
  value = null

  update(value, now, duration) {
    if (this.value !== value) {
      this.value = value
      this.since = now
    }
    return value !== null && now - this.since >= duration
  }
}
