import test from 'node:test';
import assert from 'node:assert/strict';
import { EventPlayer, TakeBuilder, retime, practiceTemplate, validateTemplate } from '../../src/engine/performance/index.js';
import { GestureStream } from '../../src/engine/events/index.js';
import { syntheticHand } from '../../playground/gestures/synthetic.js';

function build(details = false) {
  const record = new TakeBuilder({ startedAt: 10, bpm: 90, theme: 'Aurora', instrument: 'Soft Piano', details });
  const stream = new GestureStream();
  const size = { width: 960, height: 540 };
  stream.subscribe(event => record.gesture({ ...event, image: 'private' }, 10 + event.timestamp / 1000));
  for (let i = 0; i <= 20; i++) {
    stream.push({ ...size, hands: [syntheticHand({ ...size, pinch: i >= 7 ? 1 : 0, world: true })], timestamp: 25 * i });
  }
  const meta = { symbol: 'Am', gesture: 'pinch' };
  record.music({ type: 'noteOn', source: 'camera', id: 'old', note: 67, velocity: .8, at: 9 });
  record.music({ type: 'control', name: 'volume', value: .7, at: 10.1 });
  for (const at of [10.4, 11.4]) {
    for (const note of [57,60,64]) {
      record.music({ type: 'noteOn', source: 'camera', id: String(note), note, velocity: .8, at, raw: 'private' }, meta);
    }
    if (at < 11) for (const note of [57,60,64]) record.music({ type: 'noteOff', id: String(note), at: 10.8 });
  }
  record.gesture({ type: 'reset' }, 10.85);
  const take = record.finish(12);
  assert.equal(record.finish(22), take);
  return take;
}

test('relative audio and gesture clocks, exact durations and held-note truncation', () => {
  const take = build();
  assert.equal(take.duration, 2);
  assert.deepEqual(take.music.filter(e => e.type === 'noteOn').map(e => e.time), [.4,.4,.4,1.4,1.4,1.4]);
  assert.deepEqual(take.music.filter(e => e.type === 'noteOff').map(e => e.time), [.8,.8,.8,2,2,2]);
  assert.equal(take.gestures.at(-1).time, .85);
  assert.ok(take.gestures.some(e => e.gesture === 'pinch' && e.phase === 'start'));
  assert.ok(!JSON.stringify(take).includes('private'));
  for (const list of [take.music,take.gestures]) assert.ok(list.every((e,i) => !i || e.time >= list[i - 1].time));
});

test('compact by default, optional normalized points, no imagery, no original SDK object', () => {
  const compact = build(), detailed = build(true);
  assert.doesNotMatch(JSON.stringify(compact), /landmarks|worldLandmarks|private|image|streamId/i);
  const data = detailed.gestures.find(e => e.hands?.length).hands[0];
  assert.equal(data.landmarks.length,21);
  assert.deepEqual(Object.keys(data.landmarks[0]),['x','y','z']);
  assert.doesNotMatch(JSON.stringify(detailed), /worldLandmarks|private|image|streamId/i);
  const copy = retime(detailed, .5, { details: false, instrument: 'Deep Cello', theme: 'Ink' });
  assert.doesNotMatch(JSON.stringify(copy),/landmarks/i);
  assert.equal(copy.duration, 4);
  assert.equal(copy.bpm,45);
  assert.equal(copy.music[1].time,.8);
  assert.equal(copy.gestures.at(-1).time,1.7);
  assert.equal(copy.music[1].instrument,'Deep Cello');
  assert.equal(detailed.music[1].instrument,'Soft Piano');
  assert.equal(detailed.details,true);
  assert.throws(() => retime(detailed, 0));
});

test('practice template preserves distinct re-attacks, pitch and beat spacing while removing private fields', () => {
  const take = build(true);
  const data = practiceTemplate(take);
  assert.equal(data.steps.length,2);
  assert.deepEqual(data.steps[0], { notes: [57,60,64], symbol: 'Am', gesture: 'pinch', beats: 1.5 });
  assert.deepEqual(practiceTemplate(retime(take,1.5)).steps, data.steps);
  assert.doesNotMatch(JSON.stringify(data),/time|landmark|handedness|camera|frame|source/i);
  assert.deepEqual(validateTemplate(JSON.parse(JSON.stringify(data))),data);
  for (const bad of [{version: 2},{bpm: Infinity},{steps: []},{steps: [{ ...data.steps[0], notes: [128] }]},
    { steps: [{ ...data.steps[0], beats: 0 }] }]) assert.throws(() => validateTemplate({ ...data,...bad }));
});

function setup() {
  const events = [], released = [], finished = [];
  let callback;
  const audio = { currentTime: 5, dispatch(e) { events.push(e); }, releaseSource(s) { released.push(s); } };
  const player = new EventPlayer(audio, {
    schedule(fn) { callback = fn; return 7; },
    clear(id) { assert.equal(id, 7); callback = undefined; },
    onEnd() { finished.push(audio.currentTime); },
  });
  const move = time => { audio.currentTime = time; callback?.(); return player.snapshot(); };
  return { audio, player, events, released, finished, move };
}

test('lookahead schedules pitches early, visual events and hand samples follow the audible clock', () => {
  const {player,events,move,finished,released} = setup();
  player.play(build());
  assert.equal(move(5.34).notes.length,0);
  assert.equal(events.filter(e => e.type === 'noteOn').length,3);
  assert.ok(events.filter(e => e.type === 'noteOn').every(e => e.at === 5.4));
  const now = move(5.41);
  assert.equal(now.notes.length,3);
  assert.ok(now.hands[0].gestures.pinch);
  assert.ok(!now.hands[0].landmarks);
  assert.equal(move(5.86).hands.length,0);
  assert.equal(move(6.46).notes.length,3);
  assert.equal(move(7),null);
  move(9);
  assert.deepEqual(finished,[7]);
  assert.equal(released.length,1);
});

test('late clocks skip expired attacks, cancellation invalidates future starts, replays have unique IDs', () => {
  const {player,events,move,finished,released} = setup();
  const take = build();
  player.play(take);
  move(6.35);
  assert.equal(events.filter(e => e.type === 'noteOn').length,3);
  const first = events.find(e => e.type === 'noteOn');
  player.stop();
  player.stop();
  assert.deepEqual(released,[first.source]);
  assert.deepEqual(finished,[]);
  player.play(take);
  move(6.7);
  const second = events.find(e => e.type === 'noteOn' && e.source !== first.source);
  assert.notEqual(second.id, first.id);
  assert.equal(second.note, first.note);
  player.stop();
  assert.equal(released.length,2);
});

test('replay follows original timbres and scenes or replaces both without editing the source', () => {
  const builder = new TakeBuilder({ startedAt: 0, bpm: 110, instrument: 'Warm Synth', theme: 'Aurora' });
  builder.scene('Ocean', .5);
  builder.scene('Ocean', .6);
  builder.music({ type: 'noteOn', id: 'voice', preset: 'Electric Piano', note: 67, velocity: .8, at: .75 });
  const original = builder.finish(2);
  const { player, move, events } = setup();
  player.play(retime(original, 2));
  assert.equal(move(5.24).theme, 'Aurora');
  assert.equal(move(5.25).theme, 'Ocean');
  move(5.33);
  assert.equal(events.at(-1).preset,'Electric Piano');
  player.stop();
  const revised = retime(original, 1, { theme: 'Galaxy', instrument: 'Ambient Bells' });
  assert.deepEqual(revised.scenes, [{ time: 0, theme: 'Galaxy' }]);
  assert.equal(original.scenes.length, 2);
  assert.equal(original.music[0].instrument, 'Electric Piano');
});
