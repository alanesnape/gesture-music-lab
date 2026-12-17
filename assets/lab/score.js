// The studio persists short sound IDs and flat key names, never engine presets,
// gesture observations or synthesized pitches.
import { diatonic } from "../../src/engine/music/index.js";
import { slotCenter } from "./cues.js";

export const KEYS = Object.freeze(["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]);
export const soundNames = Object.freeze({
  guitar: "Nylon Guitar",
  cello: "Deep Cello",
  warmSynth: "Warm Synth",
  brightSynth: "Bright Synth",
  retroSynth: "Retro Synth",
  softPiano: "Soft Piano",
  dreamPad: "Dream Pad",
  electricPiano: "Electric Piano",
  ambientBells: "Ambient Bells",
  pluckedStrings: "Plucked Strings",
});
export const toneIds = Object.freeze(Object.keys(soundNames));

export function presetFor(tone) {
  if (!toneIds.includes(tone)) throw new RangeError("Choose an available sound.");
  return soundNames[tone];
}

export function displayChord(symbol) {
  return symbol.replace("b", "♭").replace("#", "♯");
}

// Charge each transition the center-to-center distance in thousandths of a
// normalized camera frame. Repeated transitions contribute their full weight.
function layout(path, count, optimize) {
  const positions = Array.from({length: count}, (_, i) => i);
  const centers = positions.map(i => slotCenter(i, count));
  const distance = centers.map(a => centers.map(b => Math.round(1000 * Math.hypot(a.x - b.x, a.y - b.y))));
  function cost() {
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      total += distance[positions[path[i-1]]][positions[path[i]]];
    }
    return total;
  }

  // Start in order of first appearance. Bound the search even for long custom
  // tracks and only keep exchanges that actually shorten the player's path.
  let movementCost = cost();
  if (optimize) {
    for (let pass = 0; pass < 3; pass++) {
      const previous = movementCost;
      for (let a = 0; a < count; a++) {
        for (let b = a + 1; b < count; b++) {
          [positions[a], positions[b]] = [positions[b], positions[a]];
          const candidate = cost();
          if (candidate < movementCost) movementCost = candidate;
          else [positions[a], positions[b]] = [positions[b], positions[a]];
        }
      }
      if (previous === movementCost) break;
    }
  }
  return {positions, movementCost};
}

export function placeTargets(steps, optimize = false) {
  const byNotes = new Map();
  const path = steps.map(step => {
    const id = step.notes.join(",");
    if (!byNotes.has(id)) byNotes.set(id, byNotes.size);
    return byNotes.get(id);
  });
  const {positions, movementCost} = layout(path, byNotes.size, optimize);
  return {
    movementCost,
    steps: steps.map((step, index) => ({...step, index, slot: positions[path[index]], slots: byNotes.size})),
  };
}

export function freeScore(mappingKey = "C") {
  if (!KEYS.includes(mappingKey)) throw new RangeError("Choose an available key.");
  const chords = diatonic(mappingKey, "major", 3);
  const {steps} = placeTargets(chords.map(({symbol, notes}) => ({
    chord: displayChord(symbol), notes, phrase: 0, beats: 2, durationMs: 1200,
  })));
  return {mappingKey, steps};
}
