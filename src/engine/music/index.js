// MIDI octave 4 starts at middle C. Keep letter spelling alongside the MIDI
// value so a scale in Gb contains Cb, and one in F# contains E#.
const letters = 'CDEFGAB';
const natural = [0, 2, 4, 5, 7, 9, 11];
const mod = (x, n) => ((x % n) + n) % n;

function integer(value, label, lo, hi) {
  if (!Number.isInteger(value) || value < lo || value > hi) {
    throw new RangeError(`${label} must be an integer from ${lo} to ${hi}`);
  }
  return value;
}

const midi = note => integer(note, 'MIDI note', 0, 127);

function spelling(value) {
  if (typeof value !== 'string') throw new TypeError('Expected a note or chord name');
  return value.trim().replaceAll('♭', 'b').replaceAll('♯', '#');
}

function pitch(name, octave) {
  integer(octave, 'Octave', -1, 9);
  if (!/^[A-Ga-g](?:#{1,2}|b{1,2})?$/.test(name)) {
    throw new SyntaxError(`Unknown pitch "${name}"`);
  }
  const letter = letters.indexOf(name[0].toUpperCase());
  const accidental = (name.length - 1) * (name[1] === 'b' ? -1 : 1);
  return { letter, value: 12 * (octave + 1) + natural[letter] + accidental };
}

function degrees(tonic, mode, octave) {
  const root = pitch(spelling(tonic), octave);
  // Natural minor begins on the sixth degree of the relative major.
  if (mode !== 'major' && mode !== 'minor') throw new RangeError('Mode must be major or minor');
  const start = mode === 'major' ? 0 : 5;
  const result = [];
  let note = root.value;
  for (let i = 0; i < 7; i++) {
    const letter = (root.letter + i) % 7;
    const offset = mod(note - natural[letter] + 6, 12) - 6;
    const name = letters[letter] + (offset < 0 ? 'b' : '#').repeat(Math.abs(offset));
    result.push({ name, note: midi(note) });
    const majorDegree = (start + i) % 7;
    note += majorDegree === 2 || majorDegree === 6 ? 1 : 2;
  }
  return result;
}

export function scale(tonic = 'C', mode = 'major', octave = 4) {
  return degrees(tonic, mode, octave).map(degree => degree.note);
}

export function diatonic(tonic = 'C', mode = 'major', octave = 4, sevenths = false) {
  if (typeof sevenths !== 'boolean') throw new TypeError('sevenths must be a boolean');
  const collection = degrees(tonic, mode, octave);
  return collection.map(({ name, note }, i) => {
    const notes = [note];
    // Stack alternate scale degrees, crossing the octave as needed.
    for (let j = i + 2; notes.length < (sevenths ? 4 : 3); j += 2) {
      notes.push(midi(collection[j % 7].note + 12 * Math.floor(j / 7)));
    }
    const minor = notes[1] - note === 3;
    const diminished = notes[2] - note === 6;
    let suffix = diminished ? 'dim' : minor ? 'm' : '';
    if (sevenths) {
      suffix = diminished ? 'm7b5' : minor ? 'm7' : notes[3] - note === 11 ? 'maj7' : '7';
    }
    return { symbol: name + suffix, notes };
  });
}

function intervals(quality) {
  switch (quality) {
    case '': case 'M': case 'maj': return [0, 4, 7];
    case 'm': case 'min': return [0, 3, 7];
    case 'dim': case '°': return [0, 3, 6];
    case 'aug': case '+': return [0, 4, 8];
    case 'sus2': return [0, 2, 7];
    case 'sus': case 'sus4': return [0, 5, 7];
    case '7': return [0, 4, 7, 10];
    case 'maj7': case 'M7': case 'Δ7': return [0, 4, 7, 11];
    case 'm7': case 'min7': return [0, 3, 7, 10];
    case 'dim7': case '°7': return [0, 3, 6, 9];
    case 'm7b5': case 'ø7': return [0, 3, 6, 10];
    case '7sus4': return [0, 5, 7, 10];
    case '7sus2': return [0, 2, 7, 10];
    default: throw new SyntaxError(`Unknown chord quality "${quality}"`);
  }
}

function invert(notes, index) {
  return notes.slice(index).concat(notes.slice(0, index).map(n => n + 12));
}

export function chord(symbol, octave = 4, inversion = 0) {
  const match = /^([A-Ga-g](?:#{1,2}|b{1,2})?)([^/]*)(?:\/(.+))?$/.exec(spelling(symbol));
  if (!match) throw new SyntaxError(`Invalid chord "${symbol}"`);
  const [, name, quality, bass] = match;
  const root = pitch(name, octave).value;
  const offsets = intervals(quality);
  integer(inversion, 'Inversion', 0, offsets.length - 1);
  if (bass) {
    if (inversion !== 0) throw new RangeError('Use a slash bass or a numeric inversion, not both');
    inversion = offsets.indexOf(mod(pitch(bass, octave).value - root, 12));
    if (inversion < 0) throw new RangeError(`Bass "${bass}" must be a chord tone`);
  }
  return invert(offsets, inversion).map(offset => midi(root + offset));
}

function checkNotes(notes) {
  if (!Array.isArray(notes)) throw new TypeError('Expected an array of MIDI notes');
  for (const n of notes) midi(n);
}

export function transpose(notes, semitones) {
  checkNotes(notes);
  integer(semitones, 'Transposition in semitones', -127, 127);
  return notes.map(n => midi(n + semitones));
}

// Compare ordered voices without crossing. For unequal chord sizes pair the
// outer voices first and distribute remaining pairs across the middle.
function motion(from, to) {
  const count = Math.max(from.length, to.length);
  let cost = 0;
  for (let i = 0; i < count; i++) {
    const position = i / Math.max(1, count - 1);
    const a = from[Math.round(position * (from.length - 1))];
    const b = to[Math.round(position * (to.length - 1))];
    cost += (b - a) ** 2;
  }
  return cost;
}

export function voiceLead(previous, notes, { fixedBass = false } = {}) {
  checkNotes(previous);
  checkNotes(notes);
  if (!previous.length || !notes.length) return [...notes];
  const from = [...previous].sort((a, b) => a - b);
  const target = [...notes].sort((a, b) => a - b);
  let best = target;
  let cost = motion(from, best);
  // Search all legal octaves, keeping the original voicing on a tie.
  for (let i = 0; i < (fixedBass ? 1 : target.length); i++) {
    const shape = invert(target, i);
    if (shape.some((note, j) => j && note <= shape[j - 1])) continue;
    const span = shape.at(-1) - shape[0];
    for (let low = shape[0] % 12; low + span <= 127; low += 12) {
      const candidate = shape.map(note => low + note - shape[0]);
      const score = motion(from, candidate);
      if (score < cost) {
        best = candidate;
        cost = score;
      }
    }
  }
  return best;
}

function duration(value) {
  if (!Number.isFinite(value) || value < 1 / 64 || value > 1e6) {
    throw new RangeError('Beats must be between 1/64 and 1000000');
  }
  return value;
}

export function parseProgression(text, {
  octave = 4, beats = 4, transpose: shift = 0, voiceLeading = true,
} = {}) {
  if (typeof text !== 'string') throw new TypeError('Expected progression text');
  const tokens = text.split(/[\s,|]+/).filter(Boolean);
  if (!tokens.length) throw new SyntaxError('Enter at least one chord');
  duration(beats);
  if (typeof voiceLeading !== 'boolean') throw new TypeError('voiceLeading must be a boolean');
  let previous = [];
  return tokens.map((token, index) => {
    try {
      const match = /^([^:]+)(?::(\d+(?:\.\d+)?|\.\d+))?$/.exec(token);
      if (!match) throw new SyntaxError('Expected chord or chord:beats');
      const [, symbol, length] = match;
      const raw = transpose(chord(symbol, octave), shift);
      const notes = voiceLeading ? voiceLead(previous, raw, { fixedBass: symbol.includes('/') }) : raw;
      previous = notes;
      return { symbol, notes, beats: length === undefined ? beats : duration(Number(length)) };
    } catch (error) {
      throw new SyntaxError(`Step ${index + 1} "${token}" — ${error.message}`, { cause: error });
    }
  });
}
