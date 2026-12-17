import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerformanceBus, midiEvent } from '../../src/engine/music/performance.js';

function setup() {
  const events = [];
  let t = 0;
  return { events, bus: new PerformanceBus({ send: e => events.push(e), clock: () => ++t }) };
}

test('chord voices share one timestamp, remember their own pitches and are released only once', () => {
  const { events, bus } = setup();
  const e = { type: 'press', source: 'gesture', id: 'a', notes: [48, 52, 55] };
  assert.equal(bus.handle(e), true);
  assert.equal(bus.handle(e), false);
  e.notes[0] = 77;
  bus.held[0].notes[0] = 88;
  assert.deepEqual(bus.held[0].notes, [48, 52, 55]);
  assert.deepEqual(events.map(x => x.pan), [-1, 0, 1]);
  assert.deepEqual(events.map(x => x.at), [1, 1, 1]);
  bus.releaseAll();
  bus.releaseAll();
  assert.equal(events.length, 6);
  assert.deepEqual(events.slice(0, 3).map(x => x.id), events.slice(3).map(x => x.id));
  assert.ok(events.slice(3).every(x => x.type === 'noteOff' && x.at === 3));
});

test('keyboard, touch and camera holds remain independent even on identical pitches', () => {
  const { events, bus } = setup();
  for (const source of ['keyboard', 'touch', 'gesture']) {
    bus.handle({ type: 'press', source, id: '1', notes: [60] });
  }
  assert.equal(new Set(events.map(e => e.id)).size, 3);
  bus.handle({ type: 'releaseSource', source: 'gesture' });
  assert.equal(bus.held.length, 2);
  assert.equal(bus.handle({ type: 'release', source: 'touch', id: '1' }), true);
  assert.equal(bus.handle({ type: 'release', source: 'touch', id: '1' }), false);
  assert.deepEqual(bus.held.map(h => h.source), ['keyboard']);
  bus.releaseAll();
  assert.equal(events.length, 6);
});

test('invalid chord rejected before partial playback and downstream failure unwinds voices', () => {
  const { events, bus } = setup();
  const msg = { type: 'press', source: 'keys', id: 'a', notes: [48, 129] };
  assert.throws(() => bus.handle(msg), RangeError);
  assert.equal(events.length, 0);
  const failing = new PerformanceBus({ clock: () => 0, send: e => {
    if (e.note === 55) throw Error('backend failed');
    events.push(e);
  } });
  assert.throws(() => failing.handle({ ...msg, notes: [48, 55] }), /backend failed/);
  assert.equal(failing.held.length, 0);
  assert.equal(events[1].type, 'noteOff');
  assert.equal(events[1].id, events[0].id);
});

test('MIDI note-off, zero velocity, channel isolation, volume, bend and invalid packets', () => {
  const { bus, events } = setup();
  bus.handle(midiEvent([0x90, 64, 127], 'port'));
  bus.handle(midiEvent([0x91, 64, 80], 'port'));
  assert.equal(events[0].velocity, 1);
  bus.handle(midiEvent([0x90, 64, 0], 'port'));
  assert.deepEqual(bus.held.map(e => e.source), ['midi/port/1']);
  bus.handle(midiEvent([0xb1, 123, 0], 'port'));
  assert.equal(bus.held.length, 0);
  assert.equal(midiEvent([0x88, 64, 100]).type, 'release');
  assert.equal(midiEvent([0xe0, 0, 64]).value, 0);
  assert.equal(midiEvent([0xe0, 0, 0]).value, -2);
  bus.handle(midiEvent([0xb0, 7, 127]));
  assert.equal(events.at(-1).name, 'volume');
  assert.equal(events.at(-1).value, 1);
  for (const data of [[], [0xf0, 0, 1], [0x90, 199, 111], [0x90, 60], [0xb0, 2, 50]]) assert.equal(midiEvent(data), null);
});
