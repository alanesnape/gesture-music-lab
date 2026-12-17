import test from 'node:test';
import assert from 'node:assert/strict';
import { PerformanceRecorder } from '../../src/engine/recording/index.js';

class Track extends EventTarget {
  constructor(kind) { super(); this.kind = kind; }
  readyState = 'live';
  stop() { this.readyState = 'ended'; }
  lose() { this.stop(); this.dispatchEvent(new Event('ended')); }
}
class Stream {
  constructor(tracks) { this.tracks = tracks; }
  getTracks() { return this.tracks; }
  getAudioTracks() { return this.tracks.filter(t => t.kind === 'audio'); }
  getVideoTracks() { return this.tracks.filter(t => t.kind === 'video'); }
}
class Node {
  targets = new Set();
  connect(to) { this.targets.add(to); }
  disconnect(to) { if (to) this.targets.delete(to); else this.targets.clear(); }
}

function setup(t) {
  const mic = new Track('audio');
  const requests = [];
  const devices = {async getUserMedia(options) { requests.push(options); return new Stream([mic]); }};
  const output = new Node();
  const speakers = new Node();
  output.connect(speakers);
  const gains = [], tracks = [], captures = [], takes = [], errors = [], recorders = [];
  const source = new Node();
  const context = Object.assign(new EventTarget(), {
    state: 'running', currentTime: 7,
    createMediaStreamDestination() {
      const track = new Track('audio');
      tracks.push(track);
      return {stream: new Stream([track])};
    },
    createMediaStreamSource(stream) { assert.equal(stream.getAudioTracks()[0], mic); return source; },
    createDynamicsCompressor() {
      return Object.assign(new Node(), {threshold: {}, knee: {}, attack: {}, release: {}, ratio: {}});
    },
    createGain() {
      const gain = {setTargetAtTime(value, at) { this.value = value; this.at = at; }};
      gains.push(gain);
      return Object.assign(new Node(), {gain});
    }
  });
  const canvas = {captureStream(fps) {
    captures.push(fps);
    const track = new Track('video');
    tracks.push(track);
    return new Stream([track]);
  }};
  class Encoder extends EventTarget {
    static isTypeSupported = () => true;
    constructor(stream, {mimeType} = {}) {
      super();
      this.stream = stream;
      this.mimeType = mimeType ?? 'audio/mp4';
      recorders.push(this);
    }
    start() { this.state = 'recording'; }
    chunk(text) {
      this.dispatchEvent(Object.assign(new Event('dataavailable'), {data: new Blob([text], {type: this.mimeType})}));
    }
    stop() {
      this.state = 'inactive';
      queueMicrotask(() => {
        this.chunk('final');
        this.dispatchEvent(new Event('stop'));
      });
    }
  }
  for (const [obj, key, value] of [[globalThis,'MediaRecorder',Encoder], [globalThis,'MediaStream',Stream],
    [navigator,'mediaDevices',devices]]) {
    const before = Object.getOwnPropertyDescriptor(obj, key);
    Object.defineProperty(obj, key, {configurable: true, value});
    t.after(() => before ? Object.defineProperty(obj, key, before) : delete obj[key]);
  }
  const recorder = new PerformanceRecorder({context, output, canvas,
    onStop: result => takes.push(result), onError: e => errors.push(e)});
  t.after(() => recorder.dispose());
  function cleaned() {
    assert.deepEqual(output.targets, new Set([speakers]));
    assert.deepEqual(source.targets, new Set());
    assert.ok(tracks.every(t => t.readyState === 'ended'));
  }
  return {recorder, context, Encoder, devices, canvas, captures, requests, recorders,
    takes, errors, gains, mic, source, speakers, cleaned};
}

test('audio-only omits video and hardware capture, retains final chunk, measures audio clock time', async t => {
  const {recorder, context, captures, requests, recorders, takes, cleaned} = setup(t);
  assert.equal(await recorder.start({mode: 'audio'}), 7);
  assert.deepEqual(captures, []);
  assert.deepEqual(requests, []);
  assert.deepEqual(recorders[0].stream.getTracks().map(t => t.kind), ['audio']);
  recorders[0].chunk('one');
  context.currentTime = 10.2;
  const pending = recorder.stop();
  assert.equal(recorder.state, 'stopping');
  assert.equal(recorder.stop(), pending);
  const conflict = recorder.start({mode:'camera'});
  context.currentTime = 15;
  const result = await pending;
  await assert.rejects(conflict, {name:'InvalidStateError'});
  assert.equal(result.extension, 'webm');
  assert.equal(result.mimeType, 'audio/webm;codecs=opus');
  assert.equal(await result.blob.text(), 'onefinal');
  assert.ok(Math.abs(result.duration - 3.2) < 1e-8);
  assert.deepEqual(takes, [result]);
  assert.equal(await recorder.stop(), null);
  cleaned();
});

test('camera and visualizer use the clean canvas, never request a camera device', async t => {
  const {recorder, captures, requests, recorders, cleaned} = setup(t);
  for (const mode of ['camera', 'visualizer']) {
    await recorder.start({mode, fps:24});
    assert.deepEqual(recorders.at(-1).stream.getTracks().map(t => t.kind), ['video','audio']);
    assert.equal((await recorder.stop()).mode, mode);
    cleaned();
  }
  assert.deepEqual(captures, [24,24]);
  assert.deepEqual(requests, []);
});

test('private microphone mix has independent live gains and finalizes on input loss', async t => {
  const {recorder, source, speakers, requests, recorders, gains, mic, cleaned} = setup(t);
  await recorder.start({mode:'visualizer', microphone:true, micGain:.2, musicGain:.7});
  assert.deepEqual(requests, [{audio:true, video:false}]);
  const reachable = new Set([source]);
  for (const node of reachable) for (const next of node.targets ?? []) reachable.add(next);
  assert.ok(!reachable.has(speakers));
  assert.ok(!recorders[0].stream.getTracks().includes(mic));
  assert.deepEqual(gains.map(g => g.value), [.7,.2]);
  recorder.setLevels({micGain:4});
  recorder.setLevels({musicGain:0});
  assert.deepEqual(gains.map(g => g.value), [0,2]);
  mic.lose();
  assert.equal((await recorder.stop()).reason, 'track-ended');
  cleaned();
});

test('microphone denial fails closed, no silent downgrade or automatic retry', async t => {
  const {recorder, devices, captures, recorders, cleaned} = setup(t);
  devices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
  await assert.rejects(recorder.start({mode:'camera', microphone:'false'}), TypeError);
  await assert.rejects(recorder.start({mode:'camera', microphone:true}), {name:'NotAllowedError'});
  assert.equal(recorder.state, 'idle');
  assert.equal(recorders.length + captures.length, 0);
  cleaned();
});

test('stop cancels an unresolved prompt, late grant cannot affect a new take', async t => {
  const {recorder, devices, mic, cleaned} = setup(t);
  let grant;
  devices.getUserMedia = () => new Promise(resolve => { grant = resolve; });
  const pending = recorder.start({mode:'audio', microphone:true});
  assert.equal(recorder.state, 'starting');
  await recorder.stop();
  await assert.rejects(pending, {name:'AbortError'});
  await recorder.start({mode:'audio'});
  grant(new Stream([mic]));
  await Promise.resolve();
  assert.equal(mic.readyState, 'ended');
  assert.equal(recorder.state, 'recording');
  await recorder.stop();
  cleaned();
});

test('dispose during permission request cancels callbacks and releases every track', async t => {
  const {recorder, mic, takes, cleaned} = setup(t);
  const pending = recorder.start({mode:'audio', microphone:true});
  recorder.dispose();
  await assert.rejects(pending, {name:'AbortError'});
  await assert.rejects(recorder.start({mode:'audio'}), {name:'InvalidStateError'});
  assert.equal(mic.readyState, 'ended');
  assert.equal(recorder.state, 'disposed');
  assert.deepEqual(takes, []);
  cleaned();
});

test('dispose while stop is pending discards late encoder data', async t => {
  const {recorder, mic, takes, cleaned} = setup(t);
  await recorder.start({mode:'camera', microphone:true});
  const pending = recorder.stop();
  recorder.dispose();
  assert.equal(await pending, null);
  assert.equal(mic.readyState, 'ended');
  assert.deepEqual(takes, []);
  cleaned();
});

test('default encoder fallback preserves MP4 type, interruption ends the take', async t => {
  const {recorder, context, Encoder, takes, cleaned} = setup(t);
  Encoder.isTypeSupported = () => false;
  await recorder.start({mode:'audio'});
  context.state = 'suspended';
  context.dispatchEvent(new Event('statechange'));
  await Promise.resolve();
  assert.equal(takes[0].extension, 'm4a');
  assert.equal(takes[0].reason, 'context-interrupted');
  cleaned();
});

test('failed canvas setup and runtime encoder errors cannot leak devices or detach speakers', async t => {
  const {recorder, canvas, mic, errors, takes, recorders, cleaned} = setup(t);
  canvas.captureStream = () => { throw new DOMException('Tainted', 'SecurityError'); };
  await assert.rejects(recorder.start({mode:'camera', microphone:true}), {name:'SecurityError'});
  assert.equal(mic.readyState, 'ended');
  cleaned();
  await recorder.start({mode:'audio'});
  const pending = recorder.stop();
  recorders[0].dispatchEvent(new Event('error'));
  await assert.rejects(pending, /encoding failed/);
  assert.equal(errors.length, 1);
  assert.equal(takes.length, 0);
  cleaned();
});

test('an optimistic codec probe can recover at start without requesting the mic again', async t => {
  const {recorder, Encoder, requests, recorders, mic, cleaned} = setup(t);
  const start = Encoder.prototype.start;
  Encoder.prototype.start = function () {
    if (this.mimeType.startsWith('video/webm')) throw new DOMException('No encoder', 'NotSupportedError');
    start.call(this);
  };
  await recorder.start({mode:'camera', microphone:true});
  assert.equal(recorders.length, 3);
  assert.equal(requests.length, 1);
  const result = await recorder.stop();
  assert.equal(result.extension, 'mp4');
  assert.equal(mic.readyState, 'ended');
  cleaned();
});

test('empty encoder output reports a single error and permits another take', async t => {
  const {recorder, recorders, takes, errors, cleaned} = setup(t);
  await recorder.start({mode:'audio'});
  recorders[0].chunk = () => {};
  await assert.rejects(recorder.stop(), {name:'NotReadableError'});
  assert.equal(takes.length, 0);
  assert.equal(errors.length, 1);
  await recorder.start({mode:'audio'});
  assert.ok((await recorder.stop()).blob.size > 0);
  cleaned();
});

test('preflight rejects inactive audio and unavailable canvas before any mic request', async t => {
  const {recorder, requests, context, canvas, cleaned} = setup(t);
  context.state = 'suspended';
  await assert.rejects(recorder.start({mode:'audio', microphone:true}), {name:'InvalidStateError'});
  context.state = 'running';
  delete canvas.captureStream;
  await assert.rejects(recorder.start({mode:'visualizer', microphone:true}), {name:'NotSupportedError'});
  assert.equal(requests.length, 0);
  cleaned();
});
