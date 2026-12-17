// Gesture Music Lab • instrument by Eric Wei, adapted by Fanqi Zhu (../../LICENSE).
import { bindFullscreen } from "../fullscreen.js";
import { createGuide } from "./ghost.js";
import { cues } from "./cues.js";
import { mountLive } from "./live.js";
import { KEYS, freeScore, soundNames as TONES } from "./score.js";

const pretty = name => name.replace("b", "♭").replace("#", "♯");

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
      <canvas id="ghost-layer" aria-hidden="true"></canvas>
      <div class="gs-tools">
        <div role="group" aria-label="Background" class="gs-segment">
          <button type="button" data-mode="starfield">Starfield</button>
          <button type="button" data-mode="camera">Live camera</button>
        </div>
        <div id="gsMode" role="group" aria-label="Performance mode" class="gs-segment">
          <button type="button" data-guide="self" title="Play each chord at your own pace">Self-paced</button>
          <button type="button" data-guide="guided" title="Follow the template’s beat grid">Guided</button>
          <button type="button" data-guide="free" title="Play without gesture hints">Free</button>
        </div>
        <button type="button" id="fullscreenToggle" aria-pressed="false">${icon("full")}<span>Fullscreen</span></button>
      </div>
      <div class="gs-cue">
        <div class="gs-hand"><div aria-hidden="true" class="ghost-anchor" id="gsLeft"></div><b>Left hand</b><span id="gsLeftCue"></span></div>
        <div class="gs-target"><span id="gsCue"></span><strong id="gsGoal"></strong><span id="gsNext"></span><canvas id="gsUpcoming" role="img" hidden></canvas></div>
        <div class="gs-hand"><div aria-hidden="true" class="ghost-anchor" id="gsRight"></div><b>Right hand</b><span id="gsRightCue"></span></div>
      </div>
      <div class="gs-live">
        <div id="gsLiveTarget"><span id="gsLiveChord"></span><canvas id="gsLiveUpcoming" role="img" hidden></canvas></div>
        <div id="gsLiveTips"><div>Left · <span id="gsLeftTip"></span></div><div>Right · <span id="gsRightTip"></span></div></div>
        <div id="stagePrompt" hidden></div>
      </div>
      <div class="gs-transport">
        <div class="gs-actions">
          <button type="button" id="gsClock" hidden>Start guide</button>
          <button type="button" id="sessionToggle">${icon("camera")}<span>Start camera &amp; audio</span></button>
        </div>
        <span class="gs-privacy">Camera stays on this device.</span>
      </div>
      <progress id="gsTime" aria-label="Guide progress" max="1" value="0" hidden></progress>
      <div id="startupStatus" role="alert" hidden></div>
    </div>
    <div class="gs-deck">
      <div id="capture-slot"></div>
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
        <span role="meter" id="volumeMeter" aria-label="Instrument level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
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
          <button type="button" id="patternToggle">Play</button>
          <div><strong>Opening pattern</strong>
            <div id="progressionSteps"></div>
            <p>Hold both fists closed for half a second to play or stop. Open both hands to reset.</p>
          </div>
        </div>
        <p>Hold your left palm over a chord tile. Touch your right thumb and index finger together to play it. Separate them to release.</p>
        <p>Raise your right hand for volume. Turn your wrist to change brightness. You can also tap the pads without a camera.</p>
        <div class="gs-reading">Left hand <span id="leftHandStatus"></span></div>
        <div class="gs-reading">Right hand <span id="rightHandStatus"></span></div>
        <div class="gs-reading">Sounding notes <span id="pitchDisplay"></span></div>
        <div class="gs-reading">Expression <span id="distortionDisplay"></span></div>
      </details>
    </div>
    `;
  return root;
}

// A mount owns its controls, guidance, media and device lifecycle. Late
// callbacks always refer to the old station, never the next route's controls.
export function mountStage(host, arrangement, options = {}) {
  const station = buildStation();
  const $ = id => station.querySelector("#" + id);
  const life = new AbortController();
  const {signal} = life;
  host.replaceChildren(station);
  bindFullscreen(station, signal);
  const key = arrangement?.mappingKey || (KEYS.includes(options.key) ? options.key : "C");
  const keySelect = $("keySelect");
  $("toneSelect").value = Object.hasOwn(TONES, options.tone) ? options.tone : "warmSynth";
  for (const name of KEYS) {
    const option = new Option(pretty(name), name, false, name === key);
    option.dataset.note = name;
    keySelect.add(option);
  }
  $("gsMap").textContent = arrangement ? "Hand map · " + pretty(key) : "";
  $("gsKey").hidden = Boolean(arrangement);
  $("gsMode").hidden = !arrangement;
  const rate = options.rate ?? 1;
  let score = arrangement || freeScore(key);
  let pads = [];
  function progress(index, matched, mode) {
    const at = index;
    const steps = arrangement?.steps || [];
    const step = steps[at], next = steps[at + 1];
    const free = mode === "free", guided = mode === "guided";
    const end = guided ? "Guide finished" : "Complete";
    $("stage").dataset.performanceMode = mode;
    $("gsCue").textContent = free ? "Play your own chords" : step ? "Play" : end;
    $("gsGoal").textContent = free ? "Free Play" : step?.chord || (guided ? "End" : "✓");
    $("gsGoal").toggleAttribute("data-long", step?.chord.length >= 4);
    $("gsNext").textContent = free ? "Use your hands or tap a chord below." : next ? "Next · " + next.chord : step ? "Last chord" : "";
    $("gsLeftCue").textContent = step ? cues(step).left : "";
    $("gsRightCue").textContent = step ? cues(step).right : "";
    for (const el of station.querySelectorAll(".gs-hand")) el.hidden = !step || free;
    $("gsLiveTarget").hidden = free;
    $("gsLiveTips").hidden = free || !step;
    $("gsLiveChord").textContent = step ? "Play " + step.chord + (next ? "    ·    Next " + next.chord : "") : end;
    const stats = guided ? "Guide finished. " + matched.size + " of " + steps.length + " gesture chords matched." : "All chords played.";
    $("gsInstruction").textContent = free ? "" : step ? `Phrase ${step.phrase + 1} · Chord ${at+1} of ${steps.length}` : stats;
    $("gsPractice").textContent = free ? "" : step ? `Left: ${cues(step).left}. Right: ${cues(step).right}.` :
      guided ? "Choose Replay to follow the timing again." : "You played the full arrangement. Restart to play again.";
    pads.forEach((pad, i) => {
      pad.classList.toggle("gs-done", !free && (guided ? matched.has(i) : i < at));
      if (!free && i === at) pad.setAttribute("aria-current", "step");
      else pad.removeAttribute("aria-current");
    });
    if (!free && step) {
      const rail = $("gsPads");
      const pad = pads[at];
      if (pad) rail.scrollLeft = pad.offsetLeft - (rail.clientWidth - pad.offsetWidth) / 2;
    }
    updatePads(mode);
    if (mode === "self" && !step) options.onComplete?.();
  }
  function updatePads(mode) {
    const recording = station.dataset.recording === "true";
    const label = recording ? "Play " : "Preview ";
    pads.forEach((pad, i) => pad.setAttribute("aria-label", label + pad.textContent + ", chord " + (i+1)));
    $("gsPads").setAttribute("aria-label", recording ? "Tap chords to perform" : "Tap a chord to preview");
    const title = mode === "guided" ? "Guided · " + Math.round(score.bpm * rate) + " BPM" :
      mode === "self" ? "Self-paced" : "Play a chord";
    if (mode === "free") $("gsInstruction").textContent = recording ?
      "Tap chords to perform." : "Tap a chord to hear it without a camera.";
    $("gsTitle").textContent = mode === "free" ? title :
      title + (recording ? " · Tap chords to perform" : " · Tap to listen");
  }

  function buildPads() {
    pads = score.steps.map((step, i) => {
      const pad = document.createElement("button");
      pad.type = "button";
      pad.textContent = step.chord;
      pad.setAttribute("aria-pressed", "false");
      if (i && score.steps[i-1].phrase !== step.phrase) pad.className = "gs-break";
      pad.onclick = () => instrument.tap(step);
      return pad;
    });
    $("gsPads").replaceChildren(...pads);
    $("progressionSteps").replaceChildren(...score.steps.slice(0,4).map(step => {
      const tile = document.createElement("span");
      tile.dataset.step = step.index;
      tile.textContent = step.chord;
      return tile;
    }));
    guide.reset();
  }

  const guide = createGuide(station, arrangement, { signal, rate, onProgress: progress });
  buildPads();
  const instrument = mountLive({ station, signal, guide, rate, score: () => score });
  keySelect.addEventListener("change", () => {
    if (arrangement) return;
    score = freeScore(keySelect.value);
    instrument.refresh();
    buildPads();
  }, {signal});
  station.addEventListener("recordingchange", () => updatePads(guide.mode), {signal});
  options.onReady?.({station, instrument, signal, guide});
  return () => {
    life.abort();
    station.remove();
  };
}
