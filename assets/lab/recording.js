// One control surface per mounted stage. No camera or microphone is requested
// on mount, on retake, or when changing the output format.
import { startCapture, captureSupport } from "./capture.js";
import { makeStarfield } from "./recording-stars.js?v=next1";
import { createDraft, appendChunk, finishDraft, deleteTake } from "./take-store.js";
import { icon } from "./icons.js";

const modes = {starfield:"Starfield video", camera:"Camera video", audio:"Audio only"};
const ratios = ["16:9","9:16","1:1"];
const clock = ms => [Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,"0")).join(":");
const select = (id,label,items) => `<label class="gs-select"><select id="${id}" aria-label="${label}">${items.map(([key,text])=>`<option value="${key}">${text}</option>`).join("")}</select></label>`;
const level = (id,name) => `<label class="mix-line"><span>${name}</span>
  <input id="${id}" type="range" min="0" max="150" value="100" step="1"><output for="${id}">100%</output>
  <meter min="0" max="1" value="0" aria-label="${name} level"></meter></label>`;

export function mountRecording({ station, instrument, guide, signal }, { title, session, restore, onResult, notify }) {
  const $ = s=>station.querySelector(s);
  const host = $("#capture-slot");
  const panel=$("#stage-record-settings");
  const formats = Object.entries(modes).filter(([m])=>captureSupport(m));
  if (!formats.length) {
    host.innerHTML = '<p class="rec-info">This browser can play music but does not support recording here. Try a current browser on HTTPS or localhost.</p>';
    return;
  }
  host.innerHTML = `
    <div class="rec-bar">
      <button type="button" id="rec-toggle"><i aria-hidden="true"></i><b>Record</b><time hidden>00:00</time></button>
      <div class="rec-options">${select("rec-format","Record as",formats)}
        ${select("rec-aspect","Video aspect ratio",ratios.map(r=>[r,r]))}</div>
      <div class="rec-input">
        <button type="button" id="rec-mic" aria-pressed="false">${icon("Mic2",17)}<span>Mic off</span></button>
        <button type="button" id="rec-mix" aria-expanded="false" aria-controls="rec-levels">${icon("SlidersHorizontal",17)}Mix</button>
      </div>
    </div>
    <div id="rec-levels" hidden>${level("rec-music","Instrument")}${level("rec-voice","Voice")}</div>
    <p id="rec-help" class="rec-info" role="status"></p>
    <button id="rec-use-camera" type="button" hidden>Use camera video</button>`;
  if(panel){
    panel.replaceChildren(...host.querySelectorAll(".rec-options,.rec-input,#rec-levels,#rec-use-camera,#rec-help"));
    panel.insertAdjacentHTML("beforeend",'<label class="include-beats"><input type="checkbox" id="include-beats"> Include beat timing in video</label>');
  }
  const beats=$("#include-beats");
  const format = $("#rec-format"), aspect = $("#rec-aspect"), mic = $("#rec-mic"), mix = $("#rec-mix");
  const button = $("#rec-toggle"), message = $("#rec-help"), time = button.querySelector("time");
  const music = $("#rec-music"), voice = $("#rec-voice"), video = $("#webcam");
  const chooseCamera = $("#rec-use-camera"), stage = $("#stage");
  const cameraAvailable = formats.some(([m])=>m==="camera");
  const views = [...station.querySelectorAll("button[data-mode]")];
  const toggles = [$("#cameraToggle"),$("#audioToggle"),$("#sessionToggle"),beats,...views].filter(Boolean);
  let status = "idle", includeVoice = false, task = null, controller = null;
  let draftWarning = false;
  if (formats.some(([m])=>m===restore?.mode)) format.value = restore.mode;
  if (ratios.includes(restore?.aspect)) aspect.value = restore.aspect;
  if (Number.isFinite(restore?.musicGain)) music.value = Math.round(restore.musicGain*100);
  if (Number.isFinite(restore?.vocalGain)) voice.value = Math.round(restore.vocalGain*100);
  // A reused stage can still have the previous take’s monitor selected.
  // Reset it to the requested output without asking for camera permissions.
  function alignMonitor() {
    if (format.value !== "audio") station.querySelector('button[data-mode="'+format.value+'"]')?.click();
  }
  if(restore?.mode)alignMonitor();
  const levels = ()=>({musicGain:Number(music.value)/100, vocalGain:Number(voice.value)/100});
  const locked = ()=>status !== "idle";
  const readGuide = ()=>guide.mode==="guided" ? guide.snapshot?.() : null;
  function hint() {
    const camera = format.value === "camera", live = stage.dataset.camera === "live";
    if(beats)beats.parentElement.hidden=format.value!=="starfield"||guide.mode!=="guided";
    chooseCamera.hidden = locked() || !cameraAvailable || camera || (!live && stage.dataset.mode!=="camera");
    if (locked()) return;
    const info = camera ? (live ? "Your camera picture will appear in the video without guides." :
      "Enable the camera on stage. Press Record camera when you see your picture.") :
      format.value === "audio" ? "Sound only. This recording won’t include a video." :
      guide.mode==="guided" && beats?.checked ? "The stars show your music and the beat guide. No camera picture is saved." :
      "Your chords will appear over the stars. No camera picture is saved.";
    message.textContent = info + (includeVoice ? " Allow the microphone when you record." : "");
    button.querySelector("b").textContent = camera ? "Record camera" : format.value==="audio" ? "Record audio" : "Record stars";
    message.classList.remove("rec-error");
  }
  // Read the sounding chord only. The practice cursor and the next suggested
  // pose can be different from what the musician actually played.
  const sounding = $("#chordDisplay"), classes = $("#chordClasses"), pads = $("#gsPads");
  function playedChord(){
    const name = sounding.textContent.split(" (")[0];
    if (!name || name==="—" || !Number(music.value)) return null;
    const pad=pads.querySelector("button.gs-hearing");
    if(pad?.title && pad.textContent===name){
      const [label,...tones]=pad.title.split(" · ");
      return {name:label,tones};
    }
    return {name,tones:classes.textContent.split(" · ").filter(n=>n && n!=="—")};
  }
  function showLevels() {
    for (const input of [music,voice]) input.nextElementSibling.value = input.value+"%";
    voice.disabled = !includeVoice;
    voice.closest("label").classList.toggle("muted", !includeVoice);
    task?.setLevels(levels());
  }
  function refresh() {
    const active = status === "recording";
    host.dataset.state = status;
    for (const el of [mic,format,aspect,...toggles]) el.disabled = locked();
    aspect.parentElement.hidden = format.value === "audio";
    button.disabled = status === "finishing";
    button.querySelector("b").textContent = {idle:"Record", starting:"Cancel",recording:"Stop",finishing:"Saving…"}[status];
    time.hidden = !active;
    mic.setAttribute("aria-pressed",String(includeVoice));
    mic.querySelector("span").textContent = includeVoice ? "Mic on" : "Mic off";
    if (active) station.dataset.recording = "true";
    else delete station.dataset.recording;
    station.dispatchEvent(new Event("recordingchange"));
    showLevels();
    hint();
  }
  function error(messageText) {
    if(!panel?.closest("dialog[open]"))notify?.(messageText);
    message.classList.add("rec-error");
    message.textContent = messageText;
  }
  let ended=false;
  function recordingHint(done) {
    ended=done;
    message.textContent=done ? "The last chord has ended. Recording continues until you press Stop." :
      "Recording "+modes[format.value].toLowerCase()+
      (includeVoice ? " with microphone." : " without microphone.")+
      (guide.mode==="guided" ? " Follow the beat guide and press Stop when finished." :
        stage.dataset.camera !== "live" ? " Tap the chords below to play." : "")+
      " Switching tabs ends the take.";
  }
  function onMeter({music:instrumentLevel, vocal, elapsedMs}) {
    if (signal.aborted) return;
    if (status==="recording" && !draftWarning && !message.classList.contains("rec-error")) {
      const done=readGuide()?.phase==="done";
      if (done!==ended) recordingHint(done);
    }
    const t = clock(elapsedMs);
    if (time.textContent !== t) time.textContent = t;
    music.parentElement.querySelector("meter").value = instrumentLevel;
    voice.parentElement.querySelector("meter").value = vocal;
  }
  function savingFailed() {
    draftWarning = true;
    if (!signal.aborted) error("This browser couldn’t keep a draft. Stop and export before leaving.");
  }
  async function start() {
    if (format.value === "camera" && (!video.srcObject || video.readyState < 2 || $("#stage").dataset.trackingReady !== "true")) {
      error("Enable the camera and wait for the picture and hand tracker, then press Record.");
      return;
    }
    if ($("#stage").dataset.camera === "requesting" || ($("#stage").dataset.camera === "live" && $("#stage").dataset.trackingReady !== "true")) {
      error("Wait for the camera to finish starting, or cancel it to record with the pads.");
      return;
    }
    if (Number(music.value)===0 && !(includeVoice && Number(voice.value)>0)) {
      error("Turn up the instrument or microphone in Mix before recording.");
      return;
    }
    status = "starting";
    time.textContent = "00:00";
    draftWarning = false;
    refresh();
    message.classList.remove("rec-error");
    message.textContent = includeVoice ? "Waiting for microphone access…" : "Preparing to record…";
    controller = new AbortController();
    const abort = controller.signal;
    const record = {mode:format.value,aspect:aspect.value,...levels()};
    let meta, hasDraft = false, hasPart = false;
    try {
      if (!globalThis.isSecureContext || !crypto.randomUUID) {
        throw new Error("To record, open the app on localhost or HTTPS in a current browser.");
      }
      meta = {id:crypto.randomUUID(),title,createdAt:Date.now(),mode:record.mode,aspect:record.aspect,
        session:{...session(),guideMode:guide.mode,record}};
      const source = await instrument.recordingSource(abort);
      try { await createDraft(meta); hasDraft=true; }
      catch { savingFailed(); }
      abort.throwIfAborted();
      let sky;
      task = await startCapture({
        source,video, ...record,mic:includeVoice,signal:abort,onMeter,
        drawFrame:record.mode==="starfield" ? (ctx,...args)=>{
          sky ||= makeStarfield(ctx,playedChord,beats?.checked?readGuide:null);
          sky(...args);
        } : undefined,
        onChunk: async (blob,index,info) => {
          if (!hasDraft || draftWarning) return;
          try { await appendChunk(meta.id,blob,info.elapsedMs); hasPart=true; }
          catch { savingFailed(); }
        },
        onError:err=>{if (!signal.aborted) error(err.message || "Recording was interrupted.");}
      });
      if (!signal.aborted) {
        status="recording"; refresh();
        if (!draftWarning) recordingHint(false);
        if (guide.mode==="guided" && !guide.running) {
          // Always finalize the media even if the beat guide cannot start.
          Promise.resolve().then(()=>{if(status==="recording" && !signal.aborted)return guide.start();})
            .catch(()=>{if(status==="recording" && !signal.aborted)error("The beat guide couldn’t start. Recording continues until you press Stop.");});
        }
      }
      const result = await task.done;
      if (!signal.aborted) {
        guide.pause();
        status="finishing"; refresh();
        message.textContent="Preparing your preview…";
      }
      const media = {...meta, ...result, mime:result.mimeType};
      let saved=false;
      if (hasDraft) {
        try { await finishDraft(meta.id,media); saved=true; }
        catch { savingFailed(); }
      }
      // Never navigate back from a different page when an interrupted take
      // finishes writing. It will appear in the private draft list.
      if (!signal.aborted) onResult(media,saved);
    } catch (err) {
      if (hasDraft && !hasPart) await deleteTake(meta.id).catch(()=>{});
      if (signal.aborted) return;
      status="idle"; task=null; refresh();
      if (err.name==="AbortError") return;
      if (err.name==="NotAllowedError" || err.name==="SecurityError") {
        includeVoice=false; refresh();
        error("Microphone access was blocked. It’s off now. Record the instrument alone or allow access and try again.");
      } else if (err.name==="NotFoundError") {
        includeVoice=false; refresh(); error("No microphone found. You can still record the instrument.");
      } else error(err.message || "Recording didn’t start. Please try again.");
    }
  }
  button.addEventListener("click",()=>{
    if (status==="starting") {controller.abort(); return;}
    if (status==="recording") {
      status="finishing";refresh();
      message.textContent="Finishing your recording…";
      void task.stop();
    } else if (status==="idle") void start();
  },{signal});
  beats?.addEventListener("change",hint,{signal});
  mic.addEventListener("click",()=>{includeVoice=!includeVoice;refresh();},{signal});
  mix.addEventListener("click",()=>{
    const area = $("#rec-levels");
    area.hidden = !area.hidden;
    mix.setAttribute("aria-expanded",String(!area.hidden));
  },{signal});
  format.addEventListener("change",()=>{
    alignMonitor();
    refresh();
  },{signal});
  chooseCamera.addEventListener("click",()=>{
    if(locked() || !cameraAvailable)return;
    format.value="camera";
    format.dispatchEvent(new Event("change"));
    format.focus({preventScroll:true});
  },{signal});
  // The camera may be used purely for hand tracking. Viewing it must never
  // silently switch to recording it. Returning to stars is privacy-safe.
  for(const view of views){
    view.addEventListener("click",()=>{
      if(locked())return;
      if(view.dataset.mode==="starfield" && format.value==="camera")format.value="starfield";
      hint();
    },{signal});
  }
  for (const input of [music,voice]) input.addEventListener("input",showLevels,{signal});
  document.addEventListener("gesturelab:session",hint,{signal});
  for (const mode of station.querySelectorAll("button[data-guide]")) mode.addEventListener("click",hint,{signal});
  signal.addEventListener("abort",()=>{
    controller?.abort();
    for (const el of toggles) el.disabled = false;
    delete station.dataset.recording;
    host.replaceChildren();panel?.replaceChildren();
    delete host.dataset.state;
  },{once:true});
  refresh();
}
