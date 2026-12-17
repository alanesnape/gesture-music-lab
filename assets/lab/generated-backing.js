import { scale } from "../../src/engine/music/index.js";
import { pitchName } from "./harmony.js";

// These are the ensemble's existing rhythm voices. Pitches come exclusively
// from the current gesture, including any transposition or simplified voicing.
const rhythms = {
  Acoustic:"sunroom", Cinematic:"after-rain", Jazz:"sunday-coffee",
  Ambient:"blue-hour", Pop:"electric-bloom", Electronic:"night-drive"
};
const phrases = [
  [2,1,0,1], [1,2,3,2], [3,2,1,2], [2,0,1,0]
];
const fold = (note, low) => low + ((note - low) % 12 + 12) % 12;

export function generatedColour(backing, step, simplify, key, register, shift) {
  if (!Object.hasOwn(rhythms,backing.style) || !Number.isInteger(backing.variation) ||
      backing.variation < 0 || backing.variation > 3) throw Error("Unknown accompaniment.");
  const id = rhythms[backing.style], rootMidi = step.notes[0];
  const octave = Math.max(-1, Math.min(1, register + Math.round(shift / 12)));
  const bass = fold(rootMidi,35 + 6 * octave);
  const notes = [...step.notes];
  // Add a ninth to plain triads, except where the selected root is the
  // third or seventh scale degree and its ninth would leave the key.
  const extend = !simplify && notes.length === 3 &&
    scale(key).some(n => n % 12 === (rootMidi + 14) % 12);
  if (extend) notes.push(rootMidi + 14);
  const mid = [...new Set(notes.map(n => fold(n,50 + 9 * octave)))].sort((a,b) => a-b);
  mid.push(mid[0]+12);
  const high = mid.map(n => n + 12);
  const answer = step.index % 4 === 3;
  const motif = phrases[(backing.variation + step.index % 4) % phrases.length];
  const positions = backing.style === "Jazz" ? [0,2/3,1+2/3,2+2/3] :
    backing.style === "Cinematic" ? [0,1.5,3] : [0,1,1.5,2.5];
  const melody = [];
  for (let i=0; i<positions.length && positions[i]<step.beats; i++) {
    if (answer && i>1) break;
    const pitch = answer && i===1 ? fold(rootMidi,67 + 9*octave) : high[motif[i]];
    melody.push(positions[i],pitch);
  }
  const flats = step.chord.includes("♭");
  return { id, rootMidi, bass, mid, melody, flats,
    label:step.chord+(extend ? "add9" : ""),
    tones:[...new Set(mid.map(n=>pitchName(n,{flats})))] };
}
