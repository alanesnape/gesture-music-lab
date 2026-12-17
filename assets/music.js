// Gesture Music Lab, adapted from Gesture Synth by Eric Wei. See ../LICENSE.

const FINGER_TIPS = { index: 8, middle: 12, ring: 16, pinky: 20 };

function fingerUp(hand, name) {
  const tip = FINGER_TIPS[name];
  return hand[tip].y < hand[tip - 2].y;
}

function thumbOut(hand, side) {
  return side === "Right" ? hand[4].x > hand[3].x : hand[4].x < hand[3].x;
}

export function wristTilt(hand, side) {
  const wrist = hand[0].x;
  const low = Math.min(hand[9].x, hand[13].x);
  const high = Math.max(hand[9].x, hand[13].x);
  const travel = wrist - Math.min(high, Math.max(low, wrist));
  const tilt = Math.max(-1, Math.min(1, travel / 0.12));
  return side === "Right" ? -tilt : tilt;
}

export function raisedCount(hand) {
  return Object.keys(FINGER_TIPS).filter(finger => fingerUp(hand, finger)).length;
}

export function horns(hand) {
  return !!hand && fingerUp(hand, "index") && fingerUp(hand, "pinky")
    && !fingerUp(hand, "middle") && !fingerUp(hand, "ring");
}

export function readPose(left, right) {
  if (!left) return null;
  const thumb = thumbOut(left, "Left");
  const degree = horns(left) ? (thumb ? 7 : 6) : raisedCount(left) + Number(thumb);
  if (!degree) return null;
  return {
    degree,
    major: wristTilt(left, "Left") >= 0,
    voicing: right ? raisedCount(right) : 0,
    lowOctave: !!right && thumbOut(right, "Right")
  };
}

export function wristVolume(hand) {
  return hand ? 1 - (Math.min(.95, Math.max(.05, hand[0].y)) - .05) / .9 : 0;
}

// A short missing-frame window and a 100 ms hold smooth the original gestures.
export class PoseStabilizer {
  candidate = null;
  stable = null;
  seen = 0;
  changed = 0;

  update(pose, now, holdMs=100) {
    if (pose) this.seen = now;
    const next = pose || (now - this.seen < 50 ? this.candidate : null);
    if (!this.same(next, this.candidate)) {
      this.candidate = next;
      this.changed = now;
    }
    if (now - this.changed >= holdMs) this.stable = this.candidate;
    return this.stable;
  }

  same(a, b) {
    return a === b || (!!a && !!b && a.degree === b.degree && a.major === b.major
      && a.voicing === b.voicing && a.lowOctave === b.lowOctave);
  }
}
export const MAJOR_SCALE = {
  A:  ["A","B","C#","D","E","F#","G#"],
  Bb: ["Bb","C","D","Eb","F","G","A"],
  B:  ["B","C#","D#","E","F#","G#","A#"],
  C:  ["C","D","E","F","G","A","B"],
  Db: ["Db","Eb","F","Gb","Ab","Bb","C"],
  D:  ["D","E","F#","G","A","B","C#"],
  Eb: ["Eb","F","G","Ab","Bb","C","D"],
  E:  ["E","F#","G#","A","B","C#","D#"],
  F:  ["F","G","A","Bb","C","D","E"],
  Gb: ["Gb","Ab","Bb","Cb","Db","Eb","F"],
  G:  ["G","A","B","C","D","E","F#"],
  Ab: ["Ab","Bb","C","Db","Eb","F","G"]
};


export const TONE_PRESETS = {
  cello: {
    transpose: 0.5,
    attack: 0.3,
    release: 0.16,
    sustain: 0.8,
    filterBase: 760,
    filterMin: 240,
    filterMax: 2500,
    baseQ: 1.2,
    layers: [
      { type: "sawtooth", detune: -5, gain: 0.34 },
      { type: "triangle", detune: 4, gain: 0.72 },
      { type: "sine", detune: 0, gain: 0.28 }
    ]
  },
  guitar: {
    transpose: 0.5,
    attack: 0.008,
    release: 0.08,
    sustain: 0.95,
    decay: 2.8,
    filterBase: 1800,
    filterMin: 650,
    filterMax: 4800,
    baseQ: 0.8,
    layers: [
      { type: "triangle", detune: 0, gain: 0.78 },
      { type: "sine", detune: 0, gain: 0.38 },
      { type: "sawtooth", detune: 7, gain: 0.12 }
    ]
  },
  warmSynth: {
    transpose: 1,
    attack: 0.04,
    release: 0.08,
    sustain: 0.72,
    filterBase: 1200,
    filterMin: 250,
    filterMax: 5000,
    baseQ: 0.7,
    layers: [{ type: "triangle", detune: 0, gain: 1 }]
  },
  brightSynth: {
    transpose: 1,
    attack: 0.025,
    release: 0.07,
    sustain: 0.62,
    filterBase: 2200,
    filterMin: 450,
    filterMax: 6500,
    baseQ: 0.9,
    layers: [{ type: "sawtooth", detune: 0, gain: 0.75 }]
  },
  retroSynth: {
    transpose: 1,
    attack: 0.015,
    release: 0.06,
    sustain: 0.46,
    filterBase: 1500,
    filterMin: 320,
    filterMax: 4200,
    baseQ: 0.7,
    layers: [{ type: "square", detune: 0, gain: 0.55 }]
  }
};

const ROOT_OFFSETS = [0, 2, 4, 5, 7, 9, -1];
const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"];

export function numeral(pose) {
  const name = NUMERALS[pose.degree - 1];
  return pose.major ? name : name.toLowerCase();
}

export function chordNotes(pose, tonicHz) {
  // The archived instrument puts degree VII below the tonic and lowers Gb, G and Ab.
  const tonic = [369.99, 392, 415.30].includes(tonicHz) ? tonicHz / 2 : tonicHz;
  const root = tonic * 2 ** (ROOT_OFFSETS[pose.degree - 1] / 12) * (pose.lowOctave ? .5 : 1);
  const third = pose.major ? 4 : 3;
  const intervals = {
    1: [0, 7, 12, third + 12],
    2: [third, 7, 12, third + 12],
    3: [0, third, 7, pose.major ? 11 : 10],
    4: pose.major ? [0, 4, 7, 10] : [0, 3, 6, 9]
  }[pose.voicing] || [];
  return intervals.map(interval => root * 2 ** (interval / 12));
}

// Spell the frequencies the oscillator voices actually receive. This preserves both
// octave doubling and the written octave for enharmonic notes such as C-flat.
export function describePitches(frequencies, root) {
  const letters = "CDEFGAB";
  const naturals = [0, 2, 4, 5, 7, 9, 11];
  const rootLetter = letters.indexOf(root[0]);
  const rootClass = naturals[rootLetter] + (root.endsWith("b") ? -1 : root.endsWith("#") ? 1 : 0);
  const chordTones = new Map();
  const notes = frequencies.map(frequency => {
    const midi = Math.round(69 + 12 * Math.log2(frequency / 440));
    const semitones = (midi - rootClass + 12) % 12;
    const degree = semitones === 0 ? 0 : semitones <= 4 ? 2 : semitones <= 7 ? 4 : 6;
    const letter = (rootLetter + degree) % 7;
    const accidental = (midi - naturals[letter] + 6) % 12 - 6;
    const spelling = letters[letter] + (accidental < 0 ? "♭" : "♯").repeat(Math.abs(accidental));
    chordTones.set(degree, spelling);
    return spelling + (Math.floor((midi - accidental) / 12) - 1);
  });
  return { notes, classes: [...chordTones.keys()].sort((a,b) => a-b).map(degree => chordTones.get(degree)) };
}

export const PROGRESSION = [
  { degree: 1, major: true }, { degree: 5, major: true },
  { degree: 6, major: false }, { degree: 4, major: true }
];

// Leave ordinary playing levels linear. Bend the highest peaks smoothly to 0.94
// before output, including the brief overlap of chord and timbre release tails.
const LIMITER_RANGE = 4;
function peakCurve() {
  return Float32Array.from({ length: 8193 }, (_, index) => {
    const input = (index / 4096 - 1) * LIMITER_RANGE;
    const level = Math.abs(input);
    if (level <= 0.65) return input;
    return Math.sign(input) * (0.65 + 0.29 * Math.tanh((level - 0.65) / 0.29));
  });
}

export class Progression {
  armed = true;
  gestureSince = null;
  started = null;
  volume = 0;
  update(active, now, height) {
    if (active) {
      this.gestureSince ??= now;
      if (this.armed && this.started === null && now - this.gestureSince >= 140) {
        this.started = now;
        this.armed = false;
        this.volume = .16 + height * .46;
      }
    } else {
      this.gestureSince = null;
      if (this.started === null) this.armed = true;
    }
    if (this.started === null) return null;
    const elapsed = now - this.started;
    if (elapsed >= 4100) {
      this.started = null;
      return null;
    }
    const step = Math.min(3, Math.floor(elapsed / 900));
    return { ...PROGRESSION[step], voicing: 1, lowOctave: false, step };
  }
}

export class SynthEngine {
  constructor() {
    this.preset = "cello";
    this.ctx = null;
    this.filter = null;
    this.waveShaper = null;
    this.masterGain = null;
    this.voices = [];
    this.currentKey = null;
  }

  ensureContext() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)({latencyHint:"interactive"});

    this.waveShaper = this.ctx.createWaveShaper();
    this.waveShaper.curve = peakCurve();
    this.waveShaper.oversample = "4x";

    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = 1200;
    this.filter.Q.value = 0.7;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0;

    // Voice envelopes -> filter -> wrist gain -> soft peak limiter -> speakers.
    this.filter.connect(this.masterGain);
    this.masterGain.connect(this.waveShaper);
    this.waveShaper.connect(this.ctx.destination);
    this.applyPresetFilter();
  }

  getPreset() {
    return TONE_PRESETS[this.preset] || TONE_PRESETS.warmSynth;
  }

  applyPresetFilter() {
    if (!this.filter || !this.ctx) return;
    const preset = this.getPreset();
    this.filter.frequency.setTargetAtTime(preset.filterBase, this.ctx.currentTime, 0.04);
    this.filter.Q.setTargetAtTime(preset.baseQ, this.ctx.currentTime, 0.04);
  }

  setVolume(volume01,live=false) {
    if (!this.ctx) return;
    const clamped = Math.max(0, Math.min(1, volume01));
    const gain=this.masterGain.gain,now=this.ctx.currentTime;
    if(live){
      // A short ramp follows the wrist without a backlog of 50 ms ramps.
      if(this.liveLevel===clamped)return;
      this.liveLevel=clamped;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(clamped/LIMITER_RANGE,now,.006);
    }else{
      this.liveLevel=null;
      const level=gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(level,now);
      gain.linearRampToValueAtTime(clamped/LIMITER_RANGE,now+.035);
    }
  }

  updateFilterSweep(tiltFactor) {
    if (!this.filter || !this.ctx) return;

    const preset = this.getPreset();
    let targetFrequency = preset.filterBase;
    let targetQ = preset.baseQ;

    if (tiltFactor < 0) {
      const intensity = Math.abs(tiltFactor);
      targetFrequency = preset.filterBase - ((preset.filterBase - preset.filterMin) * intensity);
      targetQ = preset.baseQ + (intensity * 1.5);
    }
    else if (tiltFactor > 0) {
      targetFrequency = preset.filterBase + ((preset.filterMax - preset.filterBase) * tiltFactor);
      targetQ = preset.baseQ + (tiltFactor * 3.2);
    }

    // Smooth out audio node updates frame-by-frame to eliminate audio clicking
    const now = this.ctx.currentTime;
    this.filter.frequency.setTargetAtTime(targetFrequency, now, 0.04);
    this.filter.Q.setTargetAtTime(targetQ, now, 0.04);
  }

  playNotes(freqs,level=1,live=false) {
    if (!this.ctx || freqs.length === 0) return;


    const preset = this.getPreset();
    const key = `${this.preset}:${freqs.map((f) => f.toFixed(1)).join(",")}`;
    if (key === this.currentKey) return;

    this.releaseVoices();

    const now = this.ctx.currentTime;
    const noteLevel = level * preset.sustain / Math.sqrt(freqs.length);

    this.voices = freqs.map((sourceFrequency) => {
      const voiceGain = this.ctx.createGain();
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.exponentialRampToValueAtTime(
        Math.max(0.0001, noteLevel),
        now + (live ? Math.min(preset.attack,this.preset==="cello"?.055:.014) : preset.attack)
      );

      if (preset.decay) {
        voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + preset.decay);
      }

      voiceGain.connect(this.filter);

      const oscillators = preset.layers.map((layer) => {
        const osc = this.ctx.createOscillator();
        const layerGain = this.ctx.createGain();
        osc.type = layer.type;
        osc.frequency.value = sourceFrequency * preset.transpose;
        osc.detune.value = layer.detune;
        layerGain.gain.value = layer.gain;
        osc.connect(layerGain);
        layerGain.connect(voiceGain);
        osc.start(now);
        return { osc, layerGain };
      });

      return { gain: voiceGain, oscillators, release: preset.release };
    });
    this.currentKey = key;
  }

  releaseVoices() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    this.voices.forEach((voice) => {
      try {
        const envelope = voice.gain.gain;
        if (typeof envelope.cancelAndHoldAtTime === "function") {
          envelope.cancelAndHoldAtTime(now);
        } else {
          const level = envelope.value;
          envelope.cancelScheduledValues(now);
          envelope.setValueAtTime(level, now);
        }
        envelope.setTargetAtTime(0.0001, now, voice.release || 0.06);
        let active = voice.oscillators.length;
        voice.oscillators.forEach(({ osc, layerGain }) => {
          osc.stop(now + 0.6);
          osc.onended = () => {
            osc.disconnect();
            layerGain.disconnect();
            if (--active === 0) voice.gain.disconnect();
          };
        });
      } catch {}
    });

    this.voices = [];
  }

  setTone(name) {
    this.preset = name;
    this.releaseVoices();
    this.currentKey = null;
    this.applyPresetFilter();
  }

  stop() {
    this.setVolume(0);
    this.releaseVoices();
    this.currentKey = null;
  }
}
