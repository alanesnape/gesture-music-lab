// Music Profile's local controls and single-note estimator. Synthetic samples
// exercise the DSP only. No captured speech, camera input or model inference.
import assert from "node:assert/strict";
import test from "node:test";
import { arrange, customTemplate } from "../assets/lab/arrange.js";
import { templates } from "../assets/lab/catalog.js";
import { initial, normalizeLibrary } from "../assets/lab/library.js";
import { changeFor, cleanProfile, defaultProfile, detectPitch, noteHz, noteName,
  soundNames, speeds, styles } from "../assets/lab/preferences.js";

const profile={low:45,high:72,tone:"cello",style:"Cinematic",rate:.75,octave:-1,gesture:"fixed-right"};
const samples=(fn,length=4096)=>Float32Array.from({length},(_,i)=>fn(i));
const sine=(hz,rate,amplitude=.15,offset=0)=>samples(i=>offset+amplitude*Math.sin(2*Math.PI*hz*i/rate+.37));
const blue=templates.find(t=>t.id==="blue-hour");

test("a range can be omitted, but partial, reversed, out-of-bounds or nonnumeric ranges are rejected",()=>{
  const blank=defaultProfile();
  assert.deepEqual(cleanProfile(blank),blank);
  assert.deepEqual(cleanProfile({...profile,low:33,high:84}),{...profile,low:33,high:84});
  for (const patch of [
    {low:null},{high:null},{high:45},{low:74},{low:32},{high:85},{low:34.2},{low:"45"},{high:NaN},
    {rate:"1"},{rate:0},{octave:2},{tone:"constructor"},{tone:["guitar"]},{gesture:"unknown"},{style:"unknown"}
  ]) assert.equal(cleanProfile({...profile,...patch}),null,JSON.stringify(patch));
  assert.equal(cleanProfile(null),null);
  assert.equal(cleanProfile({}),null);
});

test("only supported preference fields survive local persistence",()=>{
  const untrusted={...profile,unknown:true,samples:[.1,.2]};
  assert.deepEqual(cleanProfile(untrusted),profile);
  assert.deepEqual(normalizeLibrary({profile:untrusted}).profile,profile);
  assert.equal(normalizeLibrary({profile:{...profile,high:30}}).profile,null);
  assert.equal(normalizeLibrary({}).profile,null);
  for (const [name,values] of Object.entries({
    tone:["",...Object.keys(soundNames)], style:["",...styles], rate:speeds,
    gesture:["easy","original","fixed-right"],octave:[-1,0,1]
  })) {
    for (const value of values) {
      const p={...profile,[name]:value};
      assert.deepEqual(cleanProfile(p),p);
    }
  }
});

test("all selectable notes map to the corresponding names and frequencies",()=>{
  assert.equal(noteName(33),"A1");
  assert.equal(noteName(60),"C4");
  assert.equal(noteName(61),"C♯4");
  assert.equal(noteName(84),"C6");
  assert.equal(noteHz(69),440);
  assert.equal(noteHz(45),110);
  for(let midi=33;midi<=84;midi++) {
    assert(Math.abs(noteHz(midi+12)/noteHz(midi)-2)<1e-12);
  }
});

test("steady single tones across the 52-note menu decode accurately at common sample rates",()=>{
  for (const rate of [16000,44100,48000,96000]) {
    for(let midi=33;midi<=84;midi++) {
      const measured=detectPitch(sine(noteHz(midi),rate,.18,.023),rate);
      assert(Number.isFinite(measured) && Math.abs(measured-midi)<.05,
        "Expected "+noteName(midi)+" at "+rate+" Hz, got "+measured);
    }
  }
  const harmonic=samples(i=>.09*Math.sin(2*Math.PI*220*i/48000)+.14*Math.sin(2*Math.PI*440*i/48000));
  assert(Math.abs(detectPitch(harmonic,48000)-57)<.05);
});

test("silence, DC offsets, weak, noisy, changing and invalid signals do not produce a range",()=>{
  let state=1709;
  const noise=samples(()=>{ state=(Math.imul(1664525,state)+1013904223)>>>0; return state/2**32-.5; });
  const rate=48000;
  for (const x of [null,new Float32Array(4096),samples(()=>.5),samples(()=>NaN),sine(220,rate,.001),
    noise,samples(i=>.12*Math.sin(2*Math.PI*(180+.06*i)*i/rate)),sine(40,rate),sine(noteHz(85),rate),sine(1600,rate),sine(55,rate).slice(0,20)]) {
    assert.equal(detectPitch(x,rate),null);
  }
  assert.equal(detectPitch(sine(220,rate),NaN),null);
  assert.equal(detectPitch(sine(220,rate),4000),null);
});

test("profile sound, rate, hand preference and register never infer a key from a saved vocal range",()=>{
  const prior={...initial(blue),shift:3};
  const result=changeFor(blue,prior,"profile",profile);
  assert.equal(result.tone,profile.tone);
  assert.equal(result.rate,profile.rate);
  assert.equal(result.octave,profile.octave);
  assert.equal(result.shift,3);
  assert.deepEqual(changeFor(blue,prior,"profile",{...profile,low:35,high:44}),result);
  assert.deepEqual(changeFor(blue,prior,"profile",{...profile,low:null,high:null}),result);
  assert.deepEqual(prior,{...initial(blue),shift:3});
  const seventh=customTemplate("C G7 Am F");
  const next=changeFor(seventh,initial(seventh),"profile",profile);
  assert(arrange(seventh,next).steps.every(s=>s.rightFingers.join()==="index"));
  assert.throws(()=>changeFor(blue,prior,"profile",null));
  assert.throws(()=>changeFor(blue,prior,"profile",{...profile,low:80}));
});

test("local presets keep a copy of the starting version and only an explicit lower request transposes it",()=>{
  const start=initial(blue);
  assert.deepEqual(changeFor(blue,start,"lower"),{...start,shift:-2});
  assert.deepEqual(changeFor(blue,start,"soft"),{...start,tone:"guitar",rate:.75,octave:-1});
  assert.deepEqual(changeFor(blue,start,"cinema"),{...start,tone:"cello"});
  const simple=changeFor(blue,start,"simple");
  assert.equal(simple.shift,start.shift);
  assert.equal(simple.rate,.75);
  assert.equal(simple.optimize,true);
  assert.equal(simple.simplify,true);
  assert.deepEqual(start,initial(blue));
});
