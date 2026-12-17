import assert from "node:assert/strict";
import test from "node:test";
import { arrange, customTemplate } from "../../assets/lab/arrange.js";
import { templates } from "../../assets/lab/catalog.js";
import { generateLocal, genreNames, moodNames } from "../../assets/lab/generator.js";
import { makeProject } from "../../assets/lab/projects.js";
import { encodeArrangement, decodeArrangement } from "../../assets/lab/share-codec.js";

const pack = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const read = project => JSON.parse(Buffer.from(encodeArrangement(project),"base64url").toString());
const roundTrip = project => {
  const payload=encodeArrangement(project);
  assert.match(payload,/^[A-Za-z0-9_-]{1,6144}$/);
  const other=decodeArrangement(payload);
  assert.notEqual(other.uid,project.uid);
  assert.deepEqual(other.settings,project.settings);
  assert.equal(other.guide,project.guide);
  assert.equal(other.theme,project.theme);
  assert.deepEqual(arrange(other.song,other.settings),arrange(project.song,project.settings));
  assert.equal(encodeArrangement(other),payload);
  return other;
};

test("All catalogue editions restore the original credits and independently playable music",()=>{
  for(const song of templates){
    const p=makeProject(song);
    p.song.bpm=137;
    Object.assign(p.settings,{shift:-4,rate:1.25,octave:1,simplify:true,optimize:true,tone:"brightSynth"});
    p.guide="assisted";
    p.theme="camera";
    p.song.source="Private attribution";
    p.song.title="Private name";
    const copy=roundTrip(p);
    assert.equal(copy.name,song.title);
    assert.deepEqual(copy.song,{...song,bpm:137});
    assert.equal(copy.rootId,song.id);
    copy.song.phrases[0][0]="changed";
    assert.notEqual(song.phrases[0][0],"changed");
    assert.notEqual(p.song.phrases[0][0],"changed");
  }
});

test("Composer links preserve key and beat lengths without private strings or media",()=>{
  const song=customTemplate("Cmaj7 Am7 | F G7");
  song.mappingKey="C";
  song.beats=[[1.5,2.5],[2,4]];
  const p=makeProject(song,undefined,{guide:"free",name:"Private title"});
  const original=encodeArrangement(p);
  Object.assign(p,{uid:"private-user",savedAt:0,rootId:"private-tree",parentId:"private-source",
    recording:{blob:"raw camera"},email:"private@example.com",token:"private credential",edits:[{comment:"private"}]});
  Object.assign(p.song,{description:"private",title:"private",prompt:"private",source:"private"});
  p.settings.secret="private";
  assert.equal(encodeArrangement(p),original);
  delete p.settings.secret;
  const copy=roundTrip(p);
  assert.equal(copy.name,"Shared arrangement");
  assert.equal(copy.song.source,"Shared chord progression");
  assert.equal(copy.rootId,copy.uid);
  assert.equal(copy.parentId,undefined);
  assert.doesNotMatch(Buffer.from(original,"base64url").toString(),/private|camera|credential/i);
  roundTrip(makeProject(customTemplate(Array(128).fill("Cmaj7").join(" | "))));
});

test("Local generator preserves each supported accompaniment, mood and variation",()=>{
  for(const genre of genreNames)for(const mood of moodNames)for(let i=0;i<4;i++){
    const song=generateLocal({genre,mood,difficulty:i%2?"Easy":"Intermediate",duration:8},i);
    const copy=roundTrip(makeProject(song));
    assert.equal(copy.song.style,genre);
    assert.equal(copy.song.mood,mood);
    assert.deepEqual(copy.song.backing,song.backing);
    assert.equal(copy.song.source,song.source);
  }
  roundTrip(makeProject(generateLocal({duration:90,difficulty:"Intermediate",bpm:160})));
});

test("Malformed, overlong, noncanonical and unversioned inputs are rejected",()=>{
  const token=encodeArrangement(makeProject(templates[0]));
  const json=Buffer.from(token,"base64url").toString();
  for(const value of [null,undefined,0,{},[],true,"","-_","a","A".repeat(6145),token+"=",token+"\n",
    token.slice(0,-1),pack({v:2}),pack([1]),pack(null),Buffer.from([0xff,0xfe]).toString("base64url"),
    Buffer.from(json.replace('{"v":1','{"v":1,"v":1')).toString("base64url")]){
    assert.throws(()=>decodeArrangement(value),/invalid/);
  }
});

function rejectChanges(song,changes){
  const data=read(makeProject(song));
  for(const change of changes){
    const altered=structuredClone(data);
    change(altered);
    assert.throws(()=>decodeArrangement(pack(altered)),/invalid/,String(change));
  }
}

test("No arbitrary fields, unsupported settings or mismatched template identity",()=>{
  rejectChanges(templates[0],[
    d=>d.v=2,d=>delete d.guide,d=>d.name="Injected",d=>d.source="Forged",
    d=>d.id="constructor",d=>d.id="blue-hour",d=>d.version++,d=>d.chords="C F G",
    d=>d.beats[0][0]++,d=>d.mappingKey="C",d=>d.difficulty="Intermediate",
    d=>d.style="Unlisted",d=>d.timing="preview",d=>d.tone=["guitar"],
    d=>d.bpm=29,d=>d.bpm=241,d=>d.bpm=60.1,d=>d.bpm="90",
    d=>d.guide="silent",d=>d.theme="remote",d=>d.settings.tone="__proto__",
    d=>d.settings.rate=.9,d=>d.settings.rate="1",d=>d.settings.shift=13,
    d=>d.settings.octave=-2,d=>d.settings.simplify=1,d=>d.settings.optimize="true",
    d=>d.settings.token="private",d=>delete d.settings.shift,d=>d.settings=null,
    d=>Object.defineProperty(d,"__proto__",{value:{unsafe:true},enumerable:true})
  ]);
});

test("Custom chord text, hand maps, timing and generator parameters are bounded",()=>{
  rejectChanges(customTemplate("C F | G Am"),[
    d=>d.chords="<script>",d=>d.chords="C  F | G Am",d=>d.chords="C ".repeat(129),
    d=>d.mappingKey="B",d=>{d.settings.optimize=true;d.mappingKey="B";},
    d=>d.beats=[],d=>d.beats[0].pop(),d=>d.beats[0][0]=0,d=>d.beats[1][1]=33,
    d=>d.beats[0][0]="4",d=>d.style="Ambient",d=>d.mood="Dreamy",d=>d.timing="authored",
    d=>d.difficulty="Admin",d=>d.tone="constructor"
  ]);
  rejectChanges(generateLocal({genre:"Jazz"}),[
    d=>d.backing=null,d=>d.mood="Unknown",d=>d.style="__proto__",d=>d.backing.style="Pop",
    d=>d.backing.variation=1.5,d=>d.backing.variation=4,d=>d.backing.variation=-1,
    d=>d.backing.url="https://example.com",d=>d.timing="preview"
  ]);
  const p=makeProject(templates[0]);
  p.song.phrases[0][0]="Untrusted text";
  assert.throws(()=>encodeArrangement(p));
});
