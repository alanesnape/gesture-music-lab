import test from "node:test";
import assert from "node:assert/strict";
import { templates } from "../assets/lab/catalog.js";
import { arrange, chordName, customTemplate } from "../assets/lab/arrange.js";
import { chordNotes, horns, readPose, TONE_PRESETS } from "../assets/music.js";

const [remember] = templates;

function close(a, b) {
  assert.ok(Math.abs(a - b) < 1e-8, `${a} is not close to ${b}`);
}

// Geometric input fixtures check the interface with the real legacy detector
// decoder, not MediaPipe's confidence or tracking on physical hands.
function landmarks(fingers, side, minor = false) {
  const hand = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  hand[0].x = minor ? 0.4 : 0.5;
  hand[4].x = 0.5 + (fingers.includes("thumb") ? 0.1 : -0.1) * (side === "Right" ? 1 : -1);
  for (const [digit, i] of [["index", 8], ["middle", 12], ["ring", 16], ["little", 20]]) {
    hand[i].y = fingers.includes(digit) ? 0.15 : 0.75;
  }
  return hand;
}

function noteClass(symbol) {
  const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[symbol[0]];
  return (natural + (/[♯#]/.test(symbol) ? 1 : /[♭b]/.test(symbol) ? -1 : 0) + 12) % 12;
}
const pc = frequency => (Math.round(69 + 12 * Math.log2(frequency / 440)) + 120) % 12;
function intervals(chord) {
  const suffix = chord.replace(/^[A-G][♭♯]?/, "");
  return { "": [0, 7, 12, 16], m: [0, 7, 12, 15], maj7: [0, 4, 7, 11],
    m7: [0, 3, 7, 10], "7": [0, 4, 7, 10], dim7: [0, 3, 6, 9] }[suffix];
}

test("Remember Me preserves all four supplied phrases, fixed right hand and preview-only pulse", () => {
  const score = arrange(remember);
  assert.equal(score.mappingKey, "F");
  assert.equal(score.timing, "preview");
  assert.deepEqual(score.phrases.map(row => row.map(s => s.chord)), [
    ["C", "Fm"], ["C", "B♭", "E"], ["Am", "B♭", "C"], ["F", "G", "C"],
  ]);
  assert.deepEqual(score.steps.map(s => s.degree), [5, 1, 5, 4, 7, 3, 4, 5, 1, 2, 5]);
  for (const s of score.steps) assert.deepEqual(s.rightFingers, ["index"]);
  assert.deepEqual(score.steps[4].leftFingers, ["thumb", "index", "little"]);
  assert.ok(score.steps[1].left.includes("wrist to the right"));
  assert.equal(score.steps[1].major, false);
  assert.equal(score.steps[5].major, false);
  assert.equal(arrange(remember, { optimize: true }).mappingKey, "F");
});

test("all published studies are distinct, versioned and playable in the original synth", () => {
  assert.ok(templates.length >= 9);
  assert.equal(new Set(templates.map(t => t.id)).size, templates.length);
  assert.equal(new Set(templates.map(t => JSON.stringify(t.phrases))).size, templates.length);
  assert.deepEqual(new Set(templates.map(t => t.tone)), new Set(Object.keys(TONE_PRESETS)));
  for (const template of templates) {
    assert.ok(template.source && template.title && template.version === 1);
    const score = arrange(template);
    assert.equal(score.steps.length, template.phrases.flat().length);
    for (const [i, step] of score.steps.entries()) {
      assert.equal(step.index, i);
      assert.equal(noteClass(step.chord), noteClass(template.phrases.flat()[i]));
      assert.equal(pc(step.notes[0]), noteClass(step.chord));
      assert.ok(step.durationMs >= 500, "authored step must leave time for stabilization");
      assert.equal(step.durationMs, template.beats.flat()[i] * 60000 / template.bpm);
    }
  }
});

test("every prescribed finger mask decodes to the intended pose without starting the auto progression", () => {
  const degrees = new Set();
  for (const t of [...templates, customTemplate("C D E F G A Bdim7")]) {
    for (const mode of [{}, { optimize: true }, { simplify: true }]) {
      const score = arrange(t, mode);
      for (const s of score.steps) {
        const left = landmarks(s.leftFingers, "Left", !s.major);
        const right = landmarks(s.rightFingers, "Right");
        assert.equal(horns(right), false);
        const decoded = readPose(left, right);
        assert.deepEqual(decoded, s.pose);
        assert.deepEqual(chordNotes(decoded, score.tonicHz), s.notes);
        assert.equal(chordName(decoded, score.mappingKey), s.chord);
        degrees.add(decoded.degree);
      }
    }
  }
  assert.equal(degrees.size, 7);
});

test("all semitone shifts preserve pose, harmony and exact frequency ratio across octave boundaries", () => {
  const keys = new Set();
  for (const t of [...templates, customTemplate("C Dm E7 Fmaj7 Gm7 Adim7 B")]) {
    const base = arrange(t);
    for (let shift = -12; shift <= 12; shift++) {
      for (const octave of [-1, 0, 1]) {
        const next = arrange(t, { shift, octave });
        keys.add(next.mappingKey);
        for (const [i, step] of next.steps.entries()) {
          const before = base.steps[i];
          assert.deepEqual(step.pose, before.pose);
          assert.equal(pc(step.notes[0]), (pc(before.notes[0]) + shift + 12) % 12);
          assert.equal(pc(step.notes[0]), noteClass(step.chord));
          for (const [j, hz] of step.notes.entries()) {
            close(hz, before.notes[j] * 2 ** (shift / 12 + octave));
            close(12 * Math.log2(hz / step.notes[0]), intervals(step.chord)[j]);
          }
        }
      }
    }
  }
  assert.equal(keys.size, 12);
  assert.ok(arrange(remember, { shift: 1 }).tonicHz > arrange(remember).tonicHz);
});

test("custom input accepts Unicode, enharmonic names and phrase delimiters", () => {
  const t = customTemplate("C, Fm | C B♭ E\nAm → A♯ → C\n F G C");
  assert.equal(t.timing, "preview");
  assert.equal(t.phrases.length, 4);
  assert.equal(arrange(t).mappingKey, "F");
  assert.deepEqual(arrange(t).steps.map(s => s.chord), arrange(remember).steps.map(s => s.chord));
  assert.deepEqual(arrange(customTemplate("Db C#")).steps.map(s => pc(s.notes[0])), [1, 1]);
});

test("mapping optimization lowers transition cost without changing roots or quality", () => {
  let improvements = 0;
  for (const t of templates) {
    const a = arrange(t), b = arrange(t, { optimize: true });
    assert.ok(b.movementCost <= a.movementCost);
    improvements += Number(b.movementCost < a.movementCost);
    assert.deepEqual(b.steps.map(s => [pc(s.notes[0]), s.major, s.voicing]),
      a.steps.map(s => [pc(s.notes[0]), s.major, s.voicing]));
  }
  assert.ok(improvements > 0);
});

test("optional simplification drops supported sevenths, preserves dim7 and leaves source untouched", () => {
  const t = customTemplate("Cmaj7 Dm7 G7 Bdim7 C");
  const before = JSON.stringify(t);
  const score = arrange(t, { simplify: true });
  assert.deepEqual(score.steps.map(s => s.chord), ["C", "Dm", "G", "Bdim7", "C"]);
  assert.equal(JSON.stringify(t), before);
  assert.equal(arrange(t).canSimplify, true);
  assert.equal(arrange(remember).canSimplify, false);
});

test("invalid or physically impossible inputs fail before audition", () => {
  for (const text of ["", " ", "| |", "H", "Csus4", "D/F#", "G5", "Am9", "C C# D", "C ".repeat(129), "<img>"]) {
    assert.throws(() => customTemplate(text));
  }
  for (const patch of [{ bpm: Infinity }, { bpm: -5 }, { beats: [[]] }, { phrases: [] },
    { tone: "__proto__" }, { mappingKey: "C" }, { timing: "guessed" },
    { beats: [[1, NaN], ...remember.beats.slice(1)] }]) {
    assert.throws(() => arrange({ ...remember, ...patch }));
  }
  for (const options of [{ shift: 0.5 }, { shift: 13 }, { octave: 2 }, { simplify: "no" }, { optimize: 1 }]) {
    assert.throws(() => arrange(remember, options));
  }
});
