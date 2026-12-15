// A camera-free audition, isolated from the live instrument and practice cursor.
import { SynthEngine } from "../music.js";

export function createPreview(update, fail) {
  const synth = new SynthEngine();
  let generation = 0, timer, active = null;
  function stop() {
    generation++;
    clearTimeout(timer);
    synth.stop();
    active = null;
    update(null);
  }
  async function play(key, steps, tone, rate = 1) {
    const same = active === key;
    stop();
    if (same) return;
    const run = generation;
    active = key;
    try {
      synth.ensureContext();
      await synth.ctx.resume();
      if (run !== generation || document.hidden) return;
      if (synth.ctx.state !== "running") throw new Error("Audio unavailable");
      synth.setTone(tone);
      const start = performance.now();
      let i = 0, elapsed = 0;
      function next() {
        if (run !== generation) return;
        if (i === steps.length) return stop();
        const step = steps[i++];
        // Stop repeated voicings as well, so two identical guitar plucks have two attacks.
        synth.releaseVoices();
        synth.currentKey = null;
        synth.playNotes(step.notes);
        synth.setVolume(.26);
        update(key, step, i, steps.length);
        elapsed += step.durationMs / rate;
        timer = setTimeout(next, Math.max(0, start + elapsed - performance.now()));
      }
      next();
    } catch {
      if (generation === run) {
        stop();
        fail("Couldn’t play audio. Check your browser’s sound settings and try again.");
      }
    }
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  window.addEventListener("pagehide", stop);
  return { play, stop, get active() { return active; } };
}
