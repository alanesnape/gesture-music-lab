import { generatedColour } from "./generated-backing.js";
// Compile templates to the same poses and frequencies as the live instrument.
// See ../music.js (Gesture Synth, Eric Wei) for the authoritative voicings.
import { colour } from "./harmony.js";
import { MAJOR_SCALE, TONE_PRESETS, chordNotes } from "../music.js";

const KEYS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const NATURAL = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const mod12 = n => (n % 12 + 12) % 12;
const pitchClass = root => mod12(NATURAL[root[0]] + (root[1] === "#" ? 1 : root[1] === "b" ? -1 : 0));
const scales = KEYS.map(key => MAJOR_SCALE[key].map(pitchClass));

// Bit 0 through 4 = thumb, index, middle, ring, little finger.
// The left index + little finger override the ordinary finger count.
// Do not use that combination on the right: it starts the automatic sequence.
const LEFT = [0, 2, 6, 14, 30, 31, 18, 19];
const RIGHT = [0, 2, 6, 14, 30];
const FINGERS = ["thumb", "index", "middle", "ring", "little"];
const fingers = mask => FINGERS.filter((_, i) => mask & (1 << i));
const directions = [
  "", "Index", "Index + middle", "Index + middle + ring",
  "Four fingers, thumb in", "All five fingers", "Index + little", "Thumb + index + little",
];

function parseChord(input) {
  const match = typeof input === "string" &&
    /^([A-Ga-g])([#b♯♭]?)(maj7|m7|dim7|7|m)?$/.exec(input.trim());
  if (!match) {
    throw new Error("Use A to G with an optional ♭ or ♯ and m, maj7, m7, 7 or dim7. Try C Am F G7.");
  }
  const root = match[1].toUpperCase() + match[2].replace("♭", "b").replace("♯", "#");
  const suffix = match[3] || "";
  return {
    symbol: root + suffix,
    pc: pitchClass(root),
    major: !["m", "m7", "dim7"].includes(suffix),
    voicing: suffix === "7" || suffix === "dim7" ? 4 : suffix.endsWith("7") ? 3 : 1,
    canSimplify: ["7", "maj7", "m7"].includes(suffix),
  };
}

export function chordName(pose, mappingKey) {
  const root = MAJOR_SCALE[mappingKey]?.[pose.degree - 1];
  if (!root || !RIGHT[pose.voicing]) throw new Error("This hand position cannot sound a chord.");
  const suffix = pose.voicing === 4 ? (pose.major ? "7" : "dim7")
    : pose.voicing === 3 ? (pose.major ? "maj7" : "m7") : pose.major ? "" : "m";
  return root.replace("b", "♭").replace("#", "♯") + suffix;
}

// Compare one global mapping per candidate so players never need a mid-song
// key change. Count finger transitions, penalize horns and stretched poses.
// A constant right-hand shape always wins ties against a more complex one.
function scoreMapping(chords, scale) {
  let lastLeft = 0;
  let lastRight = 0;
  let lastMajor = true;
  let cost = 0;
  for (const chord of chords) {
    const degree = scale.indexOf(chord.pc) + 1;
    if (!degree) return Infinity;
    const left = LEFT[degree], right = RIGHT[chord.voicing];
    cost += fingers(left ^ lastLeft).length + 2 * fingers(right ^ lastRight).length;
    cost += (lastMajor !== chord.major ? 1 : 0) + (degree >= 6 ? 2 : degree === 5 ? 1 : 0);
    lastLeft = left;
    lastRight = right;
    lastMajor = chord.major;
  }
  return cost;
}

function bestMapping(chords, preferredKey) {
  const costs = scales.map(scale => scoreMapping(chords, scale));
  const best = Math.min(...costs);
  if (!Number.isFinite(best)) {
    throw new Error("These chords need more than one hand map. Try a shorter section or change a chord.");
  }
  return costs[KEYS.indexOf(preferredKey)] === best ? preferredKey : KEYS[costs.indexOf(best)];
}

function validate(template) {
  if (!template || !KEYS.includes(template.mappingKey) ||
      !Object.hasOwn(TONE_PRESETS, template.tone) ||
      !Number.isFinite(template.bpm) || template.bpm < 30 || template.bpm > 240 ||
      !["preview", "authored"].includes(template.timing) ||
      !Array.isArray(template.phrases) || !template.phrases.length ||
      !Array.isArray(template.beats) || template.beats.length !== template.phrases.length ||
      template.phrases.length > 128 || template.phrases.flat().length > 128) {
    throw new Error("Check the hand map, sound, tempo and chord sequence.");
  }
  return template.phrases.map((phrase, i) => {
    const beats = template.beats[i];
    if (!Array.isArray(phrase) || !phrase.length || !Array.isArray(beats) ||
        beats.length !== phrase.length || beats.some(n => !Number.isFinite(n) || n < 0.5 || n > 32)) {
      throw new Error("Give each chord in the phrase a valid length.");
    }
    return phrase.map(parseChord);
  });
}

export function customTemplate(text) {
  if (typeof text !== "string" || !text.trim()) throw new Error("Enter a few chords, such as C Am F G.");
  if (text.length > 4096) throw new Error("Try a shorter section of up to 128 chords.");
  const rows = text.split(/[|\n\r]+/).map(row => row.trim()).filter(Boolean);
  const parsed = rows.map(row => row.split(/[\s,，→]+/).filter(Boolean).map(parseChord));
  const all = parsed.flat();
  if (!all.length || all.length > 128 || parsed.some(row => !row.length)) {
    throw new Error("Enter between 1 and 128 chords.");
  }
  const phrases = parsed.map(row => row.map(chord => chord.symbol));
  return {
    id: "custom", title: "My chords", version: 1,
    style: "Custom", tone: "warmSynth", source: "Your chord progression",
    description: "Your chords, ready to play at your own pace.",
    difficulty: all.some(chord => chord.voicing > 1) ? "Intermediate" : "Easy",
    mappingKey: bestMapping(all), timing: "preview", bpm: 88, phrases,
    beats: phrases.map(row => row.map(() => 2)),
  };
}

export function arrange(template, { shift = 0, octave = 0, simplify = false, optimize = false } = {}) {
  const parsed = validate(template);
  if (!Number.isInteger(shift) || Math.abs(shift) > 12 ||
      !Number.isInteger(octave) || Math.abs(octave) > 1 ||
      typeof simplify !== "boolean" || typeof optimize !== "boolean") {
    throw new Error("Choose a whole number of semitones (−12 to +12) and an octave (−1, 0 or +1).");
  }
  const chords = parsed.flat();
  if (simplify) for (const chord of chords) {
    // dim7 -> minor would replace the diminished fifth. Never silently do so.
    if (chord.canSimplify) chord.voicing = 1;
  }
  const baseKey = optimize ? bestMapping(chords, template.mappingKey) : template.mappingKey;
  const base = KEYS.indexOf(baseKey);
  const mappingKey = KEYS[mod12(base + shift)];
  // Match the original F♯3..F4 home range, then transpose continuously.
  // Looking up the shifted key in the legacy selector would drop an octave
  // on F -> G♭. Use exact Hz so the legacy rounded-Hz special case is bypassed.
  const midi = 60 + (base >= 6 ? base - 12 : base) + shift + 12 * octave;
  const tonicHz = 440 * 2 ** ((midi - 69) / 12);
  let index = 0;
  const phrases = parsed.map((phrase, i) => phrase.map((symbol, j) => {
    const degree = scales[base].indexOf(symbol.pc) + 1;
    if (!degree) throw new Error("A chord in this section is outside the selected hand map.");
    const pose = { degree, major: symbol.major, voicing: symbol.voicing, lowOctave: false };
    const notes = chordNotes(pose, tonicHz);
    const chord = chordName(pose, mappingKey);
    const beats = template.beats[i][j];
    return {
      index: index++, phrase: i, chord, pose, ...pose, notes,
      left: directions[degree] + (pose.major ? " · wrist centered" : " · wrist to the right"),
      right: directions[pose.voicing] + (pose.voicing === 4 ? "" : " · thumb in"),
      leftFingers: fingers(LEFT[degree]), rightFingers: fingers(RIGHT[pose.voicing]),
      beats, durationMs: 60000 * beats / template.bpm,
    };
  }));
  for (const step of phrases.flat()) step.colour=template.backing ? generatedColour(template.backing,step,simplify) : colour(template.id,step,shift,octave,simplify);
  return {
    mappingKey, tonicHz, shift, octave, phrases, steps: phrases.flat(), bpm: template.bpm,
    timing: template.timing, canSimplify: chords.some(chord => chord.canSimplify),
    movementCost: scoreMapping(chords, scales[base]),
  };
}
