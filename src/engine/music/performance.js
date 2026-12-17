// Device-independent live input. A physical key or gesture owns the exact
// voices it started, even when the current selection or octave later changes.
function requiredId(value) {
  if (typeof value !== 'string' || !value.length) throw new TypeError('Expected a non-empty string id');
  return value;
}

export class PerformanceBus {
  #held = new Map();
  #serial = 0;
  #send;
  #clock;

  constructor({ send, clock }) {
    if (typeof send !== 'function' || typeof clock !== 'function') throw new TypeError('Expected send and clock callbacks');
    this.#send = send;
    this.#clock = clock;
  }

  get held() {
    return [...this.#held.values()].map(({ source, id, notes }) => ({ source, id, notes: [...notes] }));
  }

  handle(event) {
    const { type } = event;
    const at = this.#clock();
    if (type === 'control') {
      return this.#send({ type, name: event.name, value: event.value, at });
    }
    const source = requiredId(event.source);
    if (type === 'releaseSource') {
      for (const key of [...this.#held.keys()]) {
        if (this.#held.get(key)?.source === source) this.#end(key, at);
      }
      return true;
    }
    const id = requiredId(event.id);
    const key = JSON.stringify([source, id]);
    if (type === 'release') return this.#end(key, at);
    if (type !== 'press') throw new TypeError('Unknown performance event');
    if (this.#held.has(key)) return false;
    const { notes, velocity = 0.74 } = event;
    if (!Array.isArray(notes) || !notes.length || notes.length > 16 ||
        ![...notes].every(n => Number.isInteger(n) && n >= 0 && n <= 127) ||
        !Number.isFinite(velocity) || velocity < 0 || velocity > 1) {
      throw new RangeError('Expected 1–16 MIDI pitches and velocity 0–1');
    }
    if (!velocity) return false;
    const press = { source, id, notes: [...notes], voices: [] };
    this.#held.set(key, press);
    const serial = ++this.#serial;
    try {
      for (const [i, note] of notes.entries()) {
        const voice = `live/${serial}/${i}`;
        const pan = notes.length === 1 ? 0 : 2 * i / (notes.length - 1) - 1;
        press.voices.push(voice);
        this.#send({ type: 'noteOn', id: voice, source, at, note, velocity, pan });
      }
    } catch (error) {
      this.#end(key, at);
      throw error;
    }
    return true;
  }

  #end(key, at) {
    const press = this.#held.get(key);
    if (!press) return false;
    this.#held.delete(key);
    for (const id of press.voices) this.#send({ type: 'noteOff', source: press.source, id, at });
    return true;
  }

  releaseAll() {
    const at = this.#clock();
    for (const key of [...this.#held.keys()]) this.#end(key, at);
  }
}

// Decode one standard MIDI 1.0 channel message. No device access or SysEx.
// Key ownership includes port and channel. Pitch bend is an instrument control.
export function midiEvent(data, port = 'default') {
  if (!data || data.length !== 3) return null;
  const [status, a, b] = data;
  if (!Number.isInteger(status) || status < 128 || status > 239 ||
      ![a, b].every(n => Number.isInteger(n) && n >= 0 && n < 128)) return null;
  const source = `midi/${port}/${status & 15}`;
  const id = String(a);
  switch (status >> 4) {
    case 8: return { type: 'release', source, id };
    case 9: return b ? { type: 'press', source, id, notes: [a], velocity: b / 127 } : { type: 'release', source, id };
    case 11:
      if (a === 120 || a === 123) return { type: 'releaseSource', source };
      if (a === 7) return { type: 'control', name: 'volume', value: b / 127 };
      return null;
    case 14: return { type: 'control', name: 'bend', value: (a + 128 * b - 8192) / 4096 };
    default: return null;
  }
}
