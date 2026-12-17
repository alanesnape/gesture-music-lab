import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { run } from './browser.mjs'
import { assets } from '../../assets/lab/live.js'
import { slotCenter } from '../../assets/lab/cues.js'
import { templates } from '../../assets/lab/catalog.js'
import { arrange } from '../../assets/lab/arrange.js'
import { syntheticHand } from '../engine/fixtures.mjs'

const hosted = process.argv.includes('--cdn')
const root = new URL('../../', import.meta.url)
const score = arrange(templates.find(t => t.id === 'blue-hour'))
const [first, second] = score.steps
const image = (slot, pinch, width, height) => {
  const { x, y } = slotCenter(slot, first.slots)
  return [
    syntheticHand({ handedness: 'Left', x: 1 - x, y, width, height, scale: .065 }),
    syntheticHand({ handedness: 'Right', x: .28, y: .54, pinch, width, height }),
  ]
}

await run(async ({ browser, baseURL }) => {
  const errors = [], blocked = [], downloads = []
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', msg => { if (msg.text().includes('Performance input failed')) errors.push(msg.text()) })
  const get = selector => page.locator(selector)
  const click = selector => get(selector).click()
  const wait = selector => get(selector).first().waitFor({ state: 'attached' })
  const status = async (selector, content) => {
    await page.waitForFunction(([s, c]) => document.querySelector(s)?.textContent.includes(c), [selector, content])
  }
  let network = 'block'
  await context.route('**/*', route => {
    const req = route.request(), url = req.url()
    if (url.startsWith(baseURL) && !/assets\/(?:guide\/|(?:instrument|visuals|music)\.js)/.test(url)) {
      return route.continue()
    }
    const wasm = url.startsWith(assets.wasm + '/') && /^vision_wasm_(?:module_|nosimd_)?internal\.(js|wasm)$/.test(url.split('/').at(-1))
    if (network !== 'block' && req.method() === 'GET' && (wasm || [assets.module,assets.model].includes(url))) {
      downloads.push(url)
      if (network === 'offline') return route.abort()
      if (hosted) return route.continue()
      const name = url === assets.model ? '.gesture-models/hand_landmarker-float16-v1.task' :
        'node_modules/@mediapipe/tasks-vision/' + (wasm ? 'wasm/' : '') + url.split('/').at(-1)
      return route.fulfill({ path: fileURLToPath(new URL(name, root)), headers: { 'Access-Control-Allow-Origin': '*' } })
    }
    blocked.push(url)
    return route.abort()
  })

  // Chromium generates synthetic devices. No test asks for hardware access.
  await page.addInitScript(() => {
    window.tracks = []
    window.graphs = []
    window.captures = []
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async constraints => {
      if (constraints.video && window.denyCamera || constraints.audio && window.denyMic) {
        throw new DOMException('Blocked for testing', 'NotAllowedError')
      }
      const stream = await get(constraints)
      tracks.push(...stream.getTracks())
      if (window.delayed) await new Promise(resolve => { window.permit = resolve })
      return stream
    }
    const drawImage = CanvasRenderingContext2D.prototype.drawImage
    const uiSources = new WeakSet()
    CanvasRenderingContext2D.prototype.drawImage = function(source, ...args) {
      if (source instanceof HTMLCanvasElement && (source.id || uiSources.has(source))) uiSources.add(this.canvas)
      return drawImage.call(this, source, ...args)
    }
    window.cleanCaptures = () => captures.every(canvas => !uiSources.has(canvas) && !canvas.id && !canvas.isConnected)
    const capture = HTMLCanvasElement.prototype.captureStream
    HTMLCanvasElement.prototype.captureStream = function(...args) {
      captures.push(this)
      const stream = capture.apply(this, args)
      tracks.push(...stream.getTracks())
      return stream
    }
    window.AudioContext = class extends AudioContext {
      constructor(...args) { super(...args); graphs.push(this) }
    }
  })
  const closed = () => page.waitForFunction(() =>
    tracks.every(t => t.readyState === 'ended') && graphs.every(a => a.state === 'closed'))
  const go = async route => {
    await page.goto(baseURL + '#' + route)
    await wait('body[data-page="' + route.split('/')[0] + '"]')
  }
  await go('perform/blue-hour')
  assert.deepEqual(await page.evaluate(() => [tracks.length, graphs.length]), [0,0])
  await page.evaluate(() => { window.denyCamera = true })
  await click('#sessionToggle')
  await status('#startupStatus', 'blocked')
  await click('#gsPads button:first-child')
  await status('#chordDisplay', first.chord)
  assert.equal(await get('#gsPads [aria-current]').innerText(), first.chord)
  assert.equal(downloads.length, 0)
  await page.evaluate(() => { window.denyCamera = false })
  network = 'offline'
  await click('#cameraToggle')
  await status('#startupStatus', 'load hand tracking')
  await page.waitForFunction(() => tracks.every(t => t.readyState === 'ended'))
  console.log('✓ No devices at mount, permission denial, playable pads without scoring, failed tracker closes camera')

  network = 'model'
  await click('#cameraToggle')
  await page.waitForFunction(() => /[1-9]\d* fps/.test(document.querySelector('#trackingStatus').textContent), null, {timeout:45000})
  assert.ok(downloads.some(url => url.endsWith('.wasm')))
  await click('#cameraToggle')
  await go('studio')
  await closed()
  console.log('✓ Hand Landmarker SDK, model digest, WASM, real inference on fake camera and teardown', hosted ? '(CDN)' : '(offline mirror)')
  network = 'block'

  // Substitute only the detector output. The real camera owner, frame pump,
  // recognizer, mapper, audio, GhostGuide, renderer and recorder run unchanged.
  await context.route(baseURL + 'src/engine/tracking/index.js', route => route.fulfill({
    contentType: 'text/javascript', body: `export async function createTracker() {
      return { execution:'main', delegate:'fixture', close(){}, async detect() {
        return { hands:window.posture || [], inferenceMs:0 }
      }}
    }`,
  }))
  await page.reload()
  await go('perform/blue-hour')
  await click('#sessionToggle')
  await wait('#stage[data-tracking-ready="true"]')
  const [w,h] = await page.evaluate(() => [webcam.videoWidth, webcam.videoHeight])
  const move = (slot, pinch) => page.evaluate(hands => { window.posture = hands }, image(slot, pinch, w, h))
  await move(first.slot, 0)
  await status('#gsLeftTip', 'ready')
  await move(first.slot, 1)
  await status('#chordDisplay', first.chord)
  await status('#gsInstruction', 'Chord 2')
  await page.waitForTimeout(350)
  assert.equal(await get('#gsPads [aria-current]').innerText(), second.chord)
  await page.evaluate(() => { window.posture = [] })
  await status('#chordDisplay', '—')
  await move(second.slot, 1)
  await page.waitForTimeout(380)
  assert.equal(await get('#chordDisplay').textContent(), '—')
  await move(second.slot, 0)
  await status('#gsLeftTip', 'ready')
  await page.waitForTimeout(250)
  await move(second.slot, 1)
  await status('#gsInstruction', 'Chord 3')
  // A manual takeover releases the held pinch without another guide hit.
  await click('#gsPads button:first-child')
  await status('#chordDisplay', first.chord)
  await status('#gsInstruction', 'Chord 3')
  await click('#audioToggle')
  await status('#chordDisplay', '—')
  await move(second.slot, 0)
  await page.waitForTimeout(350)
  await move(second.slot, 1)
  await page.waitForTimeout(350)
  assert.equal(await get('#chordDisplay').textContent(), '—')
  await status('#gsInstruction', 'Chord 3')
  await click('#audioToggle')
  await status('#audioToggle', 'Mute audio')
  await click('[data-guide="guided"]')
  await click('#gsClock')
  await status('#gsClock', 'Pause')
  await click('#gsClock')
  await status('#gsClock', 'Resume')
  await click('[data-guide="free"]')
  await wait('#ghost-layer[hidden]')
  await click('[data-guide="self"]')
  await click('#fullscreenToggle')
  await wait('#instrument.is-performing')
  await click('#fullscreenToggle')
  await wait('#instrument:not(.is-performing)')
  assert.equal(await page.evaluate(() => tracks.filter(t => t.readyState === 'live').length), 1)
  console.log('✓ Two-hand attacks, stable holds, loss/re-entry, guide, pause, freestyle and fullscreen')

  const inspect = id => page.evaluate(async id => {
    const { getTake } = await import('./assets/lab/take-store.js')
    const take = await getTake(id)
    const hash = await crypto.subtle.digest('SHA-256', await take.blob.arrayBuffer())
    return {
      hash: [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, '0')).join(''),
      duration: take.durationMs, dirty: take.silent || take.interrupted || !take.complete,
      status: take.status, mode: take.mode, session: take.session,
    }
  }, id)
  async function record(mode, aspect, dimensions) {
    await page.selectOption('#rec-format', mode)
    if (dimensions) await page.selectOption('#rec-aspect', aspect)
    await click('#rec-toggle')
    await wait('#instrument[data-recording="true"]')
    await click('#gsPads button:nth-child(2)')
    await page.waitForTimeout(1200)
    await click('#rec-toggle')
    const media = dimensions ? 'video' : 'audio'
    await wait('.tk-preview ' + media)
    await closed()
    const id = page.url().split('/').at(-1)
    const take = await inspect(id)
    assert.equal(take.dirty, false)
    assert.equal(take.mode, mode)
    assert.equal(take.status, 'draft')
    assert.ok(take.duration >= 1000)
    await get('.tk-preview ' + media).evaluate(el => el.play())
    await page.waitForFunction(() => document.querySelector('.tk-preview :is(audio,video)').currentTime > .2)
    if (dimensions) {
      assert.deepEqual(await get('.tk-preview video').evaluate(el => [el.videoWidth,el.videoHeight]), dimensions)
      assert.equal(await page.evaluate(() => captures.length > 0 && cleanCaptures()), true)
    }
    const pending = page.waitForEvent('download')
    await click('#take-export')
    const file = await (await pending).path()
    assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'), take.hash)
    await click('#take-save')
    await status('.tk-state', 'Saved')
    assert.equal((await inspect(id)).hash, take.hash)
    return {id, hash:take.hash}
  }
  await page.evaluate(() => { window.posture = [] })
  await click('#rec-mic')
  const camera = await record('camera','9:16',[720,1280])
  await click('#take-retake')
  await wait('#gsPads button')
  assert.equal(await get('#rec-mic').getAttribute('aria-pressed'), 'false')
  assert.equal(await get('#rec-format').inputValue(), 'camera')
  assert.equal(await get('#rec-aspect').inputValue(), '9:16')
  await record('starfield','1:1',[960,960])
  await click('#take-retake')
  await wait('#gsPads button')
  await record('starfield','16:9',[1280,720])
  await click('#take-retake')
  await wait('#gsPads button')
  await page.evaluate(() => { window.denyMic = true })
  await page.selectOption('#rec-format','audio')
  await click('#rec-mic')
  await click('#rec-toggle')
  await status('#rec-help','Microphone access was blocked')
  assert.equal(await get('#rec-mic').getAttribute('aria-pressed'), 'false')
  const audio = await record('audio')
  assert.notEqual(camera.id, audio.id)
  assert.equal((await inspect(camera.id)).hash, camera.hash)
  assert.equal((await inspect(camera.id)).status, 'saved')
  await click('#take-trim')
  await click('#take-copy')
  await page.waitForFunction(id => location.hash.startsWith('#take/') && !location.hash.endsWith(id),audio.id)
  await wait('.tk-preview audio')
  assert.equal((await inspect(audio.id)).hash, audio.hash)
  console.log('✓ Mic mix and denial, camera, starfield, audio, decodable previews, save, byte-exact exports, retake and trim copies')
  await go('free')
  // A delayed resume for a pad in C cannot leak into the next key.
  await page.evaluate(async () => {
    const {InstrumentAudio} = await import('./src/engine/audio/index.js')
    const start = InstrumentAudio.prototype.start
    InstrumentAudio.prototype.start = async function() {
      InstrumentAudio.prototype.start = start
      await start.call(this)
      await new Promise(resolve => { window.resumePad = resolve })
    }
  })
  await click('#gsPads button:first-child')
  await page.waitForFunction(() => !!window.resumePad)
  await page.selectOption('#keySelect','Eb')
  await page.evaluate(() => window.resumePad())
  await page.waitForTimeout(180)
  assert.equal(await get('#chordDisplay').textContent(), '—')
  await click('#gsPads button:first-child')
  await status('#chordDisplay','E♭')
  await click('summary')
  await click('#patternToggle')
  await status('#patternToggle','Stop')
  await click('#patternToggle')
  await status('#patternToggle','Play')
  await page.evaluate(() => { window.delayed = true })
  await click('#cameraToggle')
  await page.waitForFunction(() => !!window.permit)
  await go('home')
  await page.evaluate(() => window.permit())
  await closed()
  await page.evaluate(() => { window.delayed = false })
  await page.setViewportSize({ width: 375, height: 812 })
  await go('perform/blue-hour')
  for (let i = 0; i < 30; i++) {
    await click('#sessionToggle')
    await wait('#stage[data-tracking-ready="true"]')
    if (!i) {
      await move(first.slot, 0)
      await status('#gsLeftTip', 'ready')
      await move(first.slot, 1)
      await status('#gsInstruction', 'Chord 2')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    }
    await click('#sessionToggle')
    await wait('#stage[data-camera="off"]')
    await page.waitForFunction(() => tracks.every(t => t.readyState === 'ended'))
  }
  await go('home')
  await closed()
  console.log('✓ Narrow-screen live gesture and 30 virtual device start/stop cycles')
  assert.deepEqual(blocked, [])
  assert.deepEqual(errors, [])
  console.log('✓ Free Play, cancel phrase, late permission after navigation, no unexpected network calls or exceptions')
  await context.close()
})
