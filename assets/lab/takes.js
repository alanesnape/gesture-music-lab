import { icon } from "./icons.js";
import { escapeHTML as esc } from "./library.js";
import { createDraft, finishDraft, getTake, listTakes, updateTake, deleteTake } from "./take-store.js";
import { canEdit, decodeAudio, renderEdit } from "./trim.js";

export { createDraft, appendChunk, finishDraft, getTake, listTakes, deleteTake } from "./take-store.js";

const rhythm = t => t.rhythm===true || t.session?.rhythm===true;
const modeLabel = t => rhythm(t) ? "Rhythm game" : t.mode === "camera" ? "Camera video" : t.mode === "starfield" ? "Starfield video" : "Audio";
const typeOf = take => String(take.mime || take.mimeType || take.blob?.type || "").split(";")[0];
const suffix = t => ({"audio/mp4":"m4a","video/mp4":"mp4","audio/wav":"wav","audio/ogg":"ogg"})[typeOf(t)] || "webm";
const filename = t => (t.title || "Recording").replace(/[\/\\:*?"<>|\x00-\x1f]/g, "_") + "." + suffix(t);
const prettyDate = t => new Date(t.createdAt).toLocaleString("en",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
const back = '<a class="link" href="#studio">' + icon("ChevronLeft",18) + 'My Studio</a>';
const savedText = "Saved privately in this browser";
const draftText = "Draft in this browser";
const size = bytes => bytes < 1048576 ? Math.max(1,Math.round(bytes/1024)) + " KB" : (bytes/1048576).toFixed(1) + " MB";
function time(seconds, fine=false) {
  const d = Math.max(0,Math.round((seconds || 0)*10));
  return Math.floor(d/600)+":"+String(Math.floor(d/10)%60).padStart(2,"0")+(fine?"."+d%10:"");
}
function summary(t) {
  return [modeLabel(t),t.mode!=="audio" && t.aspect,t.durationMs>0 && time(t.durationMs/1000,true),
    suffix(t).toUpperCase(),size(t.bytes || t.blob?.size)].filter(Boolean).join(" · ");
}

function scope(parent) {
  const control = new AbortController();
  const dispose = () => control.abort();
  if (parent?.aborted) dispose();
  else parent?.addEventListener("abort",dispose,{once:true,signal:control.signal});
  return {signal:control.signal, dispose};
}

export function mountTakes(host, {signal:parent} = {}) {
  const {signal, dispose} = scope(parent);
  const placeholder = document.getElementById("arrangement-empty");
  let pending = 0;
  async function refresh() {
    const serial = ++pending;
    try {
      const all = await listTakes();
      if (signal.aborted || serial!==pending || !host.isConnected) return;
      if (placeholder) placeholder.hidden = all.length>0;
      host.innerHTML = ["saved","draft"].map(status=>{
        const items = all.filter(t=>t.status===status);
        if (!items.length) return "";
        return `<section class="tk-list">
          <div class="section-head"><h2>${status==="saved"?"Recordings":"Recording Drafts"}</h2></div>
          <div class="rows">${items.map(t=>`<a class="row" href="#take/${encodeURIComponent(t.id)}">
            <span class="tk-mark" aria-hidden="true">${icon(rhythm(t)?"Keyboard":t.mode==="audio"?"AudioLines":t.mode==="starfield"?"Sparkles":"Play",24)}</span>
            <span class="tk-copy"><b>${esc(t.title)}</b><small>${esc(summary(t))}</small></span>
            <small class="tk-date">${prettyDate(t)}</small>${icon("ChevronRight",18)}
          </a>`).join("")}</div>
        </section>`;
      }).join("");
    } catch {
      if (!signal.aborted) host.innerHTML = '<p class="tk-warning">Recording storage is unavailable. Allow this site to save data to open your recordings.</p>';
    }
  }
  window.addEventListener("gesturelab:takes",refresh,{signal});
  window.addEventListener("focus",refresh,{signal});
  refresh();
  return dispose;
}

function missing(host, text) {
  host.innerHTML = `<div class="back">${back}</div><h1>Recording unavailable</h1><p class="tk-warning">${esc(text)}</p>`;
}

export function mountTake(host,id,options={}) {
  const {signal,dispose} = scope(options.signal);
  host.innerHTML = '<p role="status">Opening recording…</p>';
  getTake(id).then(take=>{
    if (signal.aborted) return;
    if (!take?.blob?.size) missing(host, "This recording isn’t stored in this browser.");
    else show(host,take,options,signal,true);
  }).catch(()=>{
    if (!signal.aborted) missing(host, "Couldn’t read this recording. Check your browser’s site storage settings.");
  });
  return dispose;
}

export function mountUnsaved(host,take,options={}) {
  const {signal,dispose} = scope(options.signal);
  if (!signal.aborted) show(host,take,options,signal,false);
  return dispose;
}

function shareable(t) {
  if (!navigator.share || !navigator.canShare) return false;
  try {
    const file = new File([t.blob],filename(t),{type:typeOf(t)});
    return navigator.canShare({files:[file]}) && file;
  } catch { return false; }
}

// Only real samples are drawn. Native controls remain usable if decoding this
// container fails or if the recording is too long to decode safely in memory.
async function waveform(host, t, media, signal) {
  if (!t.durationMs || t.durationMs>300000) return;
  try {
    const decoded = await decodeAudio(t.blob);
    if (signal.aborted) return;
    const audio = decoded.getChannelData(0);
    const canvas = host.querySelector(".tk-wave");
    canvas.width = 1200; canvas.height = 260;
    const ctx = canvas.getContext("2d");
    const n=200, step=audio.length/n;
    const peaks = [];
    for (let j=0;j<n;j++) {
      let peak=0;
      for (let i=Math.floor(j*step);i<Math.floor((j+1)*step);i++) peak=Math.max(peak,Math.abs(audio[i]));
      peaks.push(peak);
    }
    const scale = 120/Math.max(.001,...peaks);
    function paint() {
      ctx.clearRect(0,0,1200,260);
      const at = media.currentTime / decoded.duration;
      for (let j=0;j<n;j++) {
        const h = Math.max(1,peaks[j]*scale);
        ctx.fillStyle = j/n<at ? "#69c4ff" : "#eff4ff";
        ctx.fillRect(j*6,130-h,3.5,h*2);
      }
    }
    host.querySelector(".tk-audio-icon").hidden = true;
    canvas.hidden = false;
    paint();
    media.addEventListener("timeupdate",paint,{signal});
  } catch { /* The player exposes its own error state for unreadable files. */ }
}

function moviePlayer() {
  return `<div class="tk-screen">
    <video controls preload="auto" playsinline aria-label="Recording preview"></video>
    <button type="button" id="take-cover" tabindex="-1" aria-label="Play video">${icon("Play",29)}</button>
    </div>
    <div class="tk-transport" role="group" aria-label="Video playback">
      <button type="button" id="take-play" aria-label="Play video">${icon("Play",20)}</button>
      <input id="take-seek" type="range" aria-label="Video position" value="0" min="0" max="1" step="0.01">
      <span id="take-time">0:00 / 0:00</span>
      <button type="button" id="take-mute" aria-label="Mute video" aria-pressed="false">${icon("Volume2",19)}</button>
      <button type="button" id="take-full" aria-label="Fullscreen" hidden><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" fill="none" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg></button>
    </div>`;
}

// Embedded browsers can hide the native playback controls completely. Keep
// an explicit transport below the picture even while the movie is playing.
function installMovie(host,t,media,signal,warn){
  const $=s=>host.querySelector(s);
  const panel=$(".tk-preview"), play=$("#take-play"), cover=$("#take-cover");
  const seek=$("#take-seek"), clock=$("#take-time"), mute=$("#take-mute"), expand=$("#take-full");
  const duration=()=> Number.isFinite(media.duration)&&media.duration>0 ? media.duration : t.durationMs/1000 || 0;
  function position(){
    const end=duration(), current=media.currentTime;
    cover.hidden=!media.paused || current>0 || Boolean(media.error);
    seek.max=String(end||1);
    seek.value=String(media.ended?end:current);
    clock.textContent=time(current)+" / "+time(end);
    seek.setAttribute("aria-valuetext",time(current,true)+" of "+time(end,true));
  }
  function status(){
    const active=!media.paused&&!media.ended;
    const title=active?"Pause video":media.ended?"Replay video":"Play video";
    play.innerHTML=icon(active?"Pause":media.ended?"RotateCcw":"Play",20);
    play.title=title;
    play.setAttribute("aria-label",title);
    if(media.error)for(const control of [play,seek,mute,expand])control.disabled=true;
    cover.setAttribute("aria-label",title);
    position();
  }
  async function toggle(){
    if(media.error || play.disabled)return;
    if(!media.paused && !media.ended){ media.pause();return; }
    try{
      if(media.ended)media.currentTime=0;
      await media.play();
    }catch(e){
      if(signal.aborted || e.name==="AbortError")return;
      warn("This video couldn’t play here. Choose Export to open the recording in another player.");
      status();
    }
  }
  media.controls=false;
  play.onclick=cover.onclick=media.onclick=toggle;
  seek.oninput=()=>{
    if(media.readyState<1 || !duration())return;
    try{media.currentTime=Number(seek.value);position();}
    catch{warn("This browser can’t seek in this video. Export the file to play it on your device.");}
  };
  mute.onclick=()=>{
    media.muted=!media.muted;
    mute.setAttribute("aria-pressed",String(media.muted));
    mute.title=media.muted?"Unmute video":"Mute video";
  };
  if((document.fullscreenEnabled&&panel.requestFullscreen)||media.webkitEnterFullscreen){
    expand.hidden=false;
    expand.onclick=async()=>{
      try{
        if(document.fullscreenElement===panel) await document.exitFullscreen();
        else if(document.fullscreenEnabled&&panel.requestFullscreen)await panel.requestFullscreen();
        else media.webkitEnterFullscreen();
      }catch{warn("Fullscreen isn’t available. You can keep watching here.");}
    };
    document.addEventListener("fullscreenchange",()=>{
      expand.setAttribute("aria-label",document.fullscreenElement===panel?"Exit fullscreen":"Fullscreen");
    },{signal});
  }
  for(const evt of ["playing","play","pause","ended","error"])media.addEventListener(evt,status,{signal});
  for(const evt of ["timeupdate","loadedmetadata","durationchange","seeked"])media.addEventListener(evt,position,{signal});
  media.addEventListener("loadeddata",()=>{
    if(!media.videoWidth)warn("The browser only loaded the sound. Export this recording to try another video player.");
  },{once:true,signal});
  status();
}

function show(host,t,options,signal,stored) {
  const audio = t.mode==="audio";
  const sharing = shareable(t);
  const tag = audio?"audio":"video";
  const isSaved = t.status==="saved";
  const hasEdit = stored && canEdit(t);
  const stars = t.mode==="starfield" && !rhythm(t);
  const alerts = [
    !stored && "Storage is unavailable. Export this recording before leaving or it may be lost.",
    t.silent && "No sound was detected. Check the instrument and microphone levels before another take.",
    t.interrupted && "Recording ended early. The recovered file may be incomplete."
  ].filter(Boolean).map(s=>`<p class="tk-warning">${s}</p>`).join("");
  document.title = t.title + " · Gesture Music Lab";
  host.innerHTML = `<section class="tk-review">
    <div class="back">${back}</div>
    <div class="tk-heading"><h1>${esc(t.title)}</h1>
      ${stored?`<button class="round" id="take-rename" aria-label="Rename recording">${icon("Pencil",18)}</button>`:""}
    </div>
    <p class="tk-detail">${esc(summary(t))}</p>
    <div class="tk-layout">
      <div class="tk-media">
        <div class="tk-preview">
          ${audio?`<span class="tk-audio-icon">${icon("AudioLines",80)}</span><canvas class="tk-wave" hidden aria-label="Recording waveform"></canvas>
          <audio controls preload="auto" aria-label="Recording preview"></audio>`:moviePlayer()}
        </div>
        <p class="tk-warning" id="take-error" role="alert" hidden></p>
        ${stars?`<div class="tk-origin">This video shows the stars. No camera picture was recorded.
          ${options.onRetake && t.session?'<button type="button" class="link" id="take-camera">Retake with camera</button>':""}</div>`:""}
      </div>
      <div class="tk-info">
        <div class="tk-state" role="status">${stored?(isSaved?savedText:draftText):"Temporary preview"}</div>
        ${alerts}
        <div class="tk-commands">
          ${stored && !isSaved?`<button class="btn primary" id="take-save">${icon("Save",18)}Save to My Studio</button>`:""}
          <a class="btn ${stored&&!isSaved?"":"primary"}" id="take-export">${icon("Download",18)}Export</a>
          ${sharing?`<button class="btn" id="take-share">${icon("Share2",18)}Share</button>`:""}
          ${hasEdit?`<button class="btn" id="take-trim" aria-expanded="false" aria-controls="take-edit" hidden>${icon("SlidersHorizontal",18)}Trim &amp; Adjust</button>`:""}
          ${options.onRetake && t.session?`<button class="btn" id="take-retake">${icon("RotateCcw",18)}Retake</button>`:""}
        </div>
        <div class="tk-foot"><a class="link" href="#home">Back to Home</a>
          ${stored?'<button class="link danger" id="take-delete">Delete</button>':""}</div>
      </div>
    </div>
    <div id="take-edit" hidden></div><dialog aria-labelledby="take-dialog-title"></dialog>
  </section>`;
  const $ = selector => host.querySelector(selector);
  const media = $(tag);
  const warn = message => {
    $("#take-error").hidden=false;
    $("#take-error").textContent=message;
  };
  const url = URL.createObjectURL(t.blob);
  const dialog = $("dialog");
  const file = $("#take-export");
  file.href = url;
  file.download = filename(t);
  signal.addEventListener("abort",()=>{
    if (dialog.open) dialog.close();
    media.pause();
    media.removeAttribute("src");
    media.load();
    URL.revokeObjectURL(url);
  },{once:true});
  media.onerror = () => {
    if (signal.aborted) return;
    warn("This file couldn’t play here. You can still export it to your device.");
    if ($("#take-trim")) $("#take-trim").hidden=true;
  };
  // The recorder's wall clock includes any delay before its first encoded
  // frame. Prefer the duration the player actually found in the file.
  const refreshDuration=()=>{
    if(!Number.isFinite(media.duration) || media.duration<=0)return;
    $(".tk-detail").textContent=summary({...t,durationMs:media.duration*1000});
  };
  media.addEventListener("durationchange",refreshDuration,{signal});
  media.addEventListener("loadedmetadata",refreshDuration,{signal});
  media.addEventListener("loadeddata",()=>{
    const actual=media.duration*1000;
    if(Number.isFinite(actual) && actual>0 && t.durationMs-actual>Math.max(1200,t.durationMs*.1)){
      warn("Playback is shorter than the recording timer. Check the beginning and end before leaving.");
    }
  },{signal,once:true});
  if (!audio) installMovie(host,t,media,signal,warn);
  if (hasEdit) installEditor(host,t,media,signal,warn);
  media.src = url;
  if (audio) waveform(host,t,media,signal);
  if (sharing) $("#take-share").onclick = async () => {
    try { await navigator.share({files:[shareable(t)],title:t.title}); }
    catch (error) {
      if (error.name!=="AbortError" && !signal.aborted) warn("Sharing isn’t available here. Export the file to share it from your device.");
    }
  };
  if ($("#take-retake")) $("#take-retake").onclick = ()=>{
    media.pause();
    options.onRetake(t.session);
  };
  if ($("#take-camera")) $("#take-camera").onclick = ()=>{
    media.pause();
    options.onRetake({...t.session,record:{...t.session.record,mode:"camera"}});
  };
  if (!stored) return;
  if ($("#take-save")) $("#take-save").onclick = async e=>{
    const button = e.currentTarget;
    button.disabled=true;
    try {
      await updateTake(t.id,{saved:true});
      if (signal.aborted) return;
      $(".tk-state").textContent=savedText;
      button.remove();
      file.classList.add("primary");
      options.notify?.("Saved to My Studio on this device.");
    } catch {
      button.disabled=false;
      if (!signal.aborted) warn("Couldn’t save this recording. Export a copy before leaving.");
    }
  };
  function manage(deleting) {
    media.pause();
    dialog.innerHTML = `<form><h2 id="take-dialog-title">${deleting?"Delete this recording?":"Rename recording"}</h2>
      ${deleting?"<p>This removes the file from this browser. You can’t undo this action.</p>":
        '<label>Recording name<input name="title" required maxlength="100" autocomplete="off"></label>'}
      <div class="actions"><button type="button" class="btn">Cancel</button>
      <button class="btn ${deleting?"destructive":"primary"}" type="submit">${deleting?"Delete Recording":"Rename"}</button></div></form>`;
    const form = dialog.querySelector("form");
    const input = form.elements.namedItem("title");
    form.querySelector('[type="button"]').onclick=()=>dialog.close();
    form.onsubmit = async event=>{
      event.preventDefault();
      if (!deleting && !input.value.trim()) { input.focus(); return; }
      form.querySelector('[type="submit"]').disabled=true;
      try {
        if (deleting) await deleteTake(t.id);
        else await updateTake(t.id,{title:input.value});
        if (signal.aborted) return;
        dialog.close();
        if (deleting) {
          location.hash="studio";
          options.notify?.("Recording deleted.");
        } else {
          t.title = input.value.trim();
          $("h1").textContent=t.title;
          file.download=filename(t);
          document.title=t.title+" · Gesture Music Lab";
        }
      } catch {
        if (!signal.aborted) { dialog.close(); warn("Couldn’t update this recording. Check the available storage."); }
      }
    };
    dialog.showModal();
    if (input) { input.value=t.title; input.select(); }
  }
  $("#take-rename").onclick=()=>manage(false);
  $("#take-delete").onclick=()=>manage(true);
}

function installEditor(host,t,media,signal,warn) {
  const $ = s => host.querySelector(s);
  const box = $("#take-edit"), toggle = $("#take-trim");
  let duration, selectionEnd, task, monitor, previewGain, frame;
  function resetGain() {
    if (previewGain) previewGain.gain.value = 1;
  }
  async function monitorSelection(level) {
    if (!monitor) {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      monitor = new Context();
      previewGain = monitor.createGain();
      monitor.createMediaElementSource(media).connect(previewGain).connect(monitor.destination);
    }
    previewGain.gain.value = level;
    if (monitor.state === "suspended") await monitor.resume();
  }
  const validDuration = () => Number.isFinite(media.duration) && media.duration > 0 ? media.duration : t.durationMs/1000;
  media.addEventListener("loadeddata",()=>{
    if (validDuration()>=.25) toggle.hidden=false;
  },{signal});
  const stopPreview = () => {
    cancelAnimationFrame(frame);
    resetGain();
    selectionEnd = null;
    if ($("#take-preview")) $("#take-preview").textContent = "Preview Selection";
  };
  media.addEventListener("pause",stopPreview,{signal});
  media.addEventListener("timeupdate",()=>{
    if (selectionEnd && media.currentTime>=selectionEnd) { media.pause(); stopPreview(); }
  },{signal});
  signal.addEventListener("abort",()=>{
    task?.abort();
    cancelAnimationFrame(frame);
    if (monitor) void monitor.close().catch(()=>{});
  },{once:true});
  toggle.onclick = ()=>{
    box.hidden = !box.hidden;
    toggle.setAttribute("aria-expanded",String(!box.hidden));
    media.pause();
    stopPreview();
    if (box.hidden) return;
    duration = validDuration();
    const ticks = Math.round(duration*10);
    box.innerHTML = `<div class="tk-edit-header"><h2>Trim &amp; Adjust</h2>
      <span class="muted">A new copy keeps your original intact.</span></div>
      <div class="tk-ranges">
      ${[["in","Start",0,0,ticks-2],["out","End",ticks,2,ticks],["gain","Volume",100,10,150]].map(
        ([id,label,value,min,max]) => `<label>${label}<output for="take-${id}"></output>
          <input id="take-${id}" type="range" min="${min}" max="${max}" value="${value}" step="1"></label>`).join("")}
      </div>
      <div class="actions"><button class="btn" id="take-preview">Preview Selection</button>
        <button class="btn primary" id="take-copy">Save Edited Copy</button>
        <button class="link" id="take-cancel" hidden>Cancel</button>
        <span role="status" class="muted"></span></div>`;
    const start = $("#take-in"), end = $("#take-out"), gain = $("#take-gain");
    const preview = $("#take-preview"), copy = $("#take-copy"), cancel = $("#take-cancel");
    const status = $("#take-edit [role=status]");
    const value = input => Number(input.value);
    function update(changed) {
      if (changed) { media.pause(); stopPreview(); }
      if (value(end)-value(start)<2) {
        if (changed===start) end.value=value(start)+2;
        else start.value=value(end)-2;
      }
      for (const input of [start,end,gain]) {
        const label = input===gain ? value(input)+"%" : time(value(input)/10,true);
        input.previousElementSibling.textContent=label;
        input.setAttribute("aria-valuetext",label);
      }
      status.textContent = "Length "+time((value(end)-value(start))/10,true);
      if (changed===start || changed===end) media.currentTime=Math.min(duration,value(changed)/10);
    }
    for (const input of [start,end,gain]) input.oninput=()=>update(input);
    update();
    preview.onclick = async ()=>{
      if (selectionEnd) { media.pause(); stopPreview(); return; }
      media.currentTime=value(start)/10;
      selectionEnd=value(end)/10;
      preview.textContent="Stop Preview";
      try {
        await monitorSelection(value(gain)/100);
        if (signal.aborted || !selectionEnd) return;
        await media.play();
        function follow() {
          if (!selectionEnd || signal.aborted) return;
          if (media.currentTime>=selectionEnd) { media.pause(); stopPreview(); }
          else frame=requestAnimationFrame(follow);
        }
        follow();
      } catch {
        stopPreview();
        if (!signal.aborted) warn("Can’t play this selection in your browser.");
      }
    };
    cancel.onclick = ()=>task?.abort();
    copy.onclick = async ()=>{
      media.pause();
      stopPreview();
      task = new AbortController();
      const controls = host.querySelectorAll(".tk-review button:not(#take-cancel),.tk-ranges input,#take-seek");
      for (const control of controls) control.disabled=true;
      cancel.hidden=false;
      status.textContent="Preparing edit…";
      let newId;
      try {
        const edit = await renderEdit(t,{
          signal:task.signal, start:value(start)/10, end:value(end)===ticks?duration:value(end)/10,
          gain:value(gain)/100,
          progress:portion=>{ status.textContent="Making a copy · "+Math.floor(portion*100)+"%"; }
        });
        if (task.signal.aborted || signal.aborted) return;
        newId = await createDraft({title:t.title.slice(0,92)+" · Edit",createdAt:Date.now(),
          mode:t.mode, aspect:t.aspect, session:t.session});
        await finishDraft(newId,edit);
        await updateTake(newId,{saved:true});
        if (!signal.aborted) location.hash="take/"+newId;
      } catch (error) {
        if (newId) await deleteTake(newId).catch(()=>{});
        if (signal.aborted) return;
        status.textContent=task.signal.aborted?"Edit cancelled.":"Couldn’t create this copy. Your original is unchanged.";
      } finally {
        if (!signal.aborted) {
          for (const control of controls) control.disabled=false;
          cancel.hidden=true;
        }
      }
    };
    box.scrollIntoView({block:"nearest"});
  };
}
