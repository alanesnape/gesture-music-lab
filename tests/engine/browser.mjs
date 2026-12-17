// Integration only. Run after npm ci and npm run model. Never open a real device.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const server = spawn(process.execPath, ['tools/gestures-serve.mjs'], {
  env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'],
});
let browser;
try {
  const [line] = await once(server.stdout, 'data');
  const url = new URL(line.toString().trim().split(' ').at(-1));
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  const page = await browser.newPage({ viewport: { width: 1380, height: 980 } });
  const errors = [], violations = [];
  page.on('pageerror', error => errors.push(error.message));
  page.context().on('request', request => {
    if (new URL(request.url()).origin !== url.origin || request.method() !== 'GET') {
      violations.push([request.method(), request.url()]);
    }
  });
  const click = selector => page.locator(selector).click();
  const wait = (selector, expected) => page.waitForFunction(
    ([s, text]) => document.querySelector(s)?.innerText.includes(text), [selector, expected]);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const released = () => page.locator('#video').evaluate(video => video.srcObject === null);
  await page.goto(url.href);
  assert.ok(await fits());
  for (const [pose, label] of [['open', 'Open palm'], ['pinch', 'Pinch'], ['fist', 'Fist'],
    ['open', 'Open palm'], ['loss', 'Waiting']]) {
    await click('[data-pose=' + pose + ']');
    await wait('.right .pose', label);
  }
  await wait('.right .pose', 'Open palm');
  await click('#mirror');
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await fits());
  await click('#start');
  await wait('#status', 'Camera active');
  await page.waitForFunction(() => parseInt(document.querySelector('#timing').innerText, 10) > 0);
  console.log('Virtual camera', await page.locator('#driver').innerText(), await page.locator('#timing').innerText());
  await click('#pause');
  await wait('#status', 'Paused');
  assert.ok(await released());
  await click('#pause');
  await wait('#status', 'Camera active');
  await click('#stop');
  await wait('#status', 'Synthetic hands');
  await wait('.right .pose', 'Open palm');
  assert.ok(await released());
  await page.evaluate(() => Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
    value: async () => { throw new DOMException('Simulated refusal', 'NotAllowedError'); },
  }));
  await click('#start');
  await wait('#status', 'permission denied');
  await wait('.left .pose', 'Open palm');
  assert.ok(await released());

  const blank = await page.evaluate(async () => {
    const { createTracker } = await import('/src/engine/index.js');
    const tracker = await createTracker({ preferWorker: false, cpuOnly: true });
    try {
      const input = document.createElement('canvas');
      input.getContext('2d').fillRect(0, 0, 300, 150);
      const { hands } = await tracker.detect(input, 1);
      return [tracker.execution, tracker.delegate, hands.length];
    } finally { tracker.close(); }
  });
  assert.deepEqual(blank, ['main', 'CPU', 0]);

  // Optional Google sample supplied by the developer. No network download in tests.
  if (process.argv[2]) {
    const image = await readFile(process.argv[2], 'base64');
    const results = await page.evaluate(async bytes => {
      const { createTracker, GestureStream } = await import('/src/engine/index.js');
      const ref = new Image();
      ref.src = 'data:image/jpeg;base64,' + bytes;
      await ref.decode();
      const canvas = document.createElement('canvas');
      canvas.width = ref.naturalWidth;
      canvas.height = ref.naturalHeight;
      const ctx = canvas.getContext('2d');
      const results = [];
      for (const flip of [false, true]) {
        ctx.setTransform(flip ? -1 : 1, 0, 0, 1, flip ? canvas.width : 0, 0);
        ctx.drawImage(ref, 0, 0);
        const stream = new GestureStream();
        const tracker = await createTracker({ cpuOnly: true });
        try {
          let frame;
          for (let i = 0; i < 5; i++) {
            const timestamp = 10 + i * 45;
            const { hands } = await tracker.detect(canvas, timestamp);
            frame = stream.push({ timestamp, width: canvas.width, height: canvas.height, hands, inputMirrored: flip });
          }
          results.push(frame.hands.map(h => [h.handedness, h.landmarks.length, h.center.x]).sort());
        } finally { tracker.close(); stream.dispose(); }
      }
      return results;
    }, image);
    for (const hands of results) {
      assert.deepEqual(hands.map(([label, n]) => [label, n]), [['Left', 21], ['Right', 21]]);
    }
    for (const i of [0, 1]) assert.ok(Math.abs(results[0][i][2] - results[1][i][2]) < 0.06);
    console.log('Two hands with 21 landmarks each, original and mirrored sample passed');
  }
  assert.deepEqual(violations, []);
  assert.deepEqual(errors, []);
  console.log('Playground, camera lifecycle, CPU inference and same-origin GET checks passed');
} finally {
  server.kill();
  await browser?.close();
}
