// Input names belong to the gesture adapter. Output names belong to the player.
export const GESTURE_SOURCES = Object.freeze(['pinch', 'openPalm', 'fist'])
export const CONTINUOUS_SOURCES = Object.freeze([
  'height', 'x', 'pinchDistance', 'wristRotation', 'speed', 'fingerCount', 'distance',
])
export const CONTROL_TARGETS = Object.freeze([
  'volume', 'cutoff', 'bend', 'width', 'pan', 'delay', 'reverb', 'dynamics',
])

export function inRange(name, value, min, max) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be in [${min}, ${max}]`)
  }
  return value
}

export function route({
  source, hand = 'Right', target, sensitivity = 1, deadZone = 0.03,
  smoothingMs = 60, invert = false, index = 0, patterns,
}) {
  const discrete = GESTURE_SOURCES.includes(source)
  const byShape = source === 'fingerPattern' && target === 'select'
  if (!discrete && !byShape && !CONTINUOUS_SOURCES.includes(source)) throw new TypeError('Unknown gesture source')
  if (target !== 'select' && !(discrete ? target === 'trigger' : CONTROL_TARGETS.includes(target))) {
    throw new TypeError(`Cannot map ${source} to ${target}`)
  }
  if (source === 'distance') hand = 'Both'
  if (hand !== 'Left' && hand !== 'Right' && !(hand === 'Both' && source === 'distance')) {
    throw new TypeError('Expected Left or Right')
  }
  if (typeof invert !== 'boolean') throw new TypeError('Expected boolean invert')
  if (!Number.isInteger(index)) throw new TypeError('Expected integer index')
  inRange('index', index, 0, 127)
  inRange('sensitivity', sensitivity, 0.1, 4)
  inRange('deadZone', deadZone, 0, 0.49)
  inRange('smoothingMs', smoothingMs, 0, 1000)
  const binding = { source, hand, target, sensitivity, deadZone, smoothingMs, invert, index }
  if (byShape) {
    const entries = Object.entries(patterns ?? {})
    if (!entries.length || entries.some(([bits, slot]) => !/^[01]{5}$/.test(bits) ||
        !Number.isInteger(slot) || slot < 0 || slot > 127)) throw new RangeError('Expected five binary digits and a valid chord slot')
    binding.patterns = Object.freeze(Object.fromEntries(entries))
  }
  return Object.freeze(binding)
}

function profile(...controls) {
  return Object.freeze([
    route({ source: 'pinch', hand: 'Right', target: 'trigger' }),
    route({ source: 'fingerCount', hand: 'Left', target: 'select', smoothingMs: 90 }),
    ...controls,
  ])
}

function right(source, target, settings) {
  return route({ hand: 'Right', source, target, ...settings })
}

function left(source, target, settings) {
  return route({ hand: 'Left', source, target, ...settings })
}

// Each preset owns a complete, immutable list. Edits use mapper.routes.
export const MAPPING_PRESETS = Object.freeze({
  Beginner: profile(
    right('height', 'volume', { smoothingMs: 110 }),
  ),
  Expressive: profile(
    right('height', 'volume'),
    left('pinchDistance', 'cutoff'),
    right('wristRotation', 'bend', { deadZone: 0.08, sensitivity: 0.4 }),
    right('speed', 'dynamics', { smoothingMs: 35 }),
    left('distance', 'width'),
  ),
  'Free Play': profile(
    right('x', 'pan'),
    right('speed', 'dynamics'),
    left('height', 'cutoff'),
    left('distance', 'reverb', { sensitivity: 0.65 }),
  ),
  'Virtual Cello': profile(
    right('height', 'volume', { smoothingMs: 85 }),
    left('wristRotation', 'bend', { sensitivity: 0.17, deadZone: 0.04, smoothingMs: 24 }),
    right('speed', 'dynamics', { sensitivity: 1.4, smoothingMs: 30 }),
    left('pinchDistance', 'cutoff', { sensitivity: 0.78 }),
  ),
  'Electronic Performance': profile(
    right('height', 'volume'),
    left('pinchDistance', 'cutoff', { sensitivity: 1.2, smoothingMs: 35 }),
    right('wristRotation', 'bend', { sensitivity: 1.25 }),
    right('x', 'pan'),
    left('distance', 'width'),
    left('height', 'delay', { sensitivity: 0.75 }),
    left('wristRotation', 'reverb', { sensitivity: 0.7 }),
  ),
})
