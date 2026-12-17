// The original studio adapter targeted Gesture Synth by Eric Wei.
// Version 1 studio documents keep their spelling and phrase boundaries.
// Pitch construction and transposition belong to the independent music engine.
import { chord, scale, transpose } from "../../src/engine/music/index.js";
import { KEYS, displayChord, placeTargets, toneIds } from "./score.js";

import { colour } from "./harmony.js";
import { generatedColour } from "./generated-backing.js";

// Preserve V2's diatonic key metadata when possible. An unrestricted chromatic
// progression still fits the tile input, using the first root as a reference.
const majorKeys = KEYS.map(key => new Set(scale(key).map(n => n % 12)));
function compatibleKeys(roots) {
  return KEYS.filter((_, i) => roots.every(root => majorKeys[i].has(root)));
}

const maxChords = 128;
const countError = "Enter between 1 and 128 chords.";

function readSymbol(value, phrase, position) {
  const text = typeof value === "string" ? value.trim() : "";
  const parts = /^([A-Ga-g])([♭♯b#]?)(m|7|m7|maj7|dim7)?$/.exec(text);
  if (!parts) {
    throw new SyntaxError(`Phrase ${phrase + 1}, chord ${position + 1} “${text.slice(0, 24)}” is invalid. Try C, Am, F♯7, B♭maj7, Dm7 or Gdim7.`);
  }
  const root = parts[1].toUpperCase() + parts[2].replace("♭", "b").replace("♯", "#");
  const suffix = parts[3] || "";
  return {root, suffix, symbol: root + suffix};
}

export function customTemplate(text) {
  if (typeof text !== "string" || !text.trim()) throw new Error("Enter a few chords, such as C Am F G.");
  if (text.length > 4096) throw new RangeError(countError);
  const rows = text.split(/[|\r\n]+/).map(row => row.trim()).filter(Boolean);
  let count = 0;
  let hasSeventh = false;
  const phrases = rows.map((row, i) => {
    const symbols = row.split(/[\s,，→]+/).filter(Boolean);
    count += symbols.length;
    if (!symbols.length || count > maxChords) throw new RangeError(countError);
    return symbols.map((token, j) => {
      const {symbol, suffix} = readSymbol(token, i, j);
      if (suffix.endsWith("7")) hasSeventh = true;
      return symbol;
    });
  });
  if (!count) throw new RangeError(countError);
  const roots = phrases.flat().map(name => chord(name)[0] % 12);
  const preferred = KEYS[roots[0]];
  const compatible = compatibleKeys(roots);
  return {
    id: "custom", title: "My chords", version: 1,
    style: "Custom", tone: "warmSynth", source: "Your chord progression",
    description: "Your chords, ready to play at your own pace.",
    difficulty: hasSeventh ? "Intermediate" : "Easy",
    mappingKey: compatible.includes(preferred) ? preferred : compatible[0] ?? preferred,
    timing: "preview", bpm: 88, phrases, beats: phrases.map(row => row.map(() => 2)),
  };
}

function checkTemplate(t) {
  if (!KEYS.includes(t?.mappingKey) || !toneIds.includes(t.tone) ||
      !Number.isFinite(t.bpm) || t.bpm < 30 || t.bpm > 240 ||
      !["preview", "authored"].includes(t.timing) ||
      !Array.isArray(t.phrases) || !Array.isArray(t.beats) ||
      t.phrases.length !== t.beats.length || !t.phrases.length || t.phrases.length > maxChords) {
    throw new Error("Check the key, sound, tempo and chord sequence.");
  }
}

export function arrange(template, {shift = 0, octave = 0, simplify = false, optimize = false} = {}) {
  checkTemplate(template);
  if (!Number.isInteger(shift) || Math.abs(shift) > 12 ||
      !Number.isInteger(octave) || Math.abs(octave) > 1 ||
      typeof simplify !== "boolean" || typeof optimize !== "boolean") {
    throw new RangeError("Choose a whole number of semitones (−12 to +12) and an octave (−1, 0 or +1).");
  }

  const targets = [];
  let canSimplify = false;
  for (const [phrase, row] of template.phrases.entries()) {
    const lengths = template.beats[phrase];
    if (!Array.isArray(row) || !row.length || !Array.isArray(lengths) || row.length !== lengths.length) {
      throw new Error("Give each chord in the phrase a valid length.");
    }
    if (targets.length + row.length > maxChords) throw new RangeError(countError);
    for (const [j, value] of row.entries()) {
      const beats = lengths[j];
      if (!Number.isFinite(beats) || beats < .5 || beats > 32) {
        throw new RangeError(`Check the length of phrase ${phrase + 1}, chord ${j + 1}.`);
      }
      const {root, suffix} = readSymbol(value, phrase, j);
      const removable = ["7", "m7", "maj7"].includes(suffix);
      if (removable) canSimplify = true;
      const quality = simplify && removable ? (suffix === "m7" ? "m" : "") : suffix;
      const raw = chord(root + quality, 3);
      // Bring enharmonics such as Cb and B into the same source octave once.
      // Then apply the full signed interval even when crossing a key boundary.
      const home = 48 + raw[0] % 12;
      const notes = transpose(raw, home - raw[0] + shift + 12 * octave);
      const name = shift % 12 === 0 ? root : KEYS[notes[0] % 12];
      targets.push({
        chord: displayChord(name + quality), notes, phrase, beats,
        durationMs: 60000 * beats / template.bpm,
      });
    }
  }
  const mappingKey = KEYS[(KEYS.indexOf(template.mappingKey) + shift + 12) % 12];
  const roots = targets.map(step => step.notes[0] % 12);
  const compatible = compatibleKeys(roots);
  if (compatible.length && !compatible.includes(mappingKey)) {
    throw new Error("Choose a key that contains the chord roots.");
  }
  const {steps, movementCost} = placeTargets(targets, optimize);
  const phrases = template.phrases.map(() => []);
  for (const step of steps) {
    step.colour = template.backing
      ? generatedColour(template.backing, step, simplify, mappingKey, octave, shift)
      : colour(template.id, step, shift, octave, simplify);
    phrases[step.phrase].push(step);
  }
  return {
    mappingKey,
    shift, octave, phrases, steps, bpm: template.bpm, timing: template.timing,
    canSimplify, movementCost,
  };
}
