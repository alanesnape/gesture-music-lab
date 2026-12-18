// The recorder taps the active performance after its limiter. Nothing in
// this file starts a note, advances a lesson or reads pixels from the UI.
import { makeStarfield } from "./recording-stars.js";

const sizes = { "16:9":[1280,720], "9:16":[720,1280], "1:1":[960,960] };
const videoTypes = [
  "video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/webm;codecs=vp8,opus",
  "video/mp4", "video/webm"
];
const audioTypes = [
  "audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"
];
function candidates(video) {
  if (!globalThis.MediaRecorder) return [];
  const supported = (video ? videoTypes : audioTypes).filter(type =>
    !MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(type));
  // Some AAC muxers produce files this same browser cannot play. Prefer
  // WebM/Opus when both the recorder and the playback element support it.
  const opus = "audio/webm;codecs=opus";
  if (!video && supported.indexOf(opus)>0 &&
      globalThis.document?.createElement?.("audio")?.canPlayType?.(opus)==="probably") {
    return [opus,...supported.filter(type=>type!==opus)];
  }
  return supported;
}

export function captureSupport(mode) {
  const video = mode !== "audio";
  return ["camera", "starfield", "audio"].includes(mode) &&
    Boolean(globalThis.AudioContext || globalThis.webkitAudioContext) &&
    (!video || Boolean(globalThis.HTMLCanvasElement?.prototype.captureStream)) &&
    candidates(video).length > 0;
}

// A browser may accept construction and reject the stream only at start().
// Trim callers bind and start their own recorder, so begin is optional.
export function createRecorder(stream, options = {}, begin) {
  const video = stream.getVideoTracks().length > 0;
  // Short keyframe intervals make a recording prefix independently playable
  // sooner on encoders that wait for the next keyframe to flush a fragment.
  const bitrate = video ? {videoBitsPerSecond:4_000_000, videoKeyFrameIntervalDuration:750} : {};
  for (const mimeType of candidates(video)) {
    let candidate;
    try {
      candidate = new MediaRecorder(stream, {audioBitsPerSecond:160_000, ...bitrate, ...options, mimeType});
      begin?.(candidate);
      return candidate;
    } catch (error) {
      if (candidate) {
        candidate.ondataavailable = candidate.onerror = candidate.onstop = null;
        if (candidate.state==="recording" || candidate.state==="paused") candidate.stop();
      }
      if (error.name !== "NotSupportedError") throw error;
    }
  }
  throw new Error("This browser can’t record this format. Try a different browser or audio only.");
}

function drawCamera(ctx, video) {
  // Keep both hands inside the frame even when recording a landscape input
  // as a vertical movie. The bars are a soft extension of that same frame.
  const {width:w, height:h}=ctx.canvas;
  const matte = document.createElement("canvas");
  matte.width=Math.round(w/18);
  matte.height=Math.round(h/18);
  const bg=matte.getContext("2d", { alpha:false });
  return () => {
    const {videoWidth:vw,videoHeight:vh}=video;
    if (video.readyState < 2 || !vw || !vh) return;
    const fit=Math.min(w/vw,h/vh), fw=vw*fit, fh=vh*fit;
    ctx.save();
    ctx.translate(w,0);
    ctx.scale(-1,1);
    if (fw < w-.5 || fh < h-.5) {
      const fill=Math.max(matte.width/vw,matte.height/vh)*1.5;
      bg.fillStyle="#11151b";
      bg.fillRect(0,0,matte.width,matte.height);
      bg.filter="blur(4px)";
      bg.globalAlpha=.55;
      bg.drawImage(video,(matte.width-vw*fill)/2,(matte.height-vh*fill)/2,vw*fill,vh*fill);
      bg.filter="none";
      bg.globalAlpha=1;
      ctx.drawImage(matte,0,0,w,h);
    }
    ctx.drawImage(video,(w-fw)*.5,(h-fh)*.5,fw,fh);
    ctx.restore();
  };
}

const abortError = () => new DOMException("Recording canceled.", "AbortError");
function acquireMic(signal) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Microphone input needs a secure browser connection.");
  // getUserMedia cannot be cancelled directly. Discard any grant that arrives
  // after the recording dialog or performance route has already gone away.
  const request = navigator.mediaDevices.getUserMedia({
    audio:{echoCancellation:true, noiseSuppression:false, autoGainControl:false}, video:false
  });
  if (!signal) return request;
  return new Promise((resolve,reject) => {
    const cancel=()=>reject(abortError());
    signal.addEventListener("abort", cancel, {once:true});
    request.then(stream => {
      signal.removeEventListener("abort",cancel);
      if (signal.aborted) stream.getTracks().forEach(t=>t.stop());
      else resolve(stream);
    }, error => {
      signal.removeEventListener("abort",cancel);
      reject(error);
    });
  });
}

function level(value) {
  return Number.isFinite(value) ? Math.max(0,Math.min(2,value)) : 1;
}

function monitor(context, input) {
  const node=context.createAnalyser();
  node.fftSize=4096;
  node.smoothingTimeConstant=.65;
  node.minDecibels=-88;
  node.maxDecibels=-16;
  input.connect(node);
  const data=new Float32Array(node.fftSize);
  return {
    node,
    read() {
      node.getFloatTimeDomainData(data);
      let peak=0;
      for (let i=0;i<data.length;i++) peak=Math.max(peak,Math.abs(data[i]));
      return peak;
    }
  };
}

// source belongs to the caller. It must be the post-limiter live instrument
// node of the active performance or game. It never captures system audio.
export async function startCapture({
  source, video, mode="starfield", aspect="16:9", mic=false, musicGain=1, vocalGain=1,
  signal, onChunk, onMeter, onError
}={}) {
  if (signal?.aborted) throw abortError();
  if (!captureSupport(mode)) throw new Error("Recording is unavailable in this browser or format.");
  if (!Object.hasOwn(sizes,aspect)) throw new Error("Choose a supported aspect ratio.");
  const context=source?.context;
  if (!context || context.state==="closed" || typeof source.connect!=="function") {
    throw new Error("Start instrument audio before recording.");
  }
  const webcam=mode==="camera" ? video?.srcObject?.getVideoTracks?.()[0] : null;
  const missingCamera=()=> mode==="camera" &&
    (!webcam || webcam.readyState!=="live" || !video.srcObject?.getVideoTracks().includes(webcam));
  if (missingCamera() || (webcam && (!video.videoWidth || video.readyState<2))) {
    throw new Error("Start the live camera and wait for its picture before recording.");
  }
  const [width,height]=mode==="audio" ? [0,0] : sizes[aspect];
  const owned=new Set(), nodes=[], listeners=new AbortController();
  const ownStream=stream=>{ for(const track of stream.getTracks()) owned.add(track); return stream; };
  let musicInput, raf=0, flushTimer;
  function release() {
    listeners.abort();
    clearInterval(flushTimer);
    cancelAnimationFrame(raf);
    if (musicInput) {
      // Only remove the parallel recorder tap, never the instrument's speakers.
      try { source.disconnect(musicInput); } catch { /* AudioContext already closed */ }
    }
    for (const track of owned) track.stop();
    for (const node of nodes) node.disconnect();
  }
  function warn(error) {
    try { onError?.(error); } catch { /* A UI callback must not leak device tracks. */ }
  }
  try {
    if (context.state!=="running") await context.resume();
    if (signal?.aborted) throw abortError();
    const micStream=mic ? ownStream(await acquireMic(signal)) : null;
    const micTrack=micStream?.getAudioTracks()[0];
    if (signal?.aborted) throw abortError();
    if (missingCamera()) throw new Error("The camera was disconnected.");
    if (mic && micTrack?.readyState!=="live") throw new Error("The microphone was disconnected.");
    if (context.state!=="running") throw new Error("The instrument was muted. Enable audio and try again.");
    if (document.hidden) throw new Error("Keep the performance page visible while recording.");
    musicInput=context.createGain();
    const voiceInput=context.createGain();
    musicInput.gain.value=level(musicGain);
    voiceInput.gain.value=level(vocalGain);
    const output=context.createMediaStreamDestination();
    const mix=context.createDynamicsCompressor();
    // Leave ordinary levels unchanged while protecting the combined signal.
    mix.threshold.value=-3;
    mix.knee.value=3;
    mix.ratio.value=16;
    mix.attack.value=.003;
    mix.release.value=.1;
    nodes.push(musicInput,voiceInput,mix,output);
    const stream=ownStream(output.stream);
    source.connect(musicInput);
    musicInput.connect(mix);
    if (micStream) {
      const input=context.createMediaStreamSource(micStream);
      nodes.push(input);
      input.connect(voiceInput);
      voiceInput.connect(mix);
    }
    const music=monitor(context,musicInput), vocal=monitor(context,voiceInput), master=monitor(context,mix);
    nodes.push(music.node,vocal.node,master.node);
    master.node.connect(output);
    const bands=new Uint8Array(master.node.frequencyBinCount);
    const binHz=context.sampleRate/master.node.fftSize;
    let canvas=null, draw=null;
    if (mode!=="audio") {
      canvas=document.createElement("canvas");
      canvas.width=width;
      canvas.height=height;
      const ctx=canvas.getContext("2d", {alpha:false});
      if (!ctx) throw new Error("This browser could not initialize the video canvas.");
      // Always render from the raw video or the audio mix. A live lesson
      // (including one restored from an older take) cannot paint here.
      draw=webcam ? drawCamera(ctx,video) : makeStarfield(ctx);
      draw(0,0,bands,binHz);
      const visualStream=ownStream(canvas.captureStream(30));
      const picture=visualStream.getVideoTracks()[0];
      if (!picture) throw new Error("Unable to capture video. Try audio only.");
      stream.addTrack(picture);
    }
    let recorder;
    const startedAt=Date.now(), start=performance.now(), chunks=[];
    let lastDraw=-Infinity, lastMeter=-Infinity, durationMs=0, peak=0, reason="", stopped=false;
    let writes=Promise.resolve(), resolveDone, rejectDone, journaled=0;
    const done=new Promise((resolve,reject)=>{resolveDone=resolve;rejectDone=reject;});
    const elapsed=()=>Math.max(0,Math.round(performance.now()-start));
    const details=()=>({mode,aspect,width,height,mimeType:recorder.mimeType || chunks[0]?.type});
    const opts={signal:listeners.signal};
    function read() {
      const mix=master.read();
      peak=Math.max(peak,mix);
      return mix;
    }
    function finish(why="") {
      if (stopped) return done;
      stopped=true;
      reason=why;
      durationMs=elapsed();
      read();
      listeners.abort();
      clearInterval(flushTimer);
      cancelAnimationFrame(raf);
      if (recorder.state!=="inactive") recorder.stop();
      // Release the microphone immediately. Do not wait for disk writes.
      micTrack?.stop();
      return done;
    }
    const saveChunk=event=>{
      if (!event.data.size) return;
      const index=chunks.length;
      chunks.push(event.data);
      const info={...details(),elapsedMs:durationMs || elapsed(),peak};
      if (!onChunk) return;
      writes=writes.then(async()=>{
        // Some MP4 muxers deliver just ftyp and moov in their first events.
        // Do not offer an empty header as a recoverable performance.
        if (!journaled && info.mimeType.includes("mp4")) {
          const prefix=await event.data.slice(0,65536).arrayBuffer();
          if (!new TextDecoder("latin1").decode(prefix).includes("mdat")) return;
        }
        const part = !journaled && index>0
          ? new Blob(chunks.slice(0,index+1),{type:info.mimeType}) : event.data;
        await onChunk(part,journaled++,info);
      }).catch(warn);
    };
    const reportError=event=>{
      const error=event.error || new Error("Recording was interrupted by the browser.");
      finish(error.message);
      warn(error);
    };
    const finalize=async()=>{
      if (!stopped) finish("The recorder stopped unexpectedly.");
      release();
      // dataavailable for the tail precedes stop. Serialize saves so a late
      // snapshot never overwrites the final durable, complete take.
      await writes;
      if (!chunks.length) {
        rejectDone(new Error("No audio or video data was captured. Try a longer take."));
        return;
      }
      const info=details();
      const blob=new Blob(chunks,{type:info.mimeType});
      resolveDone({...info,blob,durationMs,peak,silent:peak<1e-5,interrupted:Boolean(reason),reason});
      chunks.length=0;
    };
    function frame(now) {
      if (stopped) return;
      if (missingCamera()) return finish("The camera stopped.");
      if (micTrack && micTrack.readyState!=="live") return finish("The microphone stopped.");
      try {
        const time=Math.max(0,now-start);
        let mix;
        if (now-lastMeter>=45) {
          lastMeter=now;
          mix=read();
          onMeter?.({music:music.read(),vocal:micTrack ? vocal.read() : 0,mix,elapsedMs:Math.round(time)});
        }
        if (draw && now-lastDraw>=31) {
          lastDraw=now;
          if (webcam) draw();
          else {
            master.node.getByteFrequencyData(bands);
            draw(time,Math.min(1,mix ?? read()),bands,binHz);
          }
        }
        if (!stopped) raf=requestAnimationFrame(frame);
      } catch (error) {
        finish("The recording picture or audio stopped.");
        warn(error);
      }
    }
    createRecorder(stream,{},candidate=>{
      recorder=candidate;
      recorder.ondataavailable=saveChunk;
      recorder.onerror=reportError;
      recorder.onstop=finalize;
      recorder.start(1000);
    });
    if (onChunk && recorder.requestData) {
      flushTimer=setInterval(()=>{
        if (recorder.state==="recording") {
          try { recorder.requestData(); } catch { /* Keep normal timeslicing. */ }
        }
      },1000);
    }
    signal?.addEventListener("abort",()=>finish("Recording was canceled."), opts);
    context.addEventListener("statechange",()=>{
      if (context.state!=="running") finish("Instrument audio stopped.");
    },opts);
    for (const track of [webcam,micTrack,...stream.getTracks()]) {
      track?.addEventListener("ended",()=>finish("An input or recording track stopped."),opts);
    }
    window.addEventListener("pagehide",()=>finish("The performance page was closed."),opts);
    document.addEventListener("visibilitychange",()=>{
      if (document.hidden) finish("The performance page was hidden.");
    },opts);
    raf=requestAnimationFrame(frame);
    return {
      ...details(),stream,canvas,startedAt,done,
      stop:()=>finish(),
      setLevels({musicGain,vocalGain}={}) {
        if (stopped) return;
        if (musicGain != null) musicInput.gain.setTargetAtTime(level(musicGain),context.currentTime,.012);
        if (vocalGain != null) voiceInput.gain.setTargetAtTime(level(vocalGain),context.currentTime,.012);
      }
    };
  } catch (error) {
    release();
    throw error;
  }
}
