// Gesture Music Lab • instrument by Eric Wei, adapted by Fanqi Zhu (../../LICENSE).
import { MAJOR_SCALE, TONE_PRESETS, PROGRESSION, chordNotes } from "../music.js";
import { chordName } from "./arrange.js";

const TONES = { warmSynth: "Warm Synth", guitar: "Nylon Guitar", cello: "Deep Cello",
  brightSynth: "Bright Synth", retroSynth: "Retro Synth" };
const HZ = { A: 220, Bb: 233.08, B: 246.94, C: 261.63, Db: 277.18, D: 293.66,
  Eb: 311.13, E: 329.63, F: 349.23, Gb: 369.99, G: 392, Ab: 415.3 };
const pretty = name => name.replace("b", "♭").replace("#", "♯");
const handImage = degree => new URL(`../guide/${degree}.svg`, import.meta.url).href;

// Require the actual sounding pitches, not merely the root shown by the UI.
// Oscillator values pass through float32 AudioParams; allow rounding noise only.
export function matchesStep(target, played) {
  return Boolean(played && target && target.degree === played.degree &&
    target.major === played.major && target.voicing === played.voicing &&
    target.lowOctave === played.lowOctave && (played.voicing !== 1 || played.rightIndexUp) &&
    played.frequencies.length === target.notes.length && target.notes.every((freq, i) =>
      Math.abs(played.frequencies[i] - freq * played.transpose) < .001));
}

export function practiceCursor(steps, onProgress) {
  let position = 0, since = null, lastFrame = -Infinity, latched = false;
  return {
    reset() {
      position = 0;
      since = null;
      latched = false;
      lastFrame = -Infinity;
      onProgress(0);
    },
    observe(played, now) {
      if (now <= lastFrame || position >= steps.length) return;
      if (now - lastFrame > 500) since = null;
      lastFrame = now;
      if (!matchesStep(steps[position], played)) {
        since = null;
        latched = false;
        return;
      }
      if (latched) return;
      since ??= now;
      if (now - since < 120) return;
      since = null;
      position++;
      latched = matchesStep(steps[position], played);
      onProgress(position);
    }
  };
}

const icons = {
  full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  camera: '<rect x="2.5" y="6" width="13" height="12" rx="3"/><path d="m16 10 5.5-3v10L16 14"/>',
  speaker: '<path d="M3 9h4l5-4v14l-5-4H3ZM16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/>',
  restart: '<path d="M4 5v6h6M4.5 10a8 8 0 1 1 1.6 7"/>',
};
const icon = name => `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24"
  fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;

function buildStation() {
  const root = document.createElement("section");
  root.id = "instrument";
  root.className = "gml-stage";
  root.setAttribute("aria-label", "Instrument");
  root.innerHTML = `
    <div id="stage" data-mounted-stage data-camera="off">
      <video id="webcam" playsinline autoplay muted hidden></video>
      <canvas id="overlay" aria-hidden="true"></canvas>
      <div class="gs-tools">
        <div role="group" aria-label="Background" class="gs-segment">
          <button type="button" data-mode="starfield">Starfield</button>
          <button type="button" data-mode="camera">Live camera</button>
        </div>
        <button type="button" id="fullscreenToggle" aria-pressed="false">${icon("full")}<span>Fullscreen</span></button>
      </div>
      <div class="gs-cue">
        <div class="gs-hand"><img alt="" width="96" height="96" id="gsLeft"><b>Left hand</b><span id="gsLeftCue"></span></div>
        <div class="gs-target"><span id="gsCue"></span><strong id="gsGoal"></strong><span id="gsNext"></span></div>
        <div class="gs-hand"><img alt="" width="96" height="96" id="gsRight"><b>Right hand</b><span id="gsRightCue"></span></div>
      </div>
      <div class="gs-live">
        <div id="gsLiveTarget"></div>
        <div id="stagePrompt" hidden></div>
      </div>
      <div class="gs-transport">
        <button type="button" id="sessionToggle">${icon("camera")}<span>Start camera &amp; audio</span></button>
        <span class="gs-privacy">Camera stays on this device.</span>
      </div>
      <div id="startupStatus" role="alert" hidden></div>
    </div>
    <div class="gs-deck">
      <div class="gs-row">
        <div class="gs-sound">
          <label class="gs-select"><select id="toneSelect" aria-label="Instrument sound">
            ${Object.entries(TONES).map(([id, name]) => `<option value="${id}">${name}</option>`).join("")}
          </select></label>
          <label class="gs-select" id="gsKey"><select id="keySelect" aria-label="Instrument key"></select></label>
          <span id="gsMap"></span>
        </div>
        <div class="gs-devices">
          <button type="button" id="cameraToggle">${icon("camera")}<span>Enable camera</span></button>
          <button type="button" id="audioToggle">${icon("speaker")}<span>Enable audio</span></button>
        </div>
      </div>
      <div class="gs-readout">
        <span>Playing <strong id="chordDisplay">—</strong></span>
        <span id="trackingStatus"></span>
        <span role="meter" id="volumeMeter" aria-label="Right-hand level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          ${Array.from({length:8},(_,i) => `<i class="vol-bar" data-index="${7-i}"></i>`).join("")}
        </span>
      </div>
      <div class="gs-line">
        <div><strong id="gsTitle"></strong><div id="gsInstruction" role="status"></div></div>
        <button type="button" id="gsRestart">${icon("restart")}Restart</button>
      </div>
      <div id="gsPads" role="group" aria-label="Chords"></div>
      <div id="gsPractice" aria-live="polite"></div>
      <details id="advancedControls">
        <summary>Gesture controls</summary>
        <div class="gs-tip">
          <img src="${handImage("sequence")}" alt="" width="60" height="60">
          <div><strong>Play a four-chord pattern</strong>
            <div id="progressionSteps">${PROGRESSION.map((_, i) =>
              `<span data-step="${i}"><span class="step-chord"></span></span>`).join("")}</div>
            <p>Raise only your right index and little finger. Relax your hand before playing it again.</p>
          </div>
        </div>
        <p>Choose your root with the left hand. Raise one to five fingers, or use index and little finger for six. Add your thumb for seven. Move your left wrist to your right for minor.</p>
        <p>On your right hand, raise one finger for a chord, two for an inversion, three or four for sevenths. Extend your thumb to go down an octave. Lift your wrist for volume or tilt it to change the sound.</p>
        <div class="gs-reading">Left hand <span id="leftHandStatus"></span></div>
        <div class="gs-reading">Right hand <span id="rightHandStatus"></span></div>
        <div class="gs-reading">Sounding notes <span id="pitchDisplay"></span></div>
        <div class="gs-reading">Expression <span id="distortionDisplay"></span></div>
      </details>
    </div>
    <div hidden>
      <button id="previewChord" type="button"></button>
      <select id="displaySelect" aria-label="Background"><option value="starfield">Starfield</option><option value="camera">Live camera</option></select>
      <span id="cameraStatus"></span><span id="audioStatus"></span><span id="qualityDisplay"></span>
      <span id="noteDisplay"></span><span id="chordClasses"></span>
    </div>`;
  return root;
}

// The original canvas renderer binds to one webcam and canvas at module load.
// Move those same nodes between mounts. Do not recreate the tracker or synth
// when changing modes, and never keep a live camera when leaving this route.
let station, modules, runtime, active;
export function mountStage(host, arrangement, options = {}) {
  active?.();
  station ||= buildStation();
  const $ = id => station.querySelector("#" + id);
  const life = new AbortController();
  const { signal } = life;
  host.replaceChildren(station);
  station.hidden = false;
  station.inert = true;
  const key = arrangement?.mappingKey || (Object.hasOwn(HZ, options.key) ? options.key : "C");
  const keySelect = $("keySelect");
  const tone = Object.hasOwn(TONE_PRESETS, options.tone) ? options.tone : "warmSynth";
  $("toneSelect").value = tone;
  keySelect.replaceChildren(...Object.entries(HZ).map(([note, hz]) => {
    const option = new Option(pretty(note), String(arrangement && note === key ? arrangement.tonicHz : hz));
    option.dataset.note = note;
    option.selected = note === key;
    return option;
  }));
  const currentKey = () => keySelect.selectedOptions[0].dataset.note;
  $("gsMap").textContent = arrangement ? `Hand map · ${pretty(key)}` : "";
  $("gsKey").hidden = Boolean(arrangement);
  $("gsTitle").textContent = arrangement ? "Self-paced" : "Play a chord";
  $("gsRestart").hidden = !arrangement;
  $("advancedControls").open = false;
  $("gsPractice").textContent = "";
  $("gsLiveTarget").textContent = "";
  $("gsLiveTarget").hidden = !arrangement;
  let pads = [], at = 0, auditioning = null;
  function drawCue(step) {
    $("gsLeft").src = handImage(step.degree);
    $("gsLeft").classList.toggle("gs-minor", !step.major);
    $("gsRight").src = handImage(step.voicing);
    $("gsGoal").textContent = step.chord;
    $("gsGoal").toggleAttribute("data-long", step.chord.length >= 4);
    $("gsLeftCue").textContent = step.left;
    $("gsRightCue").textContent = step.right;
  }
  function progress(index) {
    at = index;
    const steps = arrangement.steps, step = steps[at];
    const next = steps[at+1];
    $("gsCue").textContent = step ? "Play" : "Complete";
    $("gsNext").textContent = next ? "Next · " + next.chord : step ? "Last chord" : "";
    drawCue(step || steps.at(-1));
    if (!step) $("gsGoal").textContent = "✓";
    $("gsInstruction").textContent = step ? `Phrase ${step.phrase + 1} · Chord ${at+1} of ${steps.length}` : "All chords played.";
    $("gsLiveTarget").textContent = step ? `Play ${step.chord}${next ? " · Next " + next.chord : ""}` : "Complete";
    if (step) {
      const hands = document.createElement("small");
      hands.textContent = `Left · ${step.left} / Right · ${step.right}`;
      $("gsLiveTarget").append(hands);
    }
    $("gsPractice").textContent = step ? `Left: ${step.left}. Right: ${step.right}.` : "You played the full arrangement. Restart to play again.";
    pads.forEach((pad, i) => {
      pad.classList.toggle("gs-done", i < at);
      if (i === at) pad.setAttribute("aria-current", "step");
      else pad.removeAttribute("aria-current");
    });
    if (step && at > 0) {
      const rail = $("gsPads");
      const pad = pads[at];
      rail.scrollLeft = pad.offsetLeft - (rail.clientWidth - pad.offsetWidth) / 2;
    }
    if (!step) options.onComplete?.();
  }
  const cursor = arrangement && practiceCursor(arrangement.steps, progress);
  const modes = [...station.querySelectorAll("[data-mode]")];
  function setMode(value) {
    $("displaySelect").value = value;
    $("displaySelect").dispatchEvent(new Event("change"));
    modes.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mode === value)));
    $("stage").dataset.mode = value;
  }
  function updatePads() {
    const locked = $("previewChord").disabled;
    if (!locked && !$("previewChord").dataset.playing) auditioning = null;
    pads.forEach((pad, i) => {
      pad.disabled = locked;
      pad.classList.toggle("gs-hearing", i === auditioning);
      pad.setAttribute("aria-pressed", String(i === auditioning));
    });
    if (!arrangement) $("gsInstruction").textContent = locked ? "Choose a chord with your hands." : "Tap a chord to hear it without a camera.";
    $("gsPads").setAttribute("aria-label", locked ? "Live chord guide" : "Tap a chord to preview");
    $("gsTitle").textContent = arrangement ? (locked ? "Self-paced" : "Self-paced · Tap to listen") : "Play a chord";
  }
  function buildPads() {
    const steps = arrangement?.steps || MAJOR_SCALE[currentKey()].map((_, i) => {
      const pose = { degree: i+1, major: ![1,2,5].includes(i), voicing: 1, lowOctave: false };
      return { ...pose, chord: chordName(pose, currentKey()), notes: chordNotes(pose, Number(keySelect.value)),
        left: ["Index", "Index + middle", "Index + middle + ring", "Four fingers, thumb in", "All five fingers", "Index + little", "Thumb + index + little"][i] +
          (pose.major ? " · wrist centered" : " · wrist to the right"), right: "Index · thumb in" };
    });
    pads = steps.map((step, i) => {
      const pad = document.createElement("button");
      pad.type = "button";
      pad.textContent = step.chord;
      pad.setAttribute("aria-label", `Preview ${step.chord}, chord ${i+1}`);
      if (i && steps[i-1].phrase !== step.phrase) pad.className = "gs-break";
      pad.addEventListener("click", async () => {
        if (signal.aborted || !runtime) return;
        const heard = await runtime.instrument.auditionPose(step);
        if (!heard || signal.aborted) return;
        auditioning = i;
        updatePads();
        if (!arrangement) drawCue(step);
      });
      return pad;
    });
    $("gsPads").replaceChildren(...pads);
    $("gsPads").scrollLeft = 0;
    if (arrangement) progress(at);
    else {
      $("gsCue").textContent = "Try";
      $("gsNext").textContent = "Both palms forward";
      drawCue(steps[0]);
    }
    updatePads();
  }
  keySelect.addEventListener("change", buildPads, {signal});
  $("gsRestart").addEventListener("click", () => {
    $("gsPads").scrollLeft = 0;
    cursor.reset();
  }, {signal});
  for (const button of modes) button.addEventListener("click", () => setMode(button.dataset.mode), { signal });
  const feedback = new MutationObserver(updatePads);
  feedback.observe($("previewChord"), { attributes: true, attributeFilter: ["disabled", "data-playing"] });
  buildPads();
  modules ||= Promise.all([import("../instrument.js"), import("../fullscreen.js")])
    .then(([instrument, full]) => runtime = { instrument, full });
  modules.then(({instrument}) => {
    if (signal.aborted) return;
    instrument.attachInstrument(cursor?.observe);
    setMode($("displaySelect").value);
    station.inert = false;
    updatePads();
  }).catch(() => {
    if (signal.aborted) return;
    $("startupStatus").hidden = false;
    $("startupStatus").textContent = "The instrument couldn’t load. Check your connection and reload.";
  });
  return active = () => {
    if (signal.aborted) return;
    life.abort();
    feedback.disconnect();
    runtime?.full.exitPerformance();
    runtime?.instrument.releaseInstrument();
    $("gsPads").replaceChildren();
    station.hidden = true;
    // Dynamic imports need the original nodes even after a fast route change.
    // Keep them addressable only until both singletons finish evaluating.
    if (!runtime) {
      document.body.append(station);
      modules.finally(() => { if (station.hidden) station.remove(); }).catch(() => {});
    } else station.remove();
    active = null;
  };
}
