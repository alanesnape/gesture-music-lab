import { GestureMapper } from '../../src/engine/mapping/index.js'
import { slotAt } from './cues.js'

// Input coordinates are normalized to the visible crop, before mirroring.
// A selection is valid only in a frame with two unambiguous hand identities.
// Neither entering a cell nor enabling audio is a musical attack.
export function createControls({ slots, trigger, release, control, pattern, observe }) {
  let dwell=46
  let capturedAt, candidate, since, selected = null, handId, held, fistsSince, latched = false
  const mapper = new GestureMapper({ send(action) {
    if (action.type === 'control') {
      // Keep the bottom of the workspace audible and avoid a fully closed filter.
      const value = action.name === 'volume' ? .22 + .74 * action.value :
        action.name === 'cutoff' ? 800 + .93 * action.value : action.value
      control({ ...action, value })
    } else if (action.type === 'trigger') {
      if (action.phase === 'end') {
        if (action.id === held) lift()
      } else if (selected !== null && trigger(selected, action, capturedAt)) held = action.id
    }
  } })
  mapper.setRoutes([
    { source: 'pinch', target: 'trigger' },
    { source: 'height', target: 'volume', smoothingMs: 95 },
    { source: 'wristRotation', target: 'cutoff', sensitivity: 1.55 },
    { source: 'speed', target: 'dynamics', sensitivity: 1.4 },
  ])

  function lift() {
    if (held) release(held)
    held = null
  }

  function select({ hands, timestamp }) {
    capturedAt = timestamp / 1000
    const left = hands.find(h => h.handedness === 'Left')
    const right = hands.find(h => h.handedness === 'Right')
    const pair = Boolean(left && right)
    const cell = left ? slotAt(slots(), 1 - left.center.x, left.center.y) : null
    if (handId !== left?.id || candidate !== cell) {
      handId = left?.id
      candidate = cell
      since = timestamp
    }
    const stable = cell != null && timestamp - since >= dwell ? cell : null
    selected = pair ? stable : null
    // A bilateral hold toggles one short phrase. Require a visible release
    // before rearming, so a temporary occlusion cannot toggle it again.
    if (pattern && pair && left.gestures.fist && right.gestures.fist) {
      fistsSince ??= timestamp
      if (!latched && timestamp - fistsSince >= 450) {
        latched = true
        pattern()
      }
    } else {
      fistsSince = undefined
      if (pair && left.gestures.openPalm && right.gestures.openPalm) latched = false
    }
    return stable
  }

  function reset() {
    mapper.reset()
    lift()
    selected = candidate = handId = fistsSince = null
    latched = false
    observe([], null, performance.now() / 1000)
  }

  return {
    reset,
    setDwell(ms) { dwell = ms },
    handle(event) {
      if (event.type === 'reset') return reset()
      if (event.type === 'hand' && event.phase === 'lost') lift()
      if (event.type === 'frame') {
        if (event.ambiguous) event = { ...event, hands: [] }
        const stable = select(event)
        mapper.handle(event)
        // Match the guide against this frame's sound, including a fresh pinch.
        observe(event.hands, stable, capturedAt)
        return
      }
      mapper.handle(event)
    },
  }
}

// Delegate to the rail so replacing the score never leaves old pad listeners.
// Timed holds and keyboard clicks belong to the guide.
export function bindFreePads({ rail, stage, signal, press, lift, canSlide }) {
  let pointer, current, handled = false
  const fits = () => rail.scrollWidth <= rail.clientWidth + 1
  function reset() {
    if (pointer === undefined) return
    pointer = current = undefined
    lift(true)
  }
  function layout() {
    const slide = canSlide() && fits()
    rail.style.touchAction = slide ? 'none' : ''
    if (!slide) reset()
  }
  const resize = new ResizeObserver(layout)
  resize.observe(rail)
  const changes = new MutationObserver(layout)
  changes.observe(rail, { childList: true })
  changes.observe(stage, { attributeFilter: ['data-performance-mode'] })
  layout()

  function play(button) {
    if (button === current || button?.parentElement !== rail || button.disabled) return
    current = button
    press(Array.prototype.indexOf.call(rail.children, button))
  }
  rail.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    handled = false
    const button = event.target.closest('button:enabled')
    // Leave scrolling and tap arbitration to the browser on long mobile lists.
    if (!canSlide() || !button || (!fits() && event.pointerType !== 'mouse')) return
    event.preventDefault()
    button.setPointerCapture(event.pointerId)
    pointer = event.pointerId
    handled = true
    play(button)
  }, { signal })
  rail.addEventListener('pointermove', event => {
    if (pointer !== event.pointerId || rail.style.touchAction !== 'none') return
    play(document.elementFromPoint(event.clientX, event.clientY)?.closest('button'))
  }, { signal })
  rail.addEventListener('pointerup', event => {
    if (pointer !== event.pointerId) return
    pointer = current = undefined
    lift()
  }, { signal })
  rail.addEventListener('click', event => {
    if (!handled || !event.detail) return
    handled = false
    event.preventDefault()
    event.stopPropagation()
  }, { capture: true, signal })
  for (const type of ['pointercancel', 'lostpointercapture']) {
    rail.addEventListener(type, event => { if (pointer === event.pointerId) reset() }, { signal })
  }
  window.addEventListener('blur', reset, { signal })
  signal.addEventListener('abort', () => {
    resize.disconnect()
    changes.disconnect()
    rail.style.touchAction = ''
  }, { once: true })
  return reset
}
