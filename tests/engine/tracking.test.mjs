import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openLandmarker } from '../../src/engine/tracking/mediapipe.js';
import { createTracker } from '../../src/engine/tracking/index.js';
import { model, verifyModel } from '../../src/engine/tracking/model.js';
import { pumpFrames } from '../../src/engine/tracking/frames.js';
import { syntheticHand } from './fixtures.mjs';

const wait = () => new Promise(resolve => setImmediate(resolve));

test('SDK and model are pinned independently and corrupt model bytes fail closed', async () => {
  const lock = JSON.parse(await readFile(new URL('../../package-lock.json', import.meta.url)));
  const pkg = lock.packages['node_modules/@mediapipe/tasks-vision'];
  assert.equal(pkg.version, '0.10.35');
  assert.match(pkg.integrity, /^sha512-/);
  assert.ok(model.url.includes('/float16/1/'));
  await assert.rejects(verifyModel(new Uint8Array([1, 2, 3])), /integrity/);
});

function sdk({ gpuInitFailure = false, inferenceFailure = false } = {}) {
  const runs = [], closed = [];
  const source = ['Left', 'Right'].map(handedness => syntheticHand({ handedness, world: true }));
  return {
    runs, closed, source,
    loadBytes: async () => new Uint8Array([9]),
    sdkLoader: async () => ({
      FilesetResolver: { forVisionTasks: async wasm => ({ wasm }) },
      HandLandmarker: {
        async createFromOptions(files, options) {
          runs.push(options);
          const gpu = options.baseOptions.delegate === 'GPU';
          assert.match(files.wasm, /wasm$/);
          if (gpu && gpuInitFailure) throw Error('GPU unavailable');
          return {
            detectForVideo(image, timestamp) {
              if (gpu && inferenceFailure) throw Error('context lost');
              assert.equal(image.tag, 'test');
              assert.equal(timestamp, 51);
              return {
                handedness: source.map(h => [{ categoryName: h.handedness, score: h.score }]),
                landmarks: source.map(h => h.landmarks),
                worldLandmarks: source.map(h => h.worldLandmarks),
              };
            },
            close() { closed.push(options.baseOptions.delegate); },
          };
        },
      },
    }),
  };
}

test('video mode, GPU initialization fallback, two subject labels and 21-point observations', async () => {
  const api = sdk({ gpuInitFailure: true });
  const tracker = await openLandmarker(api);
  assert.deepEqual(api.runs.map(r => r.baseOptions.delegate), ['GPU', 'CPU']);
  assert.equal(api.runs[1].runningMode, 'VIDEO');
  assert.equal(api.runs[1].numHands, 2);
  assert.deepEqual((await tracker.detect({ tag: 'test' }, 51)).hands, api.source);
  tracker.close();
  tracker.close();
  assert.deepEqual(api.closed, ['CPU']);
});

test('GPU failure after start drops that frame and switches to CPU on the next', async () => {
  const api = sdk({ inferenceFailure: true });
  const tracker = await openLandmarker(api);
  assert.equal(tracker.delegate, 'GPU');
  assert.equal((await tracker.detect({}, 1)).recovering, true);
  assert.equal(tracker.delegate, 'CPU');
  assert.equal((await tracker.detect({ tag: 'test' }, 51)).hands.length, 2);
  tracker.close();
  assert.deepEqual(api.closed, ['GPU', 'CPU']);
});

test('failed worker init and crashed worker each fall back once to main-thread detection', async () => {
  for (const initFails of [true, false]) {
    const closed = [];
    const tracker = await createTracker({
      workerCapable: true,
      workerFactory: async () => {
        if (initFails) throw Error();
        return { execution: 'worker', detect() { throw Error(); }, close() { closed.push('worker'); } };
      },
      mainFactory: async () => ({
        execution: 'main', detect: () => ({ hands: [] }), close: () => closed.push('main'),
      }),
    });
    if (!initFails) assert.ok((await tracker.detect({}, 0)).recovering);
    assert.deepEqual(await tracker.detect({}, 1), { hands: [] });
    tracker.close();
    assert.deepEqual(closed, initFails ? ['main'] : ['worker', 'main']);
  }
});

test('decoded frame pump drops duplicates, busy frames, stale results and late completions', async () => {
  let callback, finish, now = 0, cancelled = 0;
  const frames = [], stats = [], starts = [];
  const video = {
    readyState: 4, videoWidth: 640, videoHeight: 480,
    requestVideoFrameCallback(fn) { callback = fn; return 123; },
    cancelVideoFrameCallback(token) { assert.equal(token, 123); cancelled++; },
  };
  const tracker = {
    execution: 'worker', delegate: 'CPU',
    detect(_v, timestamp) {
      starts.push(timestamp);
      return new Promise(resolve => { finish = () => resolve({ hands: [], inferenceMs: 4 }); });
    },
  };
  const stop = pumpFrames({ tracker, video, clock: { now: () => now }, maxFps: 25,
    onFrame: f => frames.push(f), onStats: s => stats.push(s), onError: assert.fail });
  function show(time, mediaTime = time / 1000) {
    now = time;
    callback(time, { mediaTime });
  }
  show(0);
  show(45); // busy
  now = 48; finish(); await wait();
  show(50, 0.045); // duplicate
  show(60); now = 75; finish(); await wait();
  show(80); // throttled
  show(110); now = 500; finish(); await wait();
  show(520);
  stop(); stop(); finish(); await wait();
  assert.deepEqual(starts, [0, 60, 110, 520]);
  assert.equal(cancelled, 1);
  assert.deepEqual(frames.map(f => f.timestamp), [0, 60]);
  assert.equal(stats[1].inferenceMs, 4);
  assert.equal(stats[1].latencyMs, 15);
  assert.ok(stats[1].fps > 0);
  assert.equal(stats.at(-1).stale, 1);
  assert.equal(stats.at(-1).skipped, 2);
});

test('animation-frame fallback does not infer twice from a frozen video', async t => {
  let callback, calls = 0;
  t.after(() => { delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame; });
  globalThis.requestAnimationFrame = fn => { callback = fn; return 1; };
  globalThis.cancelAnimationFrame = () => {};
  const video = { readyState: 4, currentTime: 1, videoWidth: 640, videoHeight: 480 };
  const tracker = { execution: 'main', detect() { calls++; return { hands: [] }; } };
  const stop = pumpFrames({ video, tracker, onFrame() {}, onError: assert.fail });
  callback(0); await wait();
  callback(200); await wait();
  stop();
  assert.equal(calls, 1);
});
