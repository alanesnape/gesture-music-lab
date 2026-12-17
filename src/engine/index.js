import { Camera } from './camera/index.js';
import { GestureStream } from './events/index.js';
import { createTracker } from './tracking/index.js';
import { pumpFrames } from './tracking/frames.js';

export { GestureStream, Camera };
export { GestureRecognizer } from './gestures/index.js';
export { measureHand } from './gestures/geometry.js';
export { calibratePinch } from './calibration/index.js';
export { createTracker };

// Composition root. No DOM lookups, permission prompts or model loads on import.
export function createGestureEngine({
  video, mediaDevices, recognition = {}, tracking = {}, inputMirrored = false,
  onState, onStats, onListenerError, trackerFactory = createTracker,
  page = globalThis.document,
} = {}) {
  if (!video) throw new TypeError('A dedicated video element is required');
  const stream = new GestureStream({ ...recognition, source: 'camera', onListenerError });
  let current, disposed = false, state = 'idle', operation = 0;
  const camera = new Camera({
    video, mediaDevices,
    onState(update) {
      if (update.state === 'error') {
        if (release(update.reason)) notify('error', update.reason);
      }
    },
  });

  function report(listener, data) {
    try { listener?.(data); }
    catch (error) {
      try { onListenerError?.(error); } catch { /* observer failures are isolated */ }
    }
  }
  function notify(next, reason) {
    state = next;
    report(onState, { state, reason });
  }
  function release(reason) {
    const command = ++operation;
    const active = current;
    current = null;
    // Finish hardware teardown before notifying any observers. A broken SDK
    // destructor must not prevent capture from stopping or gestures ending.
    const errors = [];
    function clean(action) {
      try { action(); } catch (error) { errors.push(error); }
    }
    clean(() => reason === 'paused' ? camera.pause() : camera.stop());
    if (active) {
      clearInterval(active.watchdog);
      clean(() => active.cancel?.());
      clean(() => active.controller.abort());
      clean(() => active.tracker?.close());
      stream.reset(reason);
    }
    for (const error of errors) report(onListenerError, error);
    // A reset listener may have already stopped or replaced this session.
    return command === operation;
  }
  function fail(active, reason) {
    if (active !== current) return;
    if (release(reason)) notify('error', reason);
  }
  async function start(deviceId = '') {
    if (disposed || page?.hidden) return false;
    if (!release('restart')) return false;
    const active = { controller: new AbortController(), deviceId };
    current = active;
    notify('requesting');
    if (current !== active || !await camera.start(deviceId) || current !== active) return false;
    notify('loading');
    if (current !== active) return false;
    try {
      const tracker = await trackerFactory({ ...tracking, signal: active.controller.signal });
      if (current !== active) {
        tracker.close();
        return false;
      }
      active.tracker = tracker;
      let lastObservation = null;
      const timeout = recognition.lostAfterMs ?? 220;
      // A stalled camera/worker sends no empty frames. Expire the same tracks
      // against the same monotonic clock, independently of the render loop.
      active.watchdog = setInterval(() => {
        const now = performance.now();
        if (active !== current || !lastObservation || now - lastObservation.timestamp < timeout) return;
        const { width, height } = lastObservation;
        lastObservation = null;
        stream.push({ timestamp: now, width, height, hands: [] });
      }, Math.min(40, Math.max(10, timeout / 4)));
      active.cancel = pumpFrames({
        video, tracker, maxFps: tracking.maxFps, maxAgeMs: tracking.maxAgeMs,
        onFrame(frame) {
          if (active !== current) return;
          const result = stream.push({ ...frame, inputMirrored });
          // Empty, ambiguous and rejected frames cannot extend a held gesture.
          if (result?.hands.length) {
            const { timestamp, width, height } = result;
            lastObservation = { timestamp, width, height };
          }
        },
        onError() { fail(active, 'tracking-failed'); },
        onStats(stats) { report(onStats, stats); },
      });
      notify('running');
      return active === current;
    } catch {
      fail(active, 'model-unavailable');
      return false;
    }
  }

  let pausedDevice;
  function pause() {
    if (!current) return;
    pausedDevice = current.deviceId;
    if (release('paused')) notify('paused');
  }
  function stop() {
    if (state === 'stopped') return;
    pausedDevice = undefined;
    if (release('stopped')) notify('stopped');
  }
  function visibility() { if (page?.hidden) pause(); }
  const view = page?.defaultView;
  page?.addEventListener('visibilitychange', visibility);
  view?.addEventListener('pagehide', stop);
  return {
    get state() { return state; },
    list: () => camera.list(),
    subscribe: listener => stream.subscribe(listener),
    start, pause, stop,
    resume: async () => state === 'paused' && start(pausedDevice),
    dispose() {
      if (disposed) return;
      disposed = true;
      page?.removeEventListener('visibilitychange', visibility);
      view?.removeEventListener('pagehide', stop);
      stop();
      camera.dispose();
      stream.dispose();
    },
  };
}
