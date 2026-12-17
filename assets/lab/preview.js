// Audition has its own output and scheduler. It cannot start a stage
// performance, reach the recording mix or advance a practice target.
import { InstrumentAudio } from "../../src/engine/audio/index.js";
import { Sequencer } from "../../src/engine/sequencer/index.js";
import { presetFor } from "./score.js";

export function createPreview(update, fail, {
  makeAudio = () => new InstrumentAudio(), page = globalThis.document,
  schedule = globalThis.setInterval.bind(globalThis), clear = globalThis.clearInterval.bind(globalThis),
} = {}) {
  let current = null;

  function stop() {
    const run = current;
    if (!run) return;
    current = null;
    run.sequence?.dispose();
    // Closing the private graph also silences echoes and queued attacks.
    run.audio?.dispose().catch(() => {});
    update(null);
  }

  async function play(key, steps, tone, rate = 1) {
    const toggleOff = current?.key === key;
    stop();
    if (toggleOff || page?.hidden) return;
    const run = {key};
    current = run;

    function unavailable() {
      if (current !== run) return;
      stop();
      fail("Couldn’t play audio. Check your browser’s sound settings and try again.");
    }

    function showCurrentStep() {
      if (current !== run) return;
      const point = run.sequence.position;
      if (!point) return stop();
      if (point.index === run.index) return;
      run.index = point.index;
      update(key, steps[run.index], run.index + 1, steps.length);
    }

    try {
      const audio = run.audio = makeAudio();
      if (!audio.setPreset(presetFor(tone))) throw new Error("Sound unavailable");
      await audio.start();
      if (current !== run) return;
      if (page?.hidden) return stop();
      if (audio.context.state !== "running") return unavailable();

      // At 60 BPM each scheduling beat is one second. Honor the editor's
      // shortened single-chord auditions as well as full authored lengths.
      run.sequence = new Sequencer({
        bpm: 60,
        clock: () => audio.currentTime,
        send: event => audio.dispatch(event),
        release: (source, at) => audio.releaseSource(source, at),
        setInterval: (pump, ms) => schedule(() => {
          if (current !== run) return;
          try {
            pump();
            showCurrentStep();
          } catch {
            unavailable();
          }
        }, ms),
        clearInterval: clear,
      });
      run.sequence.play(steps.map(({notes, durationMs}) => ({
        notes, beats: durationMs / (1000 * rate),
      })), {loop: false});
      showCurrentStep();
    } catch {
      unavailable();
    }
  }

  const hide = () => { if (page.hidden) stop(); };
  page?.addEventListener("visibilitychange", hide);
  page?.defaultView?.addEventListener("pagehide", stop);
  return {
    play, stop, get active() { return current?.key ?? null; },
    dispose() {
      stop();
      page?.removeEventListener("visibilitychange", hide);
      page?.defaultView?.removeEventListener("pagehide", stop);
    },
  };
}
