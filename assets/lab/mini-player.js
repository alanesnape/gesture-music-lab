import { arrange } from "./arrange.js";
import { art } from "./components.js";
import { icon } from "./icons.js?v=studio-ui1";
import { escapeHTML as esc, tones } from "./library.js";

function clock(seconds) {
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

export function createMini({ player, play, host }) {
  let track = null, pending = null, frame = 0;
  let position, counter, toggle;
  function paint() {
    if (!track) return;
    const elapsed = Math.min(track.length, track.starts[player.current] + player.elapsed);
    position.value = elapsed;
    const time = clock(elapsed);
    if (counter.textContent !== time) counter.textContent = time;
    if (!player.paused) frame = requestAnimationFrame(paint);
  }

  function render() {
    const { project, length } = track;
    host.innerHTML = `<span class="mini-art">${art(project.song, "thumb")}<span class="playing-bars" aria-hidden="true"><i></i><i></i><i></i></span></span>
      <span class="mini-title"><b>${esc(project.name)}</b><small>${esc(tones[project.settings.tone])}</small></span>
      <button class="round" data-toggle></button>
      <div class="mini-clock"><span></span><progress aria-label="Preview progress" max="${length}" value="0"></progress><span>${clock(length)}</span></div>
      <div class="mini-volume">
        <button class="round" data-volume aria-label="Volume" aria-controls="preview-volume" aria-expanded="false">${icon("Volume2",19)}</button>
        <label id="preview-volume">${icon("Volume2",18)}<input type="range" min="0" max="100" value="${Math.round(player.volume * 100)}" aria-label="Preview volume"></label>
      </div>
      <button class="btn primary" data-perform>${icon("Hand",17)}Play This</button>
      <button class="round" data-close aria-label="Close preview">${icon("X",19)}</button>`;
    position = host.querySelector("progress");
    counter = host.querySelector(".mini-clock span");
    toggle = host.querySelector("[data-toggle]");
    toggle.onclick = player.togglePause;
    host.querySelector("[data-close]").onclick = player.stop;
    host.querySelector("[data-perform]").onclick = () => {
      player.stop();
      play(project);
    };
    const volume = host.querySelector(".mini-volume");
    const button = volume.querySelector("button");
    const range = volume.querySelector("input");
    range.oninput = () => player.setVolume(range.valueAsNumber / 100);
    button.onclick = () => {
      const expand = button.getAttribute("aria-expanded") === "false";
      button.setAttribute("aria-expanded", expand);
      if (expand) range.focus();
    };
    volume.onfocusout = e => {
      if (!volume.contains(e.relatedTarget)) button.setAttribute("aria-expanded", "false");
    };
    volume.onkeydown = e => {
      if (e.key !== "Escape" || button.getAttribute("aria-expanded") !== "true") return;
      button.setAttribute("aria-expanded", "false");
      button.focus();
    };
    host.hidden = false;
    document.documentElement.setAttribute("data-preview-open", "");
  }

  function update(key) {
    cancelAnimationFrame(frame);
    if (pending && pending.key === key) {
      track = pending;
      pending = null;
      render();
    }
    if (!track) return;
    if (key !== track.key) {
      track = null;
      host.hidden = true;
      host.replaceChildren();
      document.documentElement.removeAttribute("data-preview-open");
      return;
    }
    const label = player.paused ? "Resume preview" : "Pause preview";
    if (toggle.getAttribute("aria-label") !== label) {
      host.classList.toggle("is-playing", !player.paused);
      toggle.setAttribute("aria-label", label);
      toggle.innerHTML = icon(player.paused ? "Play" : "Pause", 20);
    }
    paint();
  }

  async function preview(project, opts = {}) {
    const key = "preview:" + project.uid;
    const { song, settings } = project;
    const loop = !!opts.loop;
    // A Composer draft can keep its ID while its score or instrument changes.
    const signature = JSON.stringify([song, settings, loop, project.name]);
    if (track?.key === key && signature === track.signature && !opts.restart) {
      return player.togglePause();
    }
    const { steps } = arrange(song, settings);
    let length = 0;
    const starts = steps.map(step => {
      const at = length;
      length += step.durationMs / settings.rate / 1000;
      return at;
    });
    // play() first clears the previous owner and may asynchronously unlock
    // audio. Only its first real note should reveal the new mini player.
    const request = { key, project: structuredClone(project), signature, starts, length };
    pending = request;
    try {
      await player.play(key, steps, settings.tone, settings.rate, { loop, restart: true });
    } finally {
      if (pending === request) pending = null;
    }
  }

  return { preview, update, get project() { return track?.project ?? null; },
    get paused() { return !!track && player.paused; } };
}
