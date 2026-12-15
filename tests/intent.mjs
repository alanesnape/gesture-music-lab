// Deterministic engine tests. No model, identity, microphone or network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { templates } from "../assets/lab/catalog.js";
import { arrange, customTemplate } from "../assets/lab/arrange.js";
import { applyIntent, intentSchema, validateRequest, verifyProposal } from "../assets/lab/intent.js";
import { providerPayload } from "../server/provider.mjs";

const current={shift:0,octave:0,tone:"warmSynth",rate:1,simplify:false,optimize:false};
const keep={result:"edit",semitones:0,tone:"keep",register:"keep",pace:"keep",harmony:"keep",hands:"keep"};
const req={songId:"custom", prompt:"  这首歌太高了。  ",chords:"C G7 Am F",settings:current,
  profile:{tone:"cello",style:"Acoustic",gesture:"fixed-right",rate:.75,octave:-1}};
const song=customTemplate(req.chords);
const code=value=>error=>error.code===value;

test("strict request permits only current catalog chords or supported custom chords",()=>{
  const normalized=validateRequest(req);
  assert.equal(normalized.prompt,req.prompt.trim());
  assert.deepEqual(normalized.song,song);
  for (const t of templates) {
    const body={...req,songId:t.id,chords:t.phrases.map(p=>p.join(" ")).join(" | ")};
    assert.equal(validateRequest(body).song,t);
    assert.throws(()=>validateRequest({...body,chords:body.chords+" G"}),code("invalid_song"));
  }
  for (const change of [{prompt:"   "},{prompt:"a".repeat(601)},{songId:"bogus"},
    {chords:"CCC"},{chords:"C D E F G A B Eb"},{owner:"other"},{profile:{low:42,high:76}},
    {profile:{rate:99}},{profile:{tone:"toString"}},{profile:{style:"bogus"}},{profile:{gesture:"x"}}]) {
    assert.throws(()=>validateRequest({...req,...change}));
  }
  for (const change of [{rate:0},{rate:"1"},{octave:2},{simplify:1},{tone:"constructor"},
    {optimize:"false"},{shift:-13},{shift:.5},{notes:[440]}]) {
    assert.throws(()=>validateRequest({...req,settings:{...current,...change}}),code("invalid_settings"));
  }
});

test("the model tool is strict, singular and receives no raw chart or song metadata",()=>{
  const msg=providerPayload("test-model",validateRequest(req));
  assert.equal(msg.store,false);
  assert.equal(msg.parallel_tool_calls,false);
  assert.equal(msg.tools.length,1);
  assert.equal(msg.tools[0].strict,true);
  assert.equal(msg.tools[0].name,msg.tool_choice.name);
  assert.equal(intentSchema.additionalProperties,false);
  assert.deepEqual(intentSchema.required,Object.keys(intentSchema.properties));
  assert.deepEqual(Object.keys(JSON.parse(msg.input)).sort(),["preferences","prompt","settings","summary"]);
  assert(!msg.input.includes(req.chords));
  assert.equal(JSON.parse(msg.input).summary.hasVocalMelody,false);
});

test("relative pitch preserves right hand on all 71 steps and changes frequencies exactly",()=>{
  const intent={...keep,semitones:-2,hands:"preserve-right"};
  let count=0;
  for (const t of templates) {
    const next=applyIntent(t,current,intent);
    const old=arrange(t,current), score=arrange(t,next);
    for (const [i,s] of score.steps.entries()) {
      count++;
      assert.deepEqual(s.rightFingers,old.steps[i].rightFingers);
      assert(Math.abs(s.notes[0]/old.steps[i].notes[0]-2**(-2/12))<1e-9);
    }
    assert.deepEqual(verifyProposal(t,current,{settings:next,intent}),next);
  }
  assert.equal(count,71);
  assert.equal(current.shift,0);
});

test("register, tempo, timbre and hand optimization are independent of singing pitch",()=>{
  const next=applyIntent(song,current,{...keep,register:"low",tone:"guitar",pace:"slower",hands:"easy"});
  assert.deepEqual(next,{...current,octave:-1,tone:"guitar",rate:.75,optimize:true});
  assert.equal(applyIntent(song,current,{...keep,pace:"1.5"}).rate,1.5);
  assert.equal(applyIntent(song,current,{...keep,pace:"faster"}).rate,1.25);
  assert.throws(()=>applyIntent(song,{...current,rate:.5},{...keep,pace:"slower"}),code("pace_limit"));
  assert.throws(()=>applyIntent(song,{...current,shift:11},{...keep,semitones:2}),code("pitch_limit"));
});

test("right-index simplification rejects a conflicting request or diminished seventh",()=>{
  const settings=applyIntent(song,current,{...keep,hands:"fixed-right"});
  assert.equal(settings.simplify,true);
  assert(arrange(song,settings).steps.every(s=>s.rightFingers.join()==="index"));
  assert.throws(()=>applyIntent(customTemplate("C Gdim7"),current,{...keep,hands:"fixed-right"}),code("hand_conflict"));
  assert.throws(()=>applyIntent(song,current,{...keep,hands:"fixed-right",harmony:"original"}),code("hand_conflict"));
  assert.throws(()=>applyIntent(song,current,{...keep,hands:"preserve-right",harmony:"simplify"}),code("hand_conflict"));
});

test("bad model arguments, no-op, missing melody and altered results never reach preview",()=>{
  const intent={...keep,pace:"slower"};
  const settings=applyIntent(song,current,intent);
  for (const invalid of [{...intent,semitones:99},{...intent,pace:2},{...intent,gesture:"new"},
    {...intent,notes:[1,2,3]},{...intent,melody:true},{...intent,tone:"piano"},null,[]]) {
    assert.throws(()=>applyIntent(song,current,invalid),code("invalid_intent"));
  }
  assert.throws(()=>applyIntent(song,current,keep),code("unchanged"));
  assert.throws(()=>applyIntent(song,current,{...keep,result:"needs-melody"}),code("needs_melody"));
  assert.throws(()=>applyIntent(song,current,{...keep,result:"unsupported"}),code("unsupported"));
  assert.throws(()=>verifyProposal(song,current,{settings:{...settings,shift:1},intent}),code("invalid_response"));
  assert.throws(()=>verifyProposal(song,{...current,octave:1},{settings,intent}),code("invalid_response"));
  assert.throws(()=>verifyProposal(song,current,{settings,intent,notes:[]}),code("invalid_response"));
});
