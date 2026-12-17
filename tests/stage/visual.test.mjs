import assert from 'node:assert/strict'
import { test } from 'node:test'
import { VisualEngine, createProjection, THEMES } from '../../src/engine/visual/index.js'

// Exercise the complete drawing code without a browser or a native graphics package.
function surface() {
  const calls = []
  const operations = ['save', 'restore', 'scale', 'rotate', 'translate', 'setTransform', 'drawImage',
    'beginPath', 'arc', 'fill', 'stroke', 'lineTo', 'moveTo', 'clip', 'fillRect', 'putImageData']
  const gradient = () => ({ addColorStop() {} })
  const ctx = {
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  }
  for (const name of operations) ctx[name] = (...args) => {
    for (const value of args) {
      if (typeof value === 'number') assert.ok(Number.isFinite(value), name)
    }
    if (['arc', 'scale', 'translate', 'drawImage', 'setTransform'].includes(name))
      calls.push([name, ...args])
  }
  return {
    width: 96, height: 64, calls, ownerDocument: { createElement: surface },
    getContext: type => type === '2d' ? ctx : null,
  }
}

const hand = Object.freeze({
  id: 3,
  center: { x: .2, y: .5 },
  gestures: { pinch: true },
  landmarks: Array.from({ length: 21 }, (_, i) => ({ x: i / 32, y: .5 + Math.cos(i) * .1 })),
})
const note = { id: 'c', velocity: .64, note: 60, at: 1 }

test('cover projection mirrors the sensor and crops both portrait and landscape video', () => {
  const wide = { videoWidth: 300, videoHeight: 100 }
  const tall = { videoWidth: 100, videoHeight: 300 }
  const corner = { x: 0, y: 0 }
  assert.deepEqual(createProjection(100, 100, true, wide)(corner), { x: 200, y: 0 })
  assert.deepEqual(createProjection(100, 100, false, wide)(corner), { x: -100, y: 0 })
  assert.deepEqual(createProjection(100, 100, false, tall)(corner), { x: 0, y: -100 })
  assert.deepEqual(createProjection(100, 100)(corner), { x: 100, y: 0 })
})

test('live pixels and landmarks share one mirror and crop, in CSS units at high DPI', () => {
  const canvas = surface()
  const visual = new VisualEngine(canvas)
  visual.resize(200, 100, 2)
  assert.deepEqual([canvas.width, canvas.height], [400, 200])
  const video = { videoWidth: 600, videoHeight: 200, readyState: 2 }
  visual.render({ video, hands: [hand] })
  assert.deepEqual(canvas.calls.slice(0, 4), [
    ['setTransform', 2, 0, 0, 2, 0, 0], ['translate', 100, 50], ['scale', -1, 1],
    ['drawImage', video, -150, -50, 300, 100],
  ])
  assert.deepEqual(canvas.calls.find(([name]) => name === 'arc').slice(1, 3), [250, 60])
  assert.equal(visual.backdrop, null)
})

test('all themes paint without a camera, keep a single cached landscape, and clear it on resize', () => {
  const canvas = surface()
  const visual = new VisualEngine(canvas)
  assert.deepEqual(THEMES, ['Minimal', 'Galaxy', 'Aurora', 'Ink', 'Neon', 'Ocean'])
  for (const theme of THEMES) {
    const before = visual.backdrop
    visual.render({ theme, time: 1 })
    const layer = visual.backdrop
    assert.ok(layer && before !== layer)
    visual.render({ theme, time: 1.2, hands: [hand], notes: [note], beat: 1.25, level: .27 })
    assert.equal(visual.backdrop, layer)
  }
  visual.resize(81, 65, 1.5)
  assert.equal(visual.backdrop, null)
  assert.deepEqual([canvas.width, canvas.height], [122, 98])
  visual.render({ theme: 'unknown' })
  assert.equal(visual.theme, 'Aurora')
  visual.dispose()
  assert.equal(visual.backdrop, null)
  assert.equal(visual.ctx, null)
  visual.render()
})

test('onsets follow the supplied clock, emit once and respect the particle budget', () => {
  const visual = new VisualEngine(surface())
  const scene = { theme: 'Minimal', hands: [hand], notes: [note] }
  visual.render({ ...scene, time: .9 })
  assert.equal(visual.particles.length, 0)
  visual.render({ ...scene, time: 1 })
  const count = visual.particles.length
  assert.ok(count > 0)
  assert.equal(visual.particles[0].x, visual.hands.get(3).anchor.x)
  visual.render({ ...scene, time: 1.1 })
  assert.equal(visual.particles.length, count)
  assert.equal(visual.hands.get(3).history.length, 3)
  visual.render({ theme: 'Minimal', time: 1.2, notes: Array.from({ length: 100 },
    (_, id) => ({ ...note, id, note: id, velocity: 1, at: 1.2 })) })
  assert.equal(visual.hands.size, 0)
  assert.equal(visual.particles.length, 224)
  visual.render({ theme: 'Minimal', time: .3 })
  assert.equal(visual.particles.length, 0)
  assert.equal(visual.keys.size, 0)
})

test('reduced motion removes history and freezes ambient animation while preserving pose and pitch', () => {
  const canvas = surface()
  const visual = new VisualEngine(canvas)
  const scene = { hands: [hand], notes: [note] }
  visual.render({ ...scene, time: 1 })
  canvas.calls.length = 0
  visual.render({ ...scene, time: 1.1, reducedMotion: true })
  assert.equal(visual.particles.length, 0)
  assert.equal(visual.hands.get(3).history.length, 0)
  const still = canvas.calls.splice(0)
  visual.render({ ...scene, time: 1.4, reducedMotion: true, beat: 1.9 })
  assert.deepEqual(canvas.calls, still)
  visual.render({ time: 1.5, hands: [{ id: 7, center: hand.center, gestures: { fist: true } }] })
  assert.equal(visual.hands.get(7).pose, 2)
  visual.reset()
  assert.equal(visual.hands.size, 0)
})

test('pitch, attack velocity, RMS and metrical position modulate the sounding note', () => {
  function sample(noteNumber, velocity, level, beat) {
    const canvas = surface()
    const visual = new VisualEngine(canvas)
    const notes = [{ ...note, note: noteNumber, velocity }]
    visual.render({ time: 1, theme: 'Minimal', notes, level, beat })
    const [, x, y, radius] = canvas.calls.find(([name]) => name === 'arc')
    const count = visual.particles.length
    visual.dispose()
    return { x, y, radius, count }
  }
  const quiet = sample(60, .35, 0, 0)
  const high = sample(72, .35, 0, 0)
  const loud = sample(60, .92, 0, 0)
  const accented = sample(60, .35, .3, 0)
  const offbeat = sample(60, .35, .3, .95)
  assert.ok(high.x > quiet.x && high.y < quiet.y)
  assert.ok(loud.count > quiet.count && loud.radius > quiet.radius)
  assert.ok(accented.radius > quiet.radius && accented.radius > offbeat.radius)
})

test('untimed sustained notes do not re-trigger on every frame and stale trails expire', () => {
  const visual = new VisualEngine(surface())
  const notes = [{ ...note, at: undefined }]
  for (let i = 0; i <= 240; i++) {
    visual.render({ theme: 'Minimal', time: i / 120, hands: [hand], notes })
  }
  assert.equal(visual.particles.length, 0)
  assert.ok(visual.hands.get(3).history.length <= 28)
  visual.render({ time: 2.1, theme: 'Minimal', hands: [hand], mirror: false })
  assert.equal(visual.hands.get(3).history.length, 1)
  visual.render({ time: 2.2, theme: 'Minimal', notes })
  assert.ok(visual.particles.length > 0)
  assert.equal(visual.hands.size, 0)
})
