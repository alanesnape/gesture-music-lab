import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';

const server = spawn(process.execPath, ['tools/gestures-serve.mjs', 'instrument'], {
  env: { ...process.env, PORT: '0', MUSIC_TEST: '1' }, stdio: ['ignore', 'pipe', 'inherit'],
});
let browser;
try {
  const [line] = await once(server.stdout, 'data');
  const url = new URL(line.toString().trim().split(' ').at(-1));
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  const page = await browser.newPage({ viewport: { width: 1360, height: 960 }, hasTouch: true });
  const errors = [], requests = [];
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  page.context().on('request', req => requests.push([req.url(), req.method()]));
  // Never ask for access to actual MIDI hardware.
  await page.addInitScript(() => {
    const input = { id: 'fake', state: 'connected', close: async () => {} };
    const access = { inputs: new Map([[input.id, input]]) };
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access });
    window.testMidi = data => input.onmidimessage({ data });
    window.unplug = () => { input.state = 'disconnected'; access.onstatechange(); };
  });
  await page.goto(url.href);
  const get = selector => page.locator(selector);
  const click = selector => get(selector).click();
  const wait = (selector, expected) => page.waitForFunction(
    ([s, t]) => document.querySelector(s)?.textContent.includes(t), [selector, expected]);
  const held = count => page.waitForFunction(n => document.querySelectorAll('.key.active').length === n, count);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const down = async selector => {
    await get(selector).hover();
    await page.mouse.down();
  };
  const silence = async () => {
    await click('#panic');
    await held(0);
    await wait('#voices', '0 voices');
  };

  await wait('#hint', 'Pinch');
  assert.ok(await fits());
  assert.equal(await get('#preset option').count(), 10);
  assert.equal(await get('#profile option').count(), 5);
  await wait('#audio', 'Enable audio');
  const results = await page.evaluate(async () => {
    const tests = await import('/tests/music/offline.js');
    return tests.runOfflineTests();
  });
  assert.equal(Object.keys(results.levels).length, 10);
  console.log('OfflineAudioContext', JSON.stringify(results));

  await page.keyboard.down('a');
  await held(1);
  await wait('#voices', '1 voice');
  await wait('#audio', 'Audio on');
  await page.keyboard.down('d');
  await held(2);
  await page.keyboard.up('a');
  await held(1);
  await page.keyboard.up('d');
  await held(0);
  await click('#next');
  await wait('#name', 'Warm Synth');
  await get('#preset').selectOption('Nylon Guitar');
  await wait('#name', 'Nylon Guitar');
  await get('input[aria-label="Volume"]').press('ArrowDown');
  assert.equal(await get('input[aria-label="Volume"]').inputValue(), '749');
  await down('.pad:nth-child(3)');
  await held(4);
  await page.mouse.up();
  await held(0);
  await down('#demo');
  await held(4);
  await wait('#voicing', 'A');
  await page.mouse.up();
  await held(0);
  await silence();
  console.log('Keys, preset, knob, held chord and simulated gesture passed');

  await click('#midi');
  await page.evaluate(() => window.testMidi([144, 60, 96]));
  await held(1);
  await page.evaluate(() => window.unplug());
  await held(0);
  await click('#midi');
  await click('#edit-loop');
  await get('#score').fill('Hxyz');
  await click('#editor button');
  await wait('#parseError', 'Step 1');
  assert.equal(await get('.pad').count(), 4);
  await get('#score').fill('Dsus2:1 | Bm7:1 Gmaj7:2');
  await click('#editor button');
  assert.equal(await get('.pad').count(), 3);
  await click('#up');
  await click('#sharp');
  await wait('#shift', '+1');
  await wait('#octave', '4');
  await click('#play');
  await wait('#play', 'Stop loop');
  await wait('.pad.playing', 'Dsus2');
  await get('#bpm').fill('178');
  await get('#bpm').press('Tab');
  await wait('.pad.playing', 'Bm7');
  await page.keyboard.press('Escape');
  await wait('#play', 'Play loop');
  await held(0);
  await wait('#voices', '0 voices');
  await page.waitForTimeout(180);
  assert.equal(await get('#voices').innerText(), '0 voices');
  console.log('MIDI unplug, custom scores, tempo, tuning and panic passed');

  await get('#profile').selectOption('Expressive');
  await click('#edit');
  await get('#target').selectOption('reverb');
  await get('#signal').selectOption('height');
  await get('#side').selectOption('Left');
  await click('#route button[type=submit]');
  await wait('#learn-status', 'Mapping updated');
  assert.equal(await get('#list').getByText('Reverb').count(), 1);
  await click('#learn');
  await wait('#learn-status', 'Start the camera');
  await click('#restore');
  assert.equal(await get('#list').getByText('Reverb').count(), 0);
  await click('#close');
  assert.ok(requests.every(([path]) => !path.includes('mediapipe') && !path.endsWith('.task')));
  console.log('Mapping editor and instrument without vision dependencies passed');

  if (process.argv.includes('--camera')) {
    await click('#camera');
    await wait('#input', 'Live');
    await click('#edit');
    await click('#learn');
    await wait('#learn', 'Cancel learn');
    await click('#learn');
    await click('#close');
    await click('#camera');
    await wait('#input', 'Simulation');
    assert.ok(await get('#video').evaluate(video => video.srcObject === null));
    console.log('Virtual camera, real model load, learn arming and cleanup passed');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await fits());
  const point = await get('.white').first().boundingBox();
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart',
    touchPoints: [{ x: point.x + point.width / 2, y: point.y + point.height - 10 }] });
  await held(1);
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await held(0);
  await silence();
  assert.deepEqual(errors, []);
  assert.deepEqual(requests.filter(([path, method]) => new URL(path).origin !== url.origin || method !== 'GET'), []);
  console.log('Mobile touch, layout and local GET checks passed');
} finally {
  server.kill();
  await browser?.close();
}
