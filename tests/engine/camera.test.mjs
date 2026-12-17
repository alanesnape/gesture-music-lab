import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import test from 'node:test';
import { Camera } from '../../src/engine/camera/index.js';

function makeStream(count = 1) {
  const tracks = Array.from({ length: count }, () => Object.assign(new EventTarget(), {
    readyState: 'live',
    stops: 0,
    stop() {
      this.readyState = 'ended';
      this.stops++;
    },
  }));
  return { getTracks: () => tracks, getVideoTracks: () => tracks };
}

function assertReleased(stream) {
  for (const track of stream.getTracks()) {
    assert.equal(track.stops, 1);
    assert.equal(getEventListeners(track, 'ended').length, 0);
  }
}

function setup(mediaDevices) {
  const video = { srcObject: null, pause() {}, async play() {} };
  const events = [];
  const camera = new Camera({ video, mediaDevices, onState: event => events.push(event) });
  return { camera, video, events };
}

test('listing cameras never starts capture and returns only selectable video inputs', async () => {
  let requests = 0;
  const devices = {
    getUserMedia() { requests++; },
    async enumerateDevices() {
      return [
        { kind: 'videoinput', deviceId: 'a', label: '', groupId: 'private' },
        { kind: 'audioinput', deviceId: 'b', label: 'Mic' },
        { kind: 'videoinput', deviceId: 'c', label: 'Rear' },
        { kind: 'videoinput', deviceId: '', label: '' },
      ];
    },
  };
  const { camera, events } = setup(devices);
  assert.deepEqual(await camera.list(), [{ deviceId: 'a', label: '' }, { deviceId: 'c', label: 'Rear' }]);
  devices.enumerateDevices = async () => { throw new Error(); };
  assert.deepEqual(await camera.list(), []);
  assert.equal(camera.state, 'idle');
  assert.equal(requests, 0);
  assert.deepEqual(events, []);
});

test('pause releases hardware, resume reacquires the selection, stop clears it', async () => {
  const requests = [];
  const streams = [];
  const { camera, video, events } = setup({
    async getUserMedia(constraints) {
      requests.push(constraints);
      const stream = makeStream();
      streams.push(stream);
      return stream;
    },
  });
  assert.equal(await camera.resume(), false);
  assert.equal(await camera.start('rear'), true);
  assert.deepEqual(requests[0], { audio: false, video: { deviceId: { exact: 'rear' } } });
  assert.equal(video.srcObject, streams[0]);
  assert.equal(video.muted, true);
  assert.equal(video.playsInline, true);
  camera.pause();
  camera.pause();
  assertReleased(streams[0]);
  assert.equal(video.srcObject, null);
  assert.equal(await camera.resume(), true);
  assert.deepEqual(requests[1], requests[0]);
  camera.stop();
  camera.stop();
  assertReleased(streams[1]);
  assert.equal(await camera.resume(), false);
  assert.deepEqual(events.map(event => event.state),
    ['requesting', 'running', 'paused', 'requesting', 'running', 'stopped']);
  assert.equal(await camera.start(), true);
  assert.deepEqual(requests[2], { audio: false, video: { facingMode: { ideal: 'user' } } });
  camera.dispose();
  camera.dispose();
  assertReleased(streams[2]);
  assert.equal(await camera.start(), false);
  assert.equal(requests.length, 3);
  assert.equal(video.srcObject, null);
});

test('a late permission grant is closed after pause, stop or disposal', async () => {
  for (const action of ['pause', 'stop', 'dispose']) {
    const pending = Promise.withResolvers();
    const { camera, video, events } = setup({ getUserMedia: () => pending.promise });
    const started = camera.start();
    camera[action]();
    assert.equal(await started, false);
    const late = makeStream(2);
    pending.resolve(late);
    await pending.promise;
    assertReleased(late);
    assert.equal(video.srcObject, null);
    assert.deepEqual(events.map(event => event.state), ['requesting', action === 'pause' ? 'paused' : 'stopped']);
  }
});

test('switch ignores stale permission responses and releases the previous feed before acquisition', async () => {
  const grant = Promise.withResolvers();
  const denial = Promise.withResolvers();
  const live = makeStream();
  const next = makeStream();
  const sources = [grant.promise, denial.promise, live, next];
  const { camera, video, events } = setup({
    getUserMedia() {
      if (sources.length === 1) assertReleased(live);
      return sources.shift();
    },
  });
  const first = camera.start('first');
  const second = camera.start('second');
  assert.equal(await camera.start('third'), true);
  const stale = makeStream();
  grant.resolve(stale);
  denial.reject({ name: 'NotAllowedError' });
  assert.equal(await first, false);
  assert.equal(await second, false);
  assertReleased(stale);
  assert.equal(video.srcObject, live);
  assert.equal(await camera.start('fourth'), true);
  live.getTracks()[0].dispatchEvent(new Event('ended'));
  assert.equal(video.srcObject, next);
  assert.equal(camera.state, 'running');
  assert.ok(!events.some(event => event.state === 'error'));
  camera.dispose();
  assertReleased(next);
});

test('a superseded play promise cannot invalidate a newer stream', async () => {
  const old = makeStream();
  const active = makeStream();
  const playback = Promise.withResolvers();
  const { camera, video, events } = setup({
    getUserMedia: ({ video }) => video.deviceId ? active : old,
  });
  video.play = () => video.srcObject === old ? playback.promise : Promise.resolve();
  const opening = camera.start();
  await Promise.resolve();
  assert.equal(video.srcObject, old);
  assert.equal(await camera.start('new'), true);
  assertReleased(old);
  playback.reject({ name: 'AbortError' });
  assert.equal(await opening, false);
  assert.equal(video.srcObject, active);
  assert.deepEqual(events.map(event => event.state), ['requesting', 'requesting', 'running']);
  camera.dispose();
});

test('an unplugged camera interrupts both startup and active playback', async () => {
  for (const duringStart of [true, false]) {
    const stream = makeStream(2);
    const { camera, video, events } = setup({ getUserMedia: () => stream });
    const pending = Promise.withResolvers();
    if (duringStart) video.play = () => pending.promise;
    const started = camera.start();
    if (duringStart) await Promise.resolve();
    else await started;
    stream.getTracks()[0].dispatchEvent(new Event('ended'));
    assert.equal(await started, !duringStart);
    pending.resolve();
    await pending.promise;
    assertReleased(stream);
    assert.deepEqual(events.at(-1), { state: 'error', reason: 'interrupted' });
    assert.equal(video.srcObject, null);
  }
});

test('unavailable tracks and blocked playback stop all tracks and report distinct failures', async () => {
  for (const ended of [true, false]) {
    const stream = makeStream();
    if (ended) stream.getTracks()[0].readyState = 'ended';
    const { camera, events, video } = setup({ getUserMedia: () => stream });
    video.play = async () => { throw { name: 'NotAllowedError' }; };
    assert.equal(await camera.start(), false);
    assertReleased(stream);
    assert.equal(video.srcObject, null);
    assert.deepEqual(events.at(-1), { state: 'error', reason: ended ? 'device-unavailable' : 'playback-failed' });
  }
});

test('camera failures use stable codes without exposing browser messages', async () => {
  for (const [name, reason] of [
    ['NotAllowedError', 'permission-denied'],
    ['SecurityError', 'permission-denied'],
    ['NotReadableError', 'device-unavailable'],
    ['NotFoundError', 'device-unavailable'],
    ['OverconstrainedError', 'device-unavailable'],
    ['AbortError', 'interrupted'],
    ['InvalidStateError', 'interrupted'],
    ['UnknownError', 'capture-failed'],
  ]) {
    const { camera, events } = setup({
      async getUserMedia() { throw new DOMException('Private device data', name); },
    });
    assert.equal(await camera.start(), false);
    assert.deepEqual(events.at(-1), { state: 'error', reason });
  }
});

test('absence of media APIs and insecure pages fail before capture', async () => {
  const { camera, events } = setup(null);
  assert.equal(await camera.start(), false);
  assert.deepEqual(events.at(-1), { state: 'error', reason: 'unsupported' });
  globalThis.isSecureContext = false;
  try {
    assert.equal(await camera.start(), false);
    assert.deepEqual(events.at(-1), { state: 'error', reason: 'insecure-context' });
  } finally {
    delete globalThis.isSecureContext;
  }
});

test('a stop triggered by the requesting callback prevents even opening the permission prompt', async () => {
  let requests = 0;
  const camera = new Camera({
    video: {},
    mediaDevices: { getUserMedia() { requests++; } },
    onState({ state }) {
      if (state === 'requesting') camera.stop();
    },
  });
  assert.equal(await camera.start(), false);
  assert.equal(camera.state, 'stopped');
  assert.equal(requests, 0);
});
