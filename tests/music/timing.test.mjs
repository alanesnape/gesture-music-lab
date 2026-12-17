import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sequencer } from '../../src/engine/sequencer/index.js';
import { parseProgression } from '../../src/engine/music/index.js';

function transport(options = {}) {
  let now = 0;
  let pulse;
  const sent = [];
  const releases = [];
  const seq = new Sequencer({
    clock: () => now, bpm: 120,
    send: event => sent.push(event),
    release: (...args) => releases.push(args),
    setInterval(fn, ms) {
      assert.equal(ms, options.intervalMs ?? 25);
      assert.equal(pulse, undefined, 'only one active timer');
      pulse = fn;
      return fn;
    },
    clearInterval(fn) {
      assert.equal(pulse, fn);
      pulse = undefined;
    },
    ...options,
  });
  return {
    seq, sent, releases,
    get active() { return !!pulse; },
    jump(seconds, tick = true) {
      now = seconds;
      if (tick) pulse?.();
    },
  };
}

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8,
  `expected ${expected}, received ${actual}`);
const pair = [{ notes: [60], beats: 1 }, { notes: [65], beats: 1 }];

test('lookahead queues audio edges but the displayed beat follows audio time', () => {
  const rig = transport();
  const { seq, sent } = rig;
  rig.jump(10);
  assert.equal(seq.position, null);
  seq.play(pair, { loop: false });
  assert.equal(seq.playing, true);
  assert.deepEqual(sent, [{
    id: sent[0].id, type: 'noteOn', source: 'sequence', note: 60, at: 10, velocity: 0.72, pan: 0,
  }]);
  rig.jump(10.39);
  assert.equal(sent.length, 1);
  rig.jump(10.41);
  assert.deepEqual(sent[1], { type: 'noteOff', source: 'sequence', id: sent[0].id, at: 10.5 });
  assert.equal(sent[2].note, 65);
  assert.equal(sent[2].at, 10.5);
  assert.equal(seq.position.index, 0);
  close(seq.position.beat, 0.82);
  rig.jump(10.5, false);
  assert.deepEqual(seq.position, { index: 1, cycle: 0, beat: 0, beats: 1 });
  rig.jump(10.92);
  assert.equal(sent[3].id, sent[2].id);
  assert.equal(sent[3].at, 11);
  assert.equal(seq.playing, true);
  rig.jump(11);
  assert.equal(seq.position, null);
  assert.equal(rig.active, false);
  assert.equal(sent.length, 4);
});

test('each chord spreads across the stereo field and explicit step pan wins', () => {
  const { seq, sent, jump } = transport();
  const score = parseProgression('C:1 F:1');
  score[1].pan = 0.25;
  score[1].velocity = 0.45;
  seq.play(score);
  score[1].notes.length = 0;
  assert.deepEqual(sent.map(e => e.pan), [-1, 0, 1]);
  jump(0.45);
  assert.deepEqual(sent.slice(3, 6).map(e => e.type), Array(3).fill('noteOff'));
  assert.deepEqual(sent.slice(6).map(e => e.pan), Array(3).fill(0.25));
  assert.ok(sent.slice(6).every(e => e.velocity === 0.45));
  seq.stop();
});

test('changing tempo within a sustained note updates its remaining duration without reattack', () => {
  const { seq, sent, jump, releases } = transport();
  seq.play(pair);
  jump(0.25);
  seq.setBpm(60);
  assert.equal(seq.bpm, 60);
  close(seq.position.beat, 0.5);
  jump(0.5);
  assert.equal(sent.length, 1);
  close(seq.position.beat, 0.75);
  jump(0.68);
  assert.equal(sent[1].type, 'noteOff');
  close(sent[1].at, 0.75);
  close(sent[2].at, 0.75);
  assert.equal(releases.length, 0);
});

test('multiple tempo changes preserve a queued transition and apply to its following beat', () => {
  const { seq, sent, jump, releases } = transport();
  seq.play(pair);
  jump(0.42);
  assert.equal(sent.length, 3);
  seq.setBpm(80);
  jump(0.45);
  seq.setBpm(60);
  assert.equal(sent.length, 3);
  assert.equal(seq.position.index, 0);
  close(seq.position.beat, 0.9);
  jump(0.5);
  assert.equal(seq.position.index, 1);
  close(seq.position.beat, 0);
  jump(1.0);
  close(seq.position.beat, 0.5);
  jump(1.41);
  assert.equal(sent.length, 5);
  close(sent[3].at, 1.5);
  close(sent[4].at, 1.5);
  jump(1.5);
  assert.equal(seq.position.cycle, 1);
  assert.equal(seq.position.index, 0);
  assert.equal(releases.length, 0);
});

test('a suspended clock does not duplicate queued attacks, and a late timer skips missed loops', () => {
  const { seq, sent, jump } = transport();
  seq.play(pair);
  jump(0.43);
  for (let i = 0; i < 50; i++) jump(0.43);
  assert.equal(sent.length, 3);
  jump(1000.75);
  assert.equal(sent.length, 5);
  assert.equal(sent[3].id, sent[2].id);
  assert.equal(sent[4].note, 65);
  assert.equal(sent[4].at, 1000.75);
  assert.deepEqual(seq.position, { cycle: 1000, index: 1, beat: 0.5, beats: 1 });
  jump(1000.93);
  assert.equal(sent[6].at, 1001);
  assert.equal(sent[6].note, 60);
});

test('a missed finite ending releases held voices without replaying the rest of the score', () => {
  const rig = transport();
  rig.seq.play(pair, { loop: false });
  rig.jump(42);
  assert.equal(rig.sent.length, 2);
  assert.deepEqual(rig.sent[1], { type: 'noteOff', id: rig.sent[0].id, source: 'sequence', at: 42 });
  assert.equal(rig.seq.playing, false);
  assert.equal(rig.active, false);
});

test('stop, restart and disposal cancel by source, with no reusable voice IDs', () => {
  const rig = transport();
  const { seq, sent, releases, jump } = rig;
  seq.play(pair);
  jump(0.43);
  seq.stop();
  seq.stop();
  assert.equal(rig.active, false);
  assert.deepEqual(releases, [['sequence', 0.43]]);
  jump(2);
  assert.equal(sent.length, 3);
  seq.play(pair);
  seq.play(pair);
  assert.equal(rig.active, true);
  seq.dispose();
  seq.dispose();
  assert.equal(rig.active, false);
  assert.equal(releases.length, 3);
  const ids = sent.filter(e => e.type === 'noteOn').map(e => e.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.throws(() => seq.play(pair), /disposed/);
});

test('fractional beat loops stay aligned and bound event counts through rapid tempo updates', () => {
  const { seq, sent, jump } = transport();
  seq.play([{ notes: [60, 60], beats: 0.125 }, { notes: [], beats: 0.125 }]);
  for (let i = 1; i <= 3000; i++) {
    jump(i / 100);
    seq.setBpm(70 + (i * 23) % 240);
    assert.ok(seq.position.beat >= 0 && seq.position.beat < 0.125);
  }
  assert.ok(sent.length > 500 && sent.length < 3000);
  const held = new Set();
  let last = 0;
  for (const event of sent) {
    assert.ok(event.at >= last);
    last = event.at;
    if (event.type === 'noteOn') {
      assert.ok(!held.has(event.id));
      held.add(event.id);
    } else {
      assert.ok(held.delete(event.id));
    }
    assert.ok(held.size <= 2);
  }
  seq.stop();
});

test('invalid score or tempo leaves valid playback intact, and receiver errors cancel outstanding voices', () => {
  const { seq, sent } = transport();
  seq.play(pair);
  for (const value of [0, 401, Infinity, NaN]) assert.throws(() => seq.setBpm(value), /BPM/);
  assert.throws(() => seq.play([]), /nonempty/);
  assert.throws(() => seq.play([{ notes: [128], beats: 1 }]), /MIDI/);
  assert.throws(() => seq.play([{ notes: [60], beats: 0 }]), /beats/);
  assert.throws(() => seq.play([{ notes: [60], beats: 1, pan: 2 }]), /pan/);
  assert.equal(seq.bpm, 120);
  assert.equal(seq.playing, true);
  assert.equal(sent.length, 1);
  const failing = transport({ send() { throw new Error('receiver failed'); } });
  assert.throws(() => failing.seq.play(pair), /receiver failed/);
  assert.equal(failing.active, false);
  assert.deepEqual(failing.releases, [['sequence', 0]]);
});
