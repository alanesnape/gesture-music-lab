// Seconds for A, D and R. Each layer is [wave, pitch ratio, cents, gain,
// optional decay time constant]. The filter closes to 'body' times pitch.
function patch(adsr, body, brightness, sweep, ...layers) {
  return Object.freeze({
    adsr: Object.freeze(adsr), body, brightness, sweep,
    layers: Object.freeze(layers.map(layer => Object.freeze(layer)))
  });
}

export const PRESETS = Object.freeze({
  'Soft Piano': patch([.006, 1.9, .055, .38], 4, 4200, .22,
    ['triangle', 1, -1, .53], ['sine', 1, 2, .29], ['sine', 2, 4, .19, .48],
    ['sine', 3.013, 0, .10, .095]),
  'Warm Synth': patch([.052, .45, .72, .48], 3.7, 1850, .31,
    ['sawtooth', 1, -6, .42], ['sawtooth', 1, 5, .35], ['sine', .5, 0, .28]),
  // A clear fundamental, airy upper octave and a brief fifth at the attack.
  'Bright Synth': patch([.018, .36, .62, .24], 8.4, 5200, .21,
    ['triangle', 1, 0, .53], ['sawtooth', 2, -3, .18],
    ['sine', 2, 6, .19], ['sine', 3, 0, .16, .14]),
  'Dream Pad': patch([.32, .82, .72, 1.45], 4.2, 830, .85,
    ['triangle', 1, -9, .35], ['triangle', 1, 7, .32],
    ['sine', 2, 4, .23], ['sine', 3, -4, .10]),
  'Deep Cello': patch([.095, .34, .81, .29], 6.8, 1350, .18,
    ['sawtooth', .5, 1, .51], ['triangle', .5, -4, .32],
    ['sawtooth', 1, 3, .16], ['sine', 1.5, 2, .13]),
  'Nylon Guitar': patch([.004, 1.23, .04, .19], 3.5, 5800, .083,
    ['triangle', 1, 0, .66], ['sine', 2, 3, .26, .25],
    ['sine', 3, -2, .18, .17], ['triangle', 5, 2, .085, .04]),
  'Retro Synth': patch([.009, .23, .57, .12], 6, 3900, .16,
    ['square', 1, -2, .41], ['sawtooth', 1, 9, .27], ['square', 2, 0, .13]),
  'Electric Piano': patch([.009, 1.62, .18, .33], 6, 7100, .13,
    ['sine', 1, 0, .75], ['sine', 2, -4, .12], ['sine', 3.96, 1, .22, .36],
    ['sine', 7.08, 0, .09, .081]),
  'Ambient Bells': patch([.015, 2.7, .055, 1.9], 11, 3600, .49,
    ['sine', 1, 0, .48], ['sine', 2.019, 0, .22], ['sine', 2.74, 0, .19, .69],
    ['sine', 5.37, 0, .11, .35]),
  'Plucked Strings': patch([.0035, .68, .025, .135], 5.4, 8200, .062,
    ['sawtooth', 1, -5, .36], ['triangle', 1, 5, .42],
    ['sawtooth', 2, -3, .19, .11], ['sine', 4, 0, .11, .074]),
  'Sub Bass': patch([.016, .19, .8, .17], 1.6, 510, .08,
    ['sine', .5, 0, .77], ['triangle', 1, 1, .21], ['sine', 1.5, 0, .08, .11])
});
