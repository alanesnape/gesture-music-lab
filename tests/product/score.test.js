import test from "node:test";
import assert from "node:assert/strict";
import {PRESETS} from "../../src/engine/audio/index.js";
import {arrange, customTemplate} from "../../assets/lab/arrange.js";
import {templates} from "../../assets/lab/catalog.js";
import {KEYS, freeScore, presetFor} from "../../assets/lab/score.js";
import {slotAt, slotCenter} from "../../assets/lab/cues.js";
import {applyIntent, validateRequest, verifyProposal} from "../../assets/lab/intent.js";
import {chordText, initial, tones} from "../../assets/lab/library.js";
import {createPreview} from "../../assets/lab/preview.js";

test("every catalog phrase keeps its spelling, timing and musical identity on the grid", () => {
  assert.equal(templates.length, 8);
  assert.equal(templates.reduce((sum, song) => sum + arrange(song).steps.length, 0), 60);
  for (const song of templates) {
    const score = arrange(song);
    const easy = arrange(song, {optimize:true});
    assert.equal(score.timing, "authored");
    assert.equal(score.mappingKey, song.mappingKey);
    assert.deepEqual(score.steps, score.phrases.flat());
    assert.deepEqual(score.phrases.map(row => row.map(s => s.chord.replace("♭","b").replace("♯","#"))), song.phrases);
    assert.deepEqual(score.phrases.map(row => row.map(s => s.beats)), song.beats);
    assert.ok(easy.movementCost <= score.movementCost);
    for (const [i, s] of score.steps.entries()) {
      assert.equal(s.index, i);
      assert.ok(score.phrases[s.phrase].includes(s));
      assert.equal(s.durationMs, 60000 * s.beats / song.bpm);
      assert.deepEqual(easy.steps[i].notes, s.notes);
      assert.equal(easy.steps[i].chord, s.chord);
      assert.ok(s.notes.every(n => Number.isInteger(n) && n >= 0 && n < 128));
      assert.ok(!("pose" in s));
    }
  }
});

test("studio sound IDs resolve to real presets and Free Play supplies seven diatonic tiles", () => {
  for (const [id, name] of Object.entries(tones)) {
    assert.equal(presetFor(id), name);
    assert.ok(Object.hasOwn(PRESETS, name));
  }
  assert.throws(() => presetFor("toString"));
  for (const key of KEYS) {
    const score = freeScore(key);
    assert.equal(score.mappingKey, key);
    assert.deepEqual(score.steps.map(s => s.slot), [0,1,2,3,4,5,6]);
    assert.ok(score.steps.every(s => s.slots === 7 && s.notes.length === 3));
  }
  assert.deepEqual(freeScore("C").steps.map(s => s.chord), ["C","Dm","Em","F","G","Am","Bdim"]);
  assert.deepEqual(freeScore("C").steps.at(-1).notes, [59,62,65]);
});

test("version 1 chord documents normalize punctuation, preserve spelling and locate invalid tokens", () => {
  const song = customTemplate("c♯m7, D♭m7 → Fmaj7 | A，c\r\nB7 B♭dim7");
  assert.equal(song.version, 1);
  assert.equal(chordText(song), "C#m7 Dbm7 Fmaj7 | A C | B7 Bbdim7");
  assert.deepEqual(customTemplate(chordText(song)), song);
  const score = arrange(song);
  assert.equal(score.timing, "preview");
  assert.deepEqual(score.steps.slice(0,2).map(s => s.chord), ["C♯m7","D♭m7"]);
  assert.equal(score.steps[0].slot, score.steps[1].slot);
  assert.deepEqual(score.steps[0].notes, [49,52,56,59]);
  assert.deepEqual(score.steps.at(-1).notes, [58,61,64,67]);
  assert.throws(() => customTemplate("G B | F Hm"), /Phrase 2, chord 2 .*Hm/);
  for (const text of ["", "||", "Abc", "C ".repeat(129), " ".repeat(4097)+"G"]) {
    assert.throws(() => customTemplate(text));
  }
});

test("all 128 steps and chromatic harmonies remain addressable with and without optimization", () => {
  const symbols = KEYS.flatMap(root => ["","m","maj7","m7","7","dim7"].map(s => root+s));
  const text = symbols.concat(symbols.slice(0,56)).join(" ");
  for (const optimize of [false,true]) {
    const {steps} = arrange(customTemplate(text), {optimize});
    assert.equal(steps.length, 128);
    assert.equal(new Set(steps.map(s => s.slot)).size, symbols.length);
    for (const [i, step] of steps.entries()) {
      const {x,y} = slotCenter(step.slot, step.slots);
      assert.equal(step.slots, symbols.length);
      assert.equal(slotAt(step, x, y), step.slot);
      assert.equal(step.slot, steps[i % symbols.length].slot);
    }
  }
});

test("semitone shifts stay continuous across B/C, octave controls and enharmonic boundaries", () => {
  const song = customTemplate("Cb B B# C G7 F#m7");
  const original = arrange(song);
  assert.deepEqual(original.steps.map(s => s.notes[0]), [59,59,48,48,55,54]);
  for (let shift = -12; shift <= 12; shift++) {
    for (const octave of [-1,0,1]) {
      const next = arrange(song, {shift,octave});
      for (const [i, s] of next.steps.entries()) {
        assert.deepEqual(s.notes, original.steps[i].notes.map(n => n + shift + 12*octave));
        assert.equal(s.slot, original.steps[i].slot);
      }
    }
  }
  for (const settings of [{shift:13},{octave:-2},{octave:.4},{simplify:1},{optimize:"yes"}]) {
    assert.throws(() => arrange(song, settings));
  }
  for (const beats of [[[1]], [[1,1,1,1,1,0]], [[1,1,1,1,1,Infinity]], [Array(6)]]) {
    assert.throws(() => arrange({...song,beats}));
  }
});

test("explicit simplification preserves minor and diminished quality, layout changes only shorten travel", () => {
  const song = customTemplate("Fmaj7 F G7 Am7 Bdim7");
  const next = arrange(song, {simplify:true});
  assert.deepEqual(next.steps.map(s => s.chord), ["F","F","G","Am","Bdim7"]);
  assert.equal(next.steps[0].slot, next.steps[1].slot);
  assert.deepEqual(song.phrases, [["Fmaj7","F","G7","Am7","Bdim7"]]);
  const loop = customTemplate("D G D A D A D G D");
  assert.ok(arrange(loop, {optimize:true}).movementCost < arrange(loop).movementCost);
});

test("the gateway replays edits and a fixed pinch never silently removes sevenths", () => {
  const song = customTemplate("G7 Cmaj7 Bdim7");
  const settings = initial(song);
  const request = {prompt:"Lower", songId:"custom", chords:chordText(song), settings};
  const {song: accepted} = validateRequest(request);
  assert.deepEqual(accepted, song);
  const intent = {result:"edit",semitones:-1,tone:"keep",register:"keep",pace:"keep",harmony:"original",hands:"fixed-right"};
  const next = applyIntent(song, settings, intent);
  assert.deepEqual(next, {...settings,shift:-1});
  assert.deepEqual(verifyProposal(song,settings,{intent,settings:next}), next);
  assert.throws(() => verifyProposal(song,settings,{intent,settings}), {code:"invalid_response"});
  assert.throws(() => applyIntent(song,settings,{...intent,semitones:0}), {code:"unchanged"});
  assert.throws(() => applyIntent(song,settings,{...intent,notes:[60]}), {code:"invalid_intent"});
  assert.throws(() => validateRequest({...request,settings:{...settings,tone:"constructor"}}), {code:"invalid_settings"});
});

function audition(start = async () => {}) {
  const events = [], cursor = [], errors = [];
  const page = new EventTarget();
  const audio = {
    start, context:{state:"running"}, currentTime:10,
    setPreset(name) { this.preset = name; return true; },
    dispatch(event) { events.push(event); },
    releaseSource(source) { this.released = source; },
    async dispose() { this.closed = true; },
  };
  let timer;
  const player = createPreview((key, step) => cursor.push([key,step?.index]), message => errors.push(message), {
    makeAudio: () => audio, page,
    schedule(fn) { timer = fn; return 1; }, clear() { timer = null; },
  });
  return {audio, page, events, cursor, errors, player, tick(time){ audio.currentTime = time; timer?.(); }};
}

test("preview schedules repeated attacks and follows the audio clock, including shortened auditions", async () => {
  const {player,events,cursor,errors,audio,tick} = audition();
  const steps = arrange(customTemplate("C C")).steps.map(s => ({...s,durationMs:250}));
  await player.play("example", steps, "guitar", .5);
  assert.equal(audio.preset,"Nylon Guitar");
  assert.equal(player.active,"example");
  tick(10.42);
  const attacks = events.filter(e => e.type === "noteOn");
  assert.deepEqual(attacks.map(e => e.at), [10,10,10,10.5,10.5,10.5]);
  assert.equal(new Set(attacks.map(e => e.id)).size,6);
  assert.deepEqual(cursor,[["example",0]]);
  tick(10.5);
  assert.deepEqual(cursor.at(-1),["example",1]);
  tick(11);
  assert.equal(player.active,null);
  assert.ok(audio.closed);
  assert.deepEqual(errors,[]);
});

test("leaving during audio startup cancels stale preview work and hiding cancels queued notes", async () => {
  let resume;
  const first = audition(() => new Promise(resolve => { resume = resolve; }));
  const steps = arrange(customTemplate("G C")).steps;
  const ready = first.player.play("test", steps, "cello");
  first.player.stop();
  resume();
  await ready;
  assert.deepEqual(first.events, []);
  assert.deepEqual(first.errors, []);
  assert.ok(first.audio.closed);
  const second = audition();
  await second.player.play("test", steps, "cello");
  second.page.hidden = true;
  second.page.dispatchEvent(new Event("visibilitychange"));
  assert.equal(second.audio.released,"sequence");
  assert.ok(second.audio.closed);
  assert.equal(second.player.active,null);
});
