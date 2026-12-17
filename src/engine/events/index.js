import { GestureRecognizer } from '../gestures/index.js';

// Coordinates at this boundary describe the sensor, not the user's display.
// Google Tasks labels the subject's hands on unreflected input.
function unmirror(hand) {
  if (!hand || !Array.isArray(hand.landmarks)) return hand;
  return {
    ...hand,
    handedness: hand.handedness === 'Left' ? 'Right' :
      hand.handedness === 'Right' ? 'Left' : hand.handedness,
    landmarks: hand.landmarks.map(p => p && ({ ...p, x: 1 - p.x })),
    worldLandmarks: Array.isArray(hand.worldLandmarks)
      ? hand.worldLandmarks.map(p => p && ({ ...p, x: -p.x })) : hand.worldLandmarks,
  };
}

// GestureStream can be used in Node, a worker or a browser without a camera.
export class GestureStream {
  #listeners = new Set();
  #number = 0;
  #sequence = 0;
  #observation = 0;
  #lastTime = -Infinity;
  #pending = [];
  #dispatching = false;
  #disposed = false;
  #recognizer;
  #source;
  #subscriberError;

  constructor({ source = 'landmarks', onListenerError = () => {}, ...settings } = {}) {
    this.#recognizer = new GestureRecognizer(settings);
    this.#source = source;
    this.#subscriberError = onListenerError;
  }

  subscribe(listener) {
    if (this.#disposed) throw new Error('Stream disposed');
    if (typeof listener !== 'function') throw new TypeError('Expected a listener');
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #publish(events, timestamp, observationId, session = this.#number) {
    for (const data of events) {
      this.#pending.push(Object.freeze({
        ...data, version: 1, session, source: this.#source,
        sequence: ++this.#sequence, observationId, timestamp,
      }));
    }
    if (this.#dispatching) return;
    this.#dispatching = true;
    try {
      while (this.#pending.length) {
        const event = this.#pending.shift();
        for (const listener of [...this.#listeners]) {
          try { listener(event); }
          catch (error) {
            try { this.#subscriberError(error); } catch { /* isolate diagnostics */ }
          }
        }
      }
    } finally {
      this.#dispatching = false;
      if (this.#disposed) this.#listeners.clear();
    }
  }

  push({ timestamp, width, height, hands, inputMirrored = false }) {
    if (this.#disposed) return null;
    if (!Number.isFinite(timestamp) || timestamp < 0 || timestamp <= this.#lastTime) return null;
    if (!Array.isArray(hands) || hands.length > 2 || !Number.isFinite(width) ||
        !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw new TypeError('Expected positive image dimensions and up to two hands');
    }
    const result = this.#recognizer.update({
      timestamp, width, height, hands: inputMirrored ? hands.map(unmirror) : hands,
    });
    if (!result) return null;
    this.#lastTime = timestamp;
    const { changes, ...frame } = result;
    this.#publish([...changes, { type: 'frame', ...frame }], timestamp, ++this.#observation);
    return result;
  }

  reset(reason = 'reset', now = performance.now()) {
    if (this.#disposed) return;
    this.#finish(reason, now);
  }

  #finish(reason, now) {
    const changes = this.#recognizer.reset(reason);
    const timestamp = Math.max(0, this.#lastTime, now);
    this.#lastTime = -Infinity;
    const prior = this.#number++;
    this.#observation = 0;
    this.#publish([...changes, { type: 'reset', reason }], timestamp, null, prior);
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    if (this.#observation) this.#finish('disposed', performance.now());
    // A listener may dispose while handling a start. Drain queued ends first.
    if (!this.#dispatching) this.#listeners.clear();
  }
}
