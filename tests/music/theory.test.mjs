import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scale, diatonic, chord, transpose, voiceLead, parseProgression } from '../../src/engine/music/index.js';

test('major and natural minor have seven degrees, correctly placed at octave boundaries', () => {
  assert.deepEqual(scale(), [60, 62, 64, 65, 67, 69, 71]);
  assert.deepEqual(scale('A', 'minor', 3), [57, 59, 60, 62, 64, 65, 67]);
  assert.deepEqual(scale('C', 'minor'), [60, 62, 63, 65, 67, 68, 70]);
  assert.deepEqual(scale('G♭'), scale('F#'));
  assert.equal(scale('Cb')[0], 59);
  assert.equal(scale('B#')[0], 72);
  assert.equal(scale('C', 'major', -1)[0], 0);
});

test('stacked thirds produce readable key-specific triads and sevenths', () => {
  const symbols = chords => chords.map(chord => chord.symbol);
  assert.deepEqual(symbols(diatonic()), ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim']);
  assert.deepEqual(symbols(diatonic('Gb', 'major')), ['Gb', 'Abm', 'Bbm', 'Cb', 'Db', 'Ebm', 'Fdim']);
  assert.deepEqual(symbols(diatonic('A', 'minor', 3, true)),
    ['Am7', 'Bm7b5', 'Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7']);
  assert.deepEqual(diatonic('C', 'major', 4, true)[6], { symbol: 'Bm7b5', notes: [71, 74, 77, 81] });
  assert.equal(diatonic('F#', 'major')[6].symbol, 'E#dim');
});

test('every generated chord can be reconstructed from the symbol in the corresponding register', () => {
  for (const tonic of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B', 'C#', 'Gb']) {
    for (const mode of ['major', 'minor']) {
      for (const seventh of [false, true]) {
        const harmonies = diatonic(tonic, mode, 3, seventh);
        for (const { symbol, notes } of harmonies) {
          const raw = chord(symbol, 3);
          const shift = notes[0] - raw[0];
          assert.ok(shift === 0 || shift === 12, symbol);
          assert.deepEqual(transpose(raw, shift), notes, symbol);
        }
      }
    }
  }
});

test('quality, slash bass, numeric inversion, octave and transposition preserve MIDI pitches', () => {
  assert.deepEqual(chord('Cmaj7', 4, 3), [71, 72, 76, 79]);
  assert.deepEqual(chord('C/E'), [64, 67, 72]);
  assert.deepEqual(chord('C/G'), chord('C', 4, 2));
  assert.deepEqual(chord('F♯m7/A', 3), [57, 61, 64, 66]);
  assert.deepEqual(chord('Dm7b5'), [62, 65, 68, 72]);
  assert.deepEqual(chord('Bdim7'), [71, 74, 77, 80]);
  assert.deepEqual(chord('G7'), [67, 71, 74, 77]);
  assert.deepEqual(chord('Csus2'), [60, 62, 67]);
  assert.deepEqual(chord('Csus4'), [60, 65, 67]);
  assert.deepEqual(chord('Gsus'), chord('Gsus4'));
  assert.deepEqual(chord('Caug'), [60, 64, 68]);
  const source = Object.freeze([60, 64, 67]);
  assert.deepEqual(transpose(source, -5), [55, 59, 62]);
});

test('voice leading chooses the nearest compact inversion across octaves without mutating inputs', () => {
  const initial = Object.freeze(chord('C'));
  const g = Object.freeze(chord('G'));
  assert.deepEqual(voiceLead(initial, g), [59, 62, 67]);
  assert.deepEqual(voiceLead(chord('C', 2), g), [35, 38, 43]);
  const seventh = voiceLead(initial, chord('G7'));
  assert.deepEqual(seventh.map(n => n % 12).sort((a, b) => a - b), [2, 5, 7, 11]);
  assert.equal(seventh.length, 4);
  assert.deepEqual(voiceLead([], g), [...g]);
  assert.deepEqual(voiceLead(g, []), []);
});

test('progression separates bars, durations, voicing, and global transposition', () => {
  const input = 'Cmaj7:4 Am7:2 | Fmaj7 Gsus4';
  const steps = parseProgression(input, { beats: 3 });
  assert.deepEqual(steps.map(step => step.beats), [4, 2, 3, 3]);
  assert.deepEqual(steps.map(step => step.symbol), ['Cmaj7', 'Am7', 'Fmaj7', 'Gsus4']);
  assert.deepEqual(steps[0].notes, chord('Cmaj7'));
  assert.deepEqual(parseProgression('C,G:.5', {
    octave: 3, transpose: 2, voiceLeading: false,
  }), [
    { symbol: 'C', notes: [50, 54, 57], beats: 4 },
    { symbol: 'G', notes: [57, 61, 64], beats: 0.5 },
  ]);
  assert.deepEqual(parseProgression('C | G')[1].notes, [59, 62, 67]);
  assert.equal(parseProgression('C | G/D')[1].notes[0] % 12, 2);
});

test('malformed notation, invalid options and MIDI overflow fail explicitly', () => {
  assert.throws(() => scale('H'), /pitch/);
  assert.throws(() => scale('C', 'chromatic'), /Mode/);
  assert.throws(() => scale('C', 'major', 4.5), /Octave/);
  assert.throws(() => chord('C', 4, 3), /Inversion/);
  assert.throws(() => chord('C/F'), /chord tone/);
  assert.throws(() => chord('C/E', 4, 1), /inversion/);
  assert.throws(() => chord('G', 9), /MIDI/);
  assert.throws(() => transpose([0], -1), /MIDI/);
  assert.throws(() => transpose([62], 1.5), /semitones/);
  assert.throws(() => parseProgression(' | '), /at least one/);
  for (const bad of ['Fm:0', 'Am:0.001', 'D:1000001', 'G:-1', 'C:1:2', 'Bm:NaN', 'Em:', 'H', 'Cunknown']) {
    assert.throws(() => parseProgression('C ' + bad), /Step 2/);
  }
});
