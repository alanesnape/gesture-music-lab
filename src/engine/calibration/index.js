// Prototype range in palm lengths, chosen for synthetic sweeps only.
export const DEFAULT_PINCH = Object.freeze({ open: 0.9, closed: 0.1 })

function samples(input) {
  if (!Array.isArray(input)) return []
  return input.filter(d => Number.isFinite(d) && d >= 0).sort((a, b) => a - b)
}

function quantile(sorted, q) {
  const position = (sorted.length - 1) * q
  const i = Math.floor(position)
  return sorted[i] + (sorted[Math.ceil(position)] - sorted[i]) * (position - i)
}

export function validPinchRange(range) {
  if (range == null) return false
  const { open, closed } = range
  return Number.isFinite(open) && Number.isFinite(closed) && closed >= 0 && open - closed > 1e-6
}

/**
 * Fit an interval between the inner quartiles of two labeled poses.
 * Five samples let each quartile exclude at least one extreme observation.
 * A null fit requests a new sweep. The caller owns the session calibration.
 */
export function calibratePinch(openDistances, closedDistances) {
  const released = samples(openDistances)
  const pinched = samples(closedDistances)
  if (released.length < 5 || pinched.length < 5) return null
  const range = { open: quantile(released, 0.25), closed: quantile(pinched, 0.75) }
  return validPinchRange(range) ? range : null
}
