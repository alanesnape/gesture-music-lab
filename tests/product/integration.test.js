import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, access } from 'node:fs/promises'
import { createControls } from '../../assets/lab/controls.js'
import { assets } from '../../assets/lab/live.js'
import { templates } from '../../assets/lab/catalog.js'
import { initial, itemFor, normalizeLibrary, restoreSettings, preservesFields } from '../../assets/lab/library.js'
import { slotCenter } from '../../assets/lab/cues.js'
import { GestureStream } from '../../src/engine/events/index.js'
import { syntheticHand } from '../engine/fixtures.mjs'

test('the static app references only the new runtime and preserves required notices', async () => {
  const root = new URL('../../', import.meta.url)
  const text = path => readFile(new URL(path, root), 'utf8')
  const files = ['index.html','assets/fullscreen.js']
  for (const dir of ['assets/lab/', 'src/engine/']) {
    for (const name of await readdir(new URL(dir,root), { recursive: true })) {
      if (/\.(?:js|css)$/.test(name)) files.push(dir+name)
    }
  }
  for (const file of files) {
    assert.doesNotMatch(await text(file), /(?:assets|\.\.)\/(?:guide\/|(?:instrument|visuals|music)\.js)|\b(?:SynthEngine|attachInstrument|auditionPose)\b/, file)
  }
  for (const path of ['assets/music.js','assets/instrument.js','assets/visuals.js','assets/guide']) {
    await assert.rejects(access(new URL(path, root)), { code: 'ENOENT' })
  }
  for (const path of ['.nojekyll','LICENSE','assets/lab/LUCIDE-LICENSE.txt']) await access(new URL(path, root))
  assert.match(await text('index.html'), /Eric Wei/)
  const {version} = JSON.parse(await text('package-lock.json')).packages['node_modules/@mediapipe/tasks-vision']
  assert.ok([assets.module, assets.wasm].every(url => url.startsWith('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + version + '/')))
})

test('v1 settings adapter fills only missing controls without mutating saved inputs', () => {
  for (const song of templates) {
    const item = itemFor(song, { shift: -3, tone: 'brightSynth' })
    const raw = structuredClone(item)
    const [version] = normalizeLibrary({ versions: [item] }).versions
    assert.deepEqual(version.settings, { ...initial(song), ...item.settings })
    assert.deepEqual(item, raw)
    assert.ok(preservesFields(item, version))
    assert.equal(restoreSettings(song, { rate: 100 }), null)
    assert.equal(restoreSettings(song, { tone: 'missing' }), null)
    const unknown = { ...item, extra: 'retained' }
    const skipped = []
    assert.equal(normalizeLibrary({ versions: [unknown] }, skipped).versions.length, 0)
    assert.deepEqual(skipped[0].value, unknown)
  }
})

function play() {
  const attacks = [], releases = [], patterns = [], errors = []
  const input = createControls({
    slots: () => 7, trigger(slot, action, time) { attacks.push({slot, action, time}); return true },
    release: id => releases.push(id), control() {}, observe() {}, pattern: () => patterns.push(1),
  })
  const stream = new GestureStream({ onListenerError: error => errors.push(error) })
  stream.subscribe(input.handle)
  let time = 0
  function frame({ slot = 1, pinch = 0, curl = 0, left = true, right = true, count = 1 } = {}) {
    const p = slotCenter(slot,7)
    const hands = [
      left && syntheticHand({ handedness: 'Left', x:1-p.x, y:p.y, curl, scale:.065 }),
      right && syntheticHand({ handedness: 'Right', x:.22, y:.56, pinch, curl }),
    ].filter(Boolean)
    for (let i=0; i<count; i++) {
      time += 40
      stream.push({ timestamp:time, hands, width:1, height:1 })
      if (errors.length) throw errors[0]
    }
    return time / 1000
  }
  return { frame, attacks, releases, patterns, stream }
}

test('a fresh pinch on a stable target emits one capture-time attack and releases on left hand loss', () => {
  const { frame, attacks, releases } = play()
  frame({ count:6 })
  let time
  for (let n=0; n<10 && !attacks.length; n++) time = frame({ pinch:1 })
  assert.equal(attacks[0].slot, 1)
  assert.equal(attacks[0].time, time)
  frame({ slot:4, pinch:1, count:12 })
  assert.equal(attacks.length, 1)
  frame({ left:false, pinch:1, count:8 })
  assert.deepEqual(releases, [attacks[0].action.id])
  frame({ slot:4, pinch:1, count:10 })
  assert.equal(attacks.length, 1)
})

test('an unpaired attack never starts later when the other hand appears', () => {
  const { frame, attacks } = play()
  frame({ left:false, count:6 })
  frame({ left:false, pinch:1, count:6 })
  frame({ pinch:1, count:12 })
  assert.equal(attacks.length, 0)
  frame({ count:6 })
  frame({ pinch:1, count:6 })
  assert.equal(attacks.length, 1)
})

test('bilateral phrase needs dwell and rearming, including across brief tracking gaps', () => {
  const { frame, patterns, attacks } = play()
  frame({ count:4 })
  frame({ curl:1, count:6 })
  assert.equal(patterns.length, 0)
  frame({ curl:1, count:25 })
  frame({ left:false, right:false, count:2 })
  frame({ curl:1, count:25 })
  assert.equal(patterns.length, 1)
  frame({ count:8 })
  frame({ curl:1, count:25 })
  assert.equal(patterns.length, 2)
  assert.equal(attacks.length, 0)
})
