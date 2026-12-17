import test from "node:test";
import assert from "node:assert/strict";
import { cueImage, cues, slotAt, slotCenter } from "../../assets/lab/cues.js";
import { PracticeGuide } from "../../assets/lab/ghost.js";
import { GhostGuide } from "../../src/engine/ghost/index.js";

const c = {chord:"C", notes:[60,64,67], slot:0, slots:2, beats:2};
const f = {chord:"F", notes:[60,65,69], slot:1, slots:2, beats:1};
const score = {timing:"authored", bpm:120, steps:[c,c,f]};
const attack = (time, id, step = c) => ({
  time, id, source:"gesture", phase:"start", gesture:"pinch", handedness:"Right",
  slot:step.slot, notes:step.notes, muted:false
});

test("the mirrored grid inverts its hit centers and excludes blank tiles", () => {
  for (let slots=1; slots<=64; slots++) {
    for (let slot=0; slot<slots; slot++) {
      const {x,y} = slotCenter(slot,slots);
      assert.equal(slotAt({slots},x,y),slot);
      assert.equal(slotAt(slots,x,y),slot);
      assert.equal(slotAt(slots,1-x,y),null);
    }
  }
  assert.equal(slotAt(4,.07,.22),0);
  assert.equal(slotAt(4,.175,.50),1);
  assert.equal(slotAt(4,.49,.78),3);
  assert.equal(slotAt(5,.49,.78),null);
  assert.equal(slotAt(7,NaN,.5),null);
  assert.equal(slotAt(2,.1,.1),null);
  assert.equal(slotAt(0,.1,.5),null);
  assert.equal(slotCenter(8,8),null);
  assert.equal(cues({slot:4,slots:6}).left,"Hold over row 2, tile 1");
  assert.notEqual(cueImage(c,"left"),cueImage(f,"left"));
  assert.equal(cueImage(c,"right"),cueImage(f,"right"));
  assert.match(cueImage(c,"right"),/^data:image\/svg\+xml,/);
});

test("self-paced requires the exact sounding pitches, position and a new right pinch", () => {
  const guide = new PracticeGuide(score);
  guide.reset(10);
  assert.equal(guide.strike(attack(9,0)), false);
  let id = 0;
  for (const change of [
    {source:"pad"}, {source:"keyboard"}, {source:"sequence"}, {source:"preview"},
    {source:undefined}, {phase:"hold"}, {phase:"end"}, {phase:undefined},
    {gesture:"fist"}, {handedness:"Left"}, {slot:1}, {slot:null}, {muted:true},
    {notes:[60,64]}, {notes:[72,76,79]}, {notes:[60,63,67]}
  ]) {
    id++;
    assert.equal(guide.strike({...attack(10+id/10,id), ...change}),false);
  }
  assert.equal(guide.read(60).index,0);
  assert.equal(guide.strike({...attack(61,"a"), notes:[64,60,67]}),true);
  assert.equal(guide.strike(attack(62,"a")),false);
  assert.equal(guide.strike(attack(61,"b")),false);
  assert.equal(guide.read(62).index,1);
  assert.equal(guide.strike(attack(63,"b")),true);
  assert.equal(guide.strike(attack(64,"c",f)),true);
  assert.equal(guide.read(65).index,3);
  assert.equal(guide.read(65).visible,false);
  assert.deepEqual([...guide.matched],[0,1,2]);
  guide.reset(66);
  assert.equal(guide.read(66).hits,0);
  assert.equal(guide.matched.size,0);
});

test("timed windows score captured edges once, independently of redraws or elapsed beats", () => {
  const guide = new PracticeGuide(score, .5);
  assert.equal(guide.reset(1,"guided"),true);
  assert.equal(guide.read(8).running,false);
  assert.equal(guide.strike(attack(8,"early")),false);
  guide.engine.start(10);
  assert.equal(guide.read(11).progress,.2);
  guide.engine.pause(11);
  assert.equal(guide.strike(attack(12,"paused")),false);
  assert.equal(guide.read(20).progress,.2);
  guide.engine.resume(21);
  assert.equal(guide.read(21.9).index,0);
  assert.equal(guide.strike(attack(22,"second")),true);
  assert.equal(guide.strike(attack(23,"again")),false);
  assert.equal(guide.read(24).index,2);
  assert.equal(guide.read(25).completed,true);
  assert.equal(guide.read(25).progress,1);
  assert.equal(guide.read(25).running,false);
  assert.deepEqual([...guide.matched],[1]);
});

test("preview timing, incomplete beat data and free play cannot start a timed lesson", () => {
  for (const plan of [
    {...score,timing:"preview"}, {...score,bpm:0}, {...score,bpm:undefined},
    {...score,steps:[c,{...f,beats:NaN}]}, null
  ]) {
    const guide = new PracticeGuide(plan);
    assert.equal(guide.reset(1,"guided"),false);
    assert.equal(guide.reset(1,"free"),true);
    assert.equal(guide.read(2).visible,false);
    assert.equal(guide.strike(attack(3,"pad")),false);
    assert.equal(guide.matched.size,0);
  }
});

test("inference feedback expires, ignores stale frames, and never awards a hit", () => {
  const guide = new PracticeGuide(score);
  guide.reset(1);
  const left = {handedness:"Left",center:{x:.8,y:.56}};
  const right = {handedness:"Right",center:{x:.245,y:.6}, pinchReady:true, gestures:{}};
  guide.observe({time:2, hands:[left,right],slot:0});
  guide.observe({time:1.99, hands:[],slot:null});
  assert.equal(guide.read(2.1).selection.slot,0);
  assert.equal(guide.read(2.1).ready,true);
  assert.equal(guide.read(2.4).selection,null);
  assert.equal(guide.read(2.4).ready,false);
  guide.observe({time:3,hands:[left,left],slot:0});
  assert.equal(guide.read(3).selection,null);
  assert.equal(guide.read(3).hits,0);
});

test("custom ghost targets are validated and copied from sensor coordinates", () => {
  const point = {x:.25,y:.57};
  const engine = new GhostGuide({target:point});
  point.x = .5;
  assert.deepEqual(engine.target,{x:.25,y:.57});
  assert.throws(() => new GhostGuide({target:{x:.5,y:NaN}}),RangeError);
});
