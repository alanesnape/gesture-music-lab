import test from 'node:test';
import assert from 'node:assert/strict';
import { GestureStream, createGestureEngine } from '../../src/engine/index.js';
import { syntheticHand } from './fixtures.mjs';

const size = { width: 960, height: 540 };
function frame(timestamp, pinch = 0, x = 0.3) {
  return { timestamp, ...size, hands: [
    syntheticHand({ ...size, handedness: 'Left', x, world: true, rotation: -0.3, pinch }),
    syntheticHand({ ...size, handedness: 'Right', x: 0.72, world: true, rotation: 0.45 }),
  ] };
}

test('mirrored landmarks and labels yield identical subject-space geometry, velocity and events', () => {
  const camera = new GestureStream(), reflected = new GestureStream();
  const starts = [];
  reflected.subscribe(e => { if (e.type === 'gesture' && e.phase === 'start') starts.push(e); });
  for (let i = 0; i < 20; i++) {
    const sample = frame(i * 25, i < 6 ? 0 : 1, 0.3 + i * 0.005);
    const mirrored = sample.hands.map(h => ({
      ...h, handedness: h.handedness === 'Left' ? 'Right' : 'Left',
      landmarks: h.landmarks.map(p => ({ ...p, x: 1 - p.x })),
      worldLandmarks: h.worldLandmarks.map(p => ({ ...p, x: -p.x })),
    }));
    const a = camera.push(sample);
    const b = reflected.push({ ...sample, hands: mirrored, inputMirrored: true });
    assert.deepEqual(a.changes, b.changes);
    assert.equal(a.hands.length, 2);
    for (const [j, hand] of a.hands.entries()) {
      const other = b.hands[j];
      assert.equal(other.handedness, hand.handedness);
      for (const key of ['x', 'y', 'speed']) assert.ok(Math.abs(other.velocity[key] - hand.velocity[key]) < 1e-9);
      assert.ok(Math.abs(other.wristRotation - hand.wristRotation) < 1e-9);
      assert.ok(Math.abs(other.center.x - hand.center.x) < 1e-9);
      assert.deepEqual(other.palmNormal, hand.palmNormal);
      assert.deepEqual(other.gestures, hand.gestures);
    }
  }
  assert.deepEqual(starts.filter(e => e.gesture === 'pinch').map(e => e.handedness), ['Left']);
});

test('subscription order, listener isolation, frame references, release and new session', () => {
  const errors = [], events = [];
  const stream = new GestureStream({ debounceMs: 0, source: 'test', onListenerError: e => errors.push(e) });
  const off = stream.subscribe(() => { throw Error('unrelated view failed'); });
  stream.subscribe(event => events.push(event));
  stream.push(frame(10));
  off();
  stream.push(frame(90, 1));
  assert.equal(stream.push(frame(90, 1)), null);
  stream.reset('stopped', 100);
  const resetAt = events.length;
  stream.push(frame(5));
  assert.equal(events[resetAt].session, 1);
  assert.equal(events[resetAt].observationId, 1);
  assert.equal(events[resetAt - 1].type, 'reset');
  assert.equal(events[resetAt - 1].session, 0);
  assert.ok(errors.length);
  assert.ok(events.some(e => e.gesture === 'pinch' && e.phase === 'end' && e.reason === 'stopped'));
  events.forEach((e, i) => {
    assert.equal(e.sequence, i + 1);
    assert.equal(e.source, 'test');
    assert.equal(e.version, 1);
  });
  assert.throws(() => stream.push({ ...frame(100), width: 0 }), TypeError);
  stream.dispose();
});

function setup(options = {}) {
  let callback, cleaned = 0, closed = 0;
  const page = new EventTarget();
  page.defaultView = new EventTarget();
  const track = Object.assign(new EventTarget(), { stop() { cleaned++; } });
  const states = [], events = [];
  const video = {
    play() {}, pause() {}, readyState: 4, videoWidth: size.width, videoHeight: size.height,
    requestVideoFrameCallback(cb) { callback = cb; return 1; },
    cancelVideoFrameCallback() { callback = null; },
  };
  const engine = createGestureEngine({
    video, page, recognition: { lostAfterMs: 60, debounceMs: 0 },
    mediaDevices: {
      async getUserMedia() {
        return { getTracks: () => [track], getVideoTracks: () => [track] };
      },
    },
    onState: state => states.push(state),
    trackerFactory: async () => ({
      execution: 'main', delegate: 'CPU',
      detect: () => ({ hands: frame(0).hands, inferenceMs: 4 }),
      close() { closed++; },
    }),
    ...options,
  });
  engine.subscribe(e => events.push(e));
  return { engine, states, events, page, track, video, show: () => callback(performance.now(), { mediaTime: 1 }),
    counts: () => [cleaned, closed] };
}

test('stalled input expires held gestures independently of rendering, then pauses on hidden page', async () => {
  const { engine, events, page, show, counts } = setup();
  assert.ok(await engine.start());
  show();
  await new Promise(resolve => setTimeout(resolve, 130));
  assert.equal(events.filter(e => e.type === 'hand' && e.phase === 'lost').length, 2);
  assert.equal(events.filter(e => e.type === 'gesture' && e.phase === 'end').length, 2);
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(engine.state, 'paused');
  assert.deepEqual(counts(), [1, 1]);
  page.hidden = false;
  assert.ok(await engine.resume());
  page.defaultView.dispatchEvent(new Event('pagehide'));
  assert.deepEqual(counts(), [2, 2]);
  engine.dispose();
  assert.equal(await engine.start(), false);
});

test('model failure releases the stream and leaves the host able to offer a fallback', async () => {
  const { engine, states, counts, video } = setup({ trackerFactory: async () => { throw Error(); } });
  assert.equal(await engine.start(), false);
  assert.deepEqual(states.at(-1), { state: 'error', reason: 'model-unavailable' });
  assert.deepEqual(counts(), [1, 0]);
  assert.equal(video.srcObject, null);
  engine.dispose();
});

test('late initialization and interrupted devices cannot revive a stopped generation', async () => {
  let finish, closed = false;
  const { engine, counts } = setup({ trackerFactory: () => new Promise(r => { finish = r; }) });
  const pending = engine.start();
  await new Promise(r => setImmediate(r));
  engine.stop();
  finish({ close() { closed = true; } });
  assert.equal(await pending, false);
  assert.equal(closed, true);
  assert.deepEqual(counts(), [1, 0]);
  engine.dispose();

  const other = setup();
  await other.engine.start();
  other.track.dispatchEvent(new Event('ended'));
  assert.equal(other.engine.state, 'error');
  assert.deepEqual(other.counts(), [1, 1]);
  other.engine.dispose();
});

test('dispose inside a subscriber flushes each release and the final reset once', () => {
  const stream = new GestureStream({ debounceMs: 0 });
  const events = [];
  stream.subscribe(e => { if (e.phase === 'start') stream.dispose(); });
  stream.subscribe(e => events.push(e));
  stream.push(frame(10));
  stream.dispose();
  assert.equal(stream.push(frame(20)), null);
  assert.equal(events.filter(e => e.phase === 'end').length, 2);
  assert.equal(events.filter(e => e.type === 'reset').length, 1);
  assert.equal(events.at(-1).reason, 'disposed');
});

test('hidden documents cannot request a new camera, and dispose after stop is idempotent', async () => {
  const { page, events, engine, counts } = setup();
  page.hidden = true;
  assert.equal(await engine.start(), false);
  assert.equal(engine.state, 'idle');
  page.hidden = false;
  assert.ok(await engine.start());
  engine.stop();
  engine.dispose();
  assert.equal(events.filter(e => e.type === 'reset').length, 1);
  assert.deepEqual(counts(), [1, 1]);
});

test('malformed world geometry is filtered for both input orientations', () => {
  for (const inputMirrored of [true, false]) {
    const stream = new GestureStream();
    const sample = frame(10);
    sample.hands[0].worldLandmarks = {};
    assert.equal(stream.push({ ...sample, inputMirrored }).hands.length, 1);
    stream.dispose();
  }
});

test('a stop requested by a reset subscriber wins over an in-progress camera switch', async () => {
  const { engine, counts, video } = setup();
  engine.subscribe(e => { if (e.type === 'reset') engine.stop(); });
  assert.ok(await engine.start());
  assert.equal(await engine.start('other'), false);
  assert.equal(engine.state, 'stopped');
  assert.equal(video.srcObject, null);
  assert.deepEqual(counts(), [1, 1]);
  engine.dispose();
});

test('tracker teardown failure cannot keep capture or held gestures alive', async () => {
  const errors = [];
  const { engine, video, events, counts, show } = setup({
    onListenerError: e => errors.push(e.message),
    trackerFactory: async () => ({
      execution: 'main', delegate: 'CPU',
      detect: () => ({ hands: frame(0).hands, inferenceMs: 1 }),
      close() { throw Error('backend close failed'); },
    }),
  });
  assert.ok(await engine.start());
  show();
  await new Promise(resolve => setImmediate(resolve));
  engine.pause();
  assert.equal(engine.state, 'paused');
  assert.deepEqual(errors, ['backend close failed']);
  assert.equal(video.srcObject, null);
  assert.equal(counts()[0], 1);
  assert.equal(events.filter(e => e.phase === 'end').length, 2);
  engine.dispose();
});
