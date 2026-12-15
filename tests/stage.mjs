import test from "node:test";
import assert from "node:assert/strict";
import { arrange, customTemplate } from "../assets/lab/arrange.js";
import { templates } from "../assets/lab/catalog.js";
import { matchesStep, practiceCursor } from "../assets/lab/stage.js";
import { TONE_PRESETS, chordNotes } from "../assets/music.js";

const arranged = arrange(templates.find(t => t.id === "remember-me"), {shift: 1});
function frame(step, transpose = 1) {
  return { ...step.pose, rightIndexUp: true, transpose, frequencies: step.notes.map(n => Math.fround(n * transpose)) };
}

test("each tone matches the arrangement at oscillator precision, including cross-octave shifts", () => {
  for (const template of templates) for (const shift of [-12, -1, 0, 1, 12]) {
    const { steps, tonicHz } = arrange(template, {shift});
    for (const step of steps) for (const {transpose} of Object.values(TONE_PRESETS)) {
      const actual = frame(step, transpose);
      actual.frequencies = chordNotes(step, tonicHz).map(n => Math.fround(n * transpose));
      assert.ok(matchesStep(step, actual));
    }
  }
});
test("a silent frame, different gesture, wrong pitch, dropped oscillator or non-index finger cannot advance", () => {
  const step = arranged.steps[0], played = frame(step);
  for (const wrong of [null, {...played, major:false}, {...played, rightIndexUp:false},
    {...played, lowOctave:true}, {...played, frequencies:played.frequencies.map(hz => hz * 2)},
    {...played, frequencies:played.frequencies.slice(1)}]) assert.equal(matchesStep(step, wrong), false);
});
test("self-paced cursor rejects stale frames and requires release on repeated chords", () => {
  const steps = arrange(customTemplate("C C G")).steps;
  const seen = [];
  const {observe, reset} = practiceCursor(steps, n => seen.push(n));
  const c = frame(steps[0]), g = frame(steps[2]);
  observe(c, 100); observe(c, 100); observe(c, 850); observe(c, 940);
  assert.deepEqual(seen, []);
  observe(c, 975); observe(c, 1120); observe(c, 1300);
  assert.deepEqual(seen, [1]);
  observe(null, 1320); observe(c, 1340); observe(c, 1470);
  observe(g, 1650); observe(g, 1780); observe(g, 1990);
  assert.deepEqual(seen, [1, 2, 3]);
  reset(); assert.equal(seen.at(-1), 0);
});
