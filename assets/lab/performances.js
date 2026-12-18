import { templates } from "./catalog.js";
import { art } from "./components.js";
import { icon } from "./icons.js?v=studio-ui1";
import { arrange, customTemplate } from "./arrange.js";
import { drawPreview } from "./ghost.js";
import { chordText, escapeHTML as esc, initial, templateById, tones } from "./library.js";
import { speeds } from "./preferences.js";
import { makeProject } from "./projects.js";
import { listTakes, getTake } from "./take-store.js";

// A recording can outlive its template. Only offer playback of a score that
// still matches the session. Audio/video playback never depends on the score.
function recordingProject(take) {
  const s = take.session;
  if (!s || (s.free && !s.project)) return null;
  try {
    const song = s.project?.song ?? (s.songId === "custom" ? customTemplate(s.chords) : templateById(s.songId));
    if (!song || (!s.project && chordText(song) !== s.chords)) return null;
    const settings = { ...initial(song), ...(s.project?.settings ?? s.settings) };
    if (s.tone) settings.tone = s.tone;
    if (s.rhythm && speeds.includes(s.speed)) settings.rate = s.speed;
    if (!Object.hasOwn(tones, settings.tone) || !speeds.includes(settings.rate)) return null;
    arrange(song, settings);
    const guide = s.project?.guide || s.guideMode;
    return makeProject(song, settings, {
      name: take.title, uid: "take-" + take.id, parentId: s.project?.uid,
      guide: ["free","assisted"].includes(guide) ? guide : "guided",
      theme: take.mode === "camera" ? "camera" : s.project?.theme
    });
  } catch { return null; }
}

function duration(ms) {
  const seconds = Math.round(ms / 1000);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2,"0");
}

function originalPreview({ project, steps }) {
  const length = steps.reduce((sum,step) => sum + step.durationMs, 0) / project.settings.rate;
  return `<button class="performance-demo" data-act="preview" aria-pressed="false">
    ${art(project.song)}
    <span class="performance-pose"><canvas role="img"></canvas><b></b></span>
    <span class="performance-controls"><span></span><small>${duration(length)}</small></span>
    <span class="performance-strip" aria-hidden="true">${steps.map(step => `<i style="flex:${step.beats}"></i>`).join("")}</span>
  </button>`;
}

function recordingPreview(take) {
  const audio = take.mode === "audio", tag = audio ? "audio" : "video";
  return `<div class="performance-media ${audio ? "sound" : take.aspect === "9:16" ? "portrait" : ""}">
    ${audio ? icon("AudioLines",44) : ""}
    <${tag} controls playsinline preload="metadata" aria-label="Play recording of ${esc(take.title)}"></${tag}>
    <a href="#take/${encodeURIComponent(take.id)}" hidden>Open recording</a>
  </div>`;
}

function card(item, index, ctx, favorites) {
  const { project:p, take:t } = item;
  const title = esc(t?.title ?? p.name);
  const saved = t ? favorites.includes(t.id) : ctx.saved(p);
  const details = p ? [tones[p.settings.tone],ctx.mood(p.song),p.song.difficulty] :
    [tones[t.session?.tone], t.session?.free && "Free Play", t.mode === "audio" ? "Audio" : t.aspect];
  return `<article class="performance" data-clip="${index}">
    ${t ? recordingPreview(t) : originalPreview(item)}
    <div class="performance-title">
      <div><small>${t ? "You · Private recording" : "GestureLab · Interactive demo"}</small>
      <h3>${t ? `<a href="#take/${encodeURIComponent(t.id)}">${title}</a>` : title}</h3></div>
      ${t && t.durationMs ? `<small>${duration(t.durationMs)}</small>` : ""}
    </div>
    <p>${esc(details.filter(Boolean).join(" · "))}</p>
    <div class="performance-actions">
      ${p ? `<button class="btn primary" data-act="play">${icon("Hand",17)}Play This</button>
        <button class="btn" data-act="remix">${icon("Remix",16)}Remix</button>` :
        t.session?.free ? '<button class="btn primary" data-act="free">Open Free Play</button>' :
        `<a class="btn" href="#take/${encodeURIComponent(t.id)}">Open recording</a>`}
      <button data-act="save" aria-pressed="${saved}">${icon("Bookmark",18)}<span data-save-label>${saved ? "Saved" : "Save"}</span></button>
      <button data-act="share" aria-label="${t && !navigator.canShare ? "Export" : "Share"} ${title}" title="${t ? "Share or export recording" : "Share arrangement"}">${icon(t && !navigator.canShare ? "Download" : "Share2",19)}</button>
    </div>
  </article>`;
}

async function shareTake(take, ctx) {
  try {
    const row = await getTake(take.id);
    if (ctx.signal.aborted) return;
    if (!row?.blob?.size) throw Error();
    const type = (row.mime || row.blob.type).split(";")[0];
    const ext = {"audio/mp4":"m4a","video/mp4":"mp4","audio/wav":"wav","audio/ogg":"ogg"}[type] || "webm";
    const name = row.title.replace(/[\/\\:*?"<>|\x00-\x1f]/g, "_") + "." + ext;
    const file = new File([row.blob], name, {type});
    if (navigator.share && navigator.canShare?.({files:[file]})) {
      await navigator.share({files:[file], title:row.title});
    } else {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }
  } catch (error) {
    if (!ctx.signal.aborted && error.name !== "AbortError") ctx.notify("Open the recording to export the file.");
  }
}

export function mountPerformances(host, ctx, recentOnly=false) {
  const { signal, player, mini } = ctx;
  const key = ctx.storageKey + ".favoriteTakes";
  function favorites() {
    const value = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(value) || value.some(id => typeof id !== "string")) throw Error();
    return value;
  }
  function saveTake(id, button) {
    try {
      const ids = new Set(favorites());
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
      localStorage.setItem(key, JSON.stringify([...ids]));
      button.setAttribute("aria-pressed",ids.has(id));
      button.querySelector("[data-save-label]").textContent = ids.has(id) ? "Saved" : "Save";
      ctx.notify(ids.has(id) ? "Added to Saved." : "Removed from Saved.");
    } catch { ctx.notify("Couldn’t update Saved. Check your browser storage."); }
  }

  const clips = recentOnly?[]:templates.map(song => {
    const project = ctx.template(song);
    return {project, steps:arrange(song, project.settings).steps};
  });
  host.innerHTML = recentOnly?'<div id="my-performances"></div>':`<div id="my-performances"></div>
    <section class="performance-section">
      <div class="section-head"><h2>GestureLab Originals</h2></div>
      <div class="performance-feed">${clips.map((item,i) => card(item,i,ctx)).join("")}</div>
    </section>`;
  const mine = host.querySelector("#my-performances");
  function pauseRecordings(except) {
    for (const media of mine.querySelectorAll("video,audio")) if (media !== except && !media.paused) media.pause();
  }
  function update() {
    if (player.active && !player.paused) pauseRecordings();
    for (const demo of host.querySelectorAll(".performance-demo")) {
      const { project, steps } = clips[demo.closest("article").dataset.clip];
      const selected = mini.project?.uid === project.uid;
      const active = selected && !mini.paused;
      const step = steps[selected ? player.current : 0] || steps[0];
      const state = [active,selected,step.index].join("-");
      if (demo.dataset.state === state) continue;
      demo.dataset.state = state;
      const label = active ? "Pause" : "Preview";
      demo.setAttribute("aria-pressed",active);
      demo.setAttribute("aria-label",label + " " + project.name);
      demo.querySelector(".performance-controls span").innerHTML = icon(active ? "Pause" : "Play",17) + label;
      demo.querySelector("b").textContent = step.colour?.label || step.chord;
      drawPreview(demo.querySelector("canvas"),step,null,"next");
      demo.querySelectorAll("i").forEach((bar,i) => bar.classList.toggle("elapsed",selected && i <= step.index));
    }
  }
  document.addEventListener("gml-preview",update,{signal});
  update();

  // Avoid opening large blobs for every performance in a long library.
  async function load(media) {
    try {
      const {take} = clips[media.closest("article").dataset.clip];
      const row = await getTake(take.id);
      if (signal.aborted) return;
      if (!row?.blob?.size) throw Error();
      media.onerror = () => { media.nextElementSibling.hidden = false; };
      media.src = URL.createObjectURL(row.blob);
    } catch {
      if (!signal.aborted) media.nextElementSibling.hidden = false;
    }
  }
  const observer = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      observer.unobserve(entry.target);
      load(entry.target);
    }
  }, {rootMargin:"200px"}) : null;
  mine.addEventListener("play",e => {
    pauseRecordings(e.target);
    player.stop();
  },{capture:true,signal});
  signal.addEventListener("abort",() => {
    observer?.disconnect();
    for (const media of mine.querySelectorAll("video,audio")) {
      media.onerror = null;
      media.pause();
      if (media.src) URL.revokeObjectURL(media.src);
      media.removeAttribute("src");
      media.load();
    }
  },{once:true});

  listTakes().then(rows => {
    if (signal.aborted) return;
    const saved = rows.filter(t => t.complete && t.status === "saved").slice(0,recentOnly?3:rows.length);
    if (!saved.length) return;
    let ids = [];
    try { ids = favorites(); } catch { /* Keep recordings accessible. */ }
    mine.innerHTML = `<section class="performance-section">
      <div class="section-head"><h2>${recentOnly?"Made with GestureLab":"Your Recordings"}</h2><a class="link" href="#studio/recordings">My Studio</a></div>
      <div class="performance-feed">${saved.map(take => {
        const item = {take,project:recordingProject(take)};
        return card(item,clips.push(item)-1,ctx,ids);
      }).join("")}</div>
    </section>`;
    for (const media of mine.querySelectorAll("video,audio")) observer ? observer.observe(media) : load(media);
  }).catch(() => {
    if (!signal.aborted && !recentOnly) mine.innerHTML = '<p class="muted">Local recordings are unavailable in this browser.</p>';
  });

  host.addEventListener("click",e => {
    const button = e.target.closest("[data-act]");
    if (!button) return;
    const { project, take } = clips[button.closest("article").dataset.clip];
    switch (button.dataset.act) {
      case "preview": pauseRecordings(); ctx.preview(project); break;
      case "play":
        if (take?.session?.free) ctx.repeatSession(take.session);
        else ctx.play(project);
        break;
      case "free": ctx.go("create/free"); break;
      case "remix": ctx.remix(project); break;
      case "save": take ? saveTake(take.id,button) : ctx.save(project,button); break;
      case "share": take ? shareTake(take,ctx) : ctx.share(project); break;
    }
  },{signal});
}
