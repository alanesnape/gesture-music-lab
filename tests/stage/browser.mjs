import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright';

const server = spawn(process.execPath, ['tools/gestures-serve.mjs','stage'], {
  env: { ...process.env, PORT: '0', STAGE_TEST: '1' }, stdio: ['ignore','pipe','inherit'],
});
let browser;
try {
  const [line] = await once(server.stdout, 'data');
  const url = new URL(line.toString().trim().split(' ').at(-1));
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  const page = await browser.newPage({ viewport: { width: 1360, height: 960 }, deviceScaleFactor: 1.25 });
  const errors = [], requests = [];
  page.on('pageerror', e => { console.error(e); errors.push(e.message); });
  page.context().on('request', r => requests.push([r.url(), r.method()]));
  page.setDefaultTimeout(17000);
  await page.addInitScript(() => {
    window.captures = [];
    const track = stream => {
      window.captures.push(...stream.getTracks());
      return stream;
    };
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async constraints => track(await original(constraints));
    const snapshot = HTMLCanvasElement.prototype.captureStream;
    HTMLCanvasElement.prototype.captureStream = function(fps) { return track(snapshot.call(this, fps)); };
    const destination = AudioContext.prototype.createMediaStreamDestination;
    AudioContext.prototype.createMediaStreamDestination = function() {
      const node = destination.call(this);
      track(node.stream);
      return node;
    };
  });
  await page.goto(url.href);
  const get = s => page.locator(s);
  const click = s => get(s).click();
  const wait = (s, t) => page.waitForFunction(([selector, str]) =>
    document.querySelector(selector)?.textContent.includes(str), [s, t]);
  const released = async () => {
    await page.waitForFunction(() => window.captures.every(track => track.readyState === 'ended'));
  };
  const downloadJSON = async selector => {
    const job = page.waitForEvent('download');
    await click(selector);
    const stream = await (await job).createReadStream();
    let value = '';
    for await (const part of stream) value += part.toString();
    return JSON.parse(value);
  };
  const begin = async selector => {
    await click(selector || '#record');
    await wait('#record', 'Stop recording');
    await page.waitForTimeout(150);
  };
  const stop = async () => {
    await click('#record');
    await wait('#record', 'Record take');
    await get('#review').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#preview').readyState >= 2);
  };
  const chord = async key => {
    await page.keyboard.down(key);
    await page.waitForTimeout(240);
    await page.keyboard.up(key);
  };
  const size = () => get('#preview').evaluate(video => [video.videoWidth,video.videoHeight]);
  const pixels = () => get('#guide').evaluate(canvas =>
    canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.filter((v, i) => i % 4 === 3 && v > 0).length);
  await wait('#goal','Cmaj7');
  assert.equal(await get('#themes button').count(),6);
  assert.ok(await pixels() > 0);
  await click('#modes button:nth-child(3)');
  await page.waitForTimeout(130);
  assert.equal(await pixels(),0);
  await click('#modes button:nth-child(2)');
  await click('#left');
  await page.waitForTimeout(120);
  assert.ok(await pixels() > 0);
  await click('#left');
  await click('#modes button:first-child');
  await click('#start');
  await wait('#start','Pause');
  await chord('1');
  await wait('#step','0 hits');
  await click('#start');
  await wait('#start','Resume');
  await click('#restart');
  const alignment = await page.evaluate(async () => (await import('/tests/stage/alignment.js')).checkAlignment());
  console.log('A/V alignment', alignment);

  // Paint a loud magenta marker into the real guidance canvas after every
  // clear. It must be obvious on the monitor and absent in decoded media.
  await page.evaluate(() => {
    const ctx = document.querySelector('#guide').getContext('2d');
    const clear = ctx.clearRect.bind(ctx);
    ctx.clearRect = (...args) => {
      clear(...args);
      ctx.fillStyle = '#ff00ff';
      ctx.fillRect(0,0,ctx.canvas.width * .24,ctx.canvas.height * .24);
    };
  });
  await begin();
  await chord('2');
  await get('#simulate').hover();
  await page.mouse.down();
  await wait('#note', 'Em7');
  await page.waitForTimeout(350);
  await page.mouse.up();
  await page.waitForTimeout(270);
  assert.deepEqual(await get('#guide').evaluate(c => [...c.getContext('2d').getImageData(6,6,1,1).data]), [255,0,255,255]);
  await stop();
  await released();
  assert.deepEqual(await size(),[1280,720]);
  const marker = await get('#preview').evaluate(async video => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const colors = [];
    video.muted = true;
    let token, timeout;
    try {
      await new Promise((resolve, reject) => {
        timeout = setTimeout(() => reject(Error('No decoded video frames')), 5000);
        const read = (_, { mediaTime }) => {
          ctx.drawImage(video,0,0,300,150);
          const pixel = [...ctx.getImageData(25,15,1,1).data];
          if (mediaTime > .04 && pixel[3] === 255) colors.push(pixel);
          if (colors.length >= 5) resolve();
          else token = video.requestVideoFrameCallback(read);
        };
        token = video.requestVideoFrameCallback(read);
        video.play().catch(reject);
      });
    } finally {
      video.cancelVideoFrameCallback(token);
      clearTimeout(timeout);
      video.pause();
      video.muted = false;
    }
    return colors;
  });
  assert.equal(marker.length, 5);
  assert.ok(marker.every(([r,g,b]) => r < 200 || g > 80 || b < 200), 'Guidance leaked into video');
  assert.ok(marker.some(([r,g,b]) => r + g + b > 15), 'Only black video frames');
  const events = await downloadJSON('#json');
  assert.equal(events.music.filter(e => e.type === 'noteOn').length,8);
  assert.ok(events.gestures.some(e => e.gesture === 'pinch'));
  assert.equal(JSON.stringify(events).includes('landmarks'),false);
  const template = await downloadJSON('#template');
  assert.equal(template.steps.length,2);
  assert.equal(template.steps[0].symbol,'Em7');
  await get('#title').fill('Test take');
  await click('#save');
  await wait('#notice','Saved');
  await click('#use');
  await wait('#goal','Em7');
  await get('#sound').selectOption('Ambient Bells');
  await click('#themes button:last-child');
  await get('#rate').selectOption('1.5');
  await click('#replay');
  await wait('#input','Event replay');
  await wait('#replay','Replay');
  await click('#ratios button:nth-child(2)');
  await click('#render');
  await wait('#record','Stop render');
  await wait('#record','Record take');
  await page.waitForFunction(() => document.querySelector('#preview').readyState >= 2);
  assert.deepEqual(await size(),[720,1280]);
  const changed = await downloadJSON('#json');
  assert.equal(changed.theme,'Ocean');
  assert.equal(changed.instrument,'Ambient Bells');
  assert.equal(changed.music.length,events.music.length);
  assert.ok(Math.abs(changed.duration - events.duration / 1.5) < .001);
  console.log('Overlay exclusion in five decoded frames, compact events, template, replay and new portrait render passed');

  await click('#formats button:last-child');
  await click('#mic');
  await click('summary');
  await click('#details');
  await begin('#retake');
  await get('#simulate').hover();
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await stop();
  assert.deepEqual(await size(),[0,0]);
  await wait('#summary','with mic');
  assert.ok((await downloadJSON('#json')).gestures.some(e => e.hands?.[0]?.landmarks?.length === 21));
  await released();
  console.log('Audio-only retake, opt-in microphone and landmark capture passed');
  await click('#mic');
  if (process.argv.includes('--camera')) {
    await click('#formats button:nth-child(2)');
    await click('#ratios button:last-child');
    await click('#camera');
    await wait('#input','Camera');
    await begin();
    await chord('1');
    await page.waitForTimeout(450);
    await stop();
    assert.deepEqual(await size(),[900,900]);
    await click('#camera');
    await released();
    console.log('Square camera recording with virtual camera and real vision model passed');
  }
  assert.deepEqual(errors,[]);
  await page.reload();
  await click('#library');
  await wait('#titles','Test take');
  await click('#titles button');
  assert.deepEqual((await downloadJSON('#json')).music,events.music);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors,[]);
  assert.ok(requests.every(([path,verb]) => (path.startsWith('blob:') || new URL(path).origin === url.origin) && verb === 'GET'));
  console.log('IndexedDB reload, mobile layout, track teardown and local-only requests passed');
} finally {
  server.kill();
  await browser?.close();
}
