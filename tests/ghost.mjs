// Offline geometry and music invariants. Landmark fixtures test the controller,
// not the camera model or a person's ability to make each shape.
import test from "node:test";
import assert from "node:assert/strict";
import { arrange, customTemplate } from "../assets/lab/arrange.js";
import { templates } from "../assets/lab/catalog.js";
import { handFeedback, locateHand, fitFrame, cueClock } from "../assets/lab/ghost.js";
import { matchesGesture } from "../assets/lab/stage.js";
import { readPose, chordNotes } from "../assets/music.js";

function hand(fingers, side, minor=false) {
  const h=Array.from({length:21},()=>({x:.5,y:.57}));
  h[0].x=minor ? .39 : .5; h[0].y=.82;
  h[4].x+= (side==="left"?-1:1)*(fingers.includes("thumb")?.04:-.04);
  ["index","middle","ring","little"].forEach((name,i)=>{
    h[8+i*4].y=fingers.includes(name) ? .2 : .64;
  });
  return h;
}

test("every template target matches both finger sets, the mapper and sounding pitches",()=>{
  let total=0;
  for(const template of templates) {
    const score=arrange(template);
    for (const step of score.steps) {
      const l=hand(step.leftFingers,"left",!step.major),r=hand(step.rightFingers,"right");
      const played=readPose(l,r);
      const frame={...played, rightIndexUp:r[8].y<r[6].y, transpose:1, frequencies:chordNotes(played,score.tonicHz)};
      assert.ok(matchesGesture(step,frame,l,r));
      assert.equal(matchesGesture(step,null,l,r),false);
      assert.equal(matchesGesture(step,frame,null,r),false);
      assert.equal(matchesGesture(step,frame,l,null),false);
      assert.equal(matchesGesture(step,{...frame,frequencies:frame.frequencies.map(hz=>hz*2)},l,r),false);
      total++;
    }
  }
  assert.ok(total >= 71);
});

test("same finger count, a tucked thumb or wrong wrist gives a specific correction",()=>{
  const score=arrange(templates[0]), step=score.steps[1];
  const right=hand(["index"],"right");
  const left=hand(["ring"],"left",true);
  const pose=readPose(left,right);
  assert.equal(pose.degree,step.degree);
  assert.equal(matchesGesture(step,{...pose,rightIndexUp:true,transpose:1,frequencies:step.notes},left,right),false);
  assert.equal(handFeedback(left,"left",step).tip,"Tuck your ring finger");
  assert.equal(handFeedback(hand(["index"],"left"),"left",step).tip,"Shift your wrist right");
  assert.equal(handFeedback(hand(["index","little"],"left"),"left",score.steps[4]).tip,"Raise your thumb");
  assert.equal(handFeedback(right,"right",step).match,true);
  assert.equal(handFeedback(null,"right",step).match,false);
});

test("mirrored frame projection scales from the palm, independent of finger extension",()=>{
  const frame=fitFrame(960,480,640,480);
  assert.deepEqual(frame,{x:160,y:0,width:640,height:480});
  const l=hand(["index"],"left");
  l[0].x=.6;
  const position=locateHand(l,frame);
  assert.equal(position.x,416);
  assert.equal(position.y,.82*480);
  l[8].y=.01;
  assert.deepEqual(locateHand(l,frame),position);
  l[0].y=.71; l[0].x=.5;
  const after=locateHand(l,frame), eased=locateHand(l,frame,position);
  assert.ok(after.size<eased.size && eased.size<position.size);
  assert.ok(position.x<eased.x && eased.x<after.x);
  assert.equal(locateHand(null,frame),null);
});

test("guided clock requires authored timing and respects speed, pause, resume and restart",()=>{
  assert.equal(cueClock(arrange(templates[0])),null);
  assert.equal(cueClock(arrange(customTemplate("C G"))),null);
  assert.equal(cueClock({timing:"authored",steps:[{durationMs:NaN}]}),null);
  const clock=cueClock({timing:"authored",steps:[{durationMs:400},{durationMs:600}]},.5);
  assert.equal(clock.read(1000).fraction,0);
  clock.start(1000);
  assert.equal(clock.read(1700).index,0);
  clock.pause(1700);
  assert.equal(clock.read(7000).fraction,.35);
  clock.start(7100);
  assert.equal(clock.read(7200).index,1);
  assert.deepEqual(clock.read(8400),{index:2,fraction:1,finished:true});
  assert.equal(clock.running,false);
  clock.start(9000);assert.equal(clock.read(9000).index,0);
  clock.reset();assert.equal(clock.running,false);
});
