// Audio-only edits use the actual decoded samples. For video we re-encode only
// the selected interval of the clean file, never the browser or the live stage.
import { createRecorder, captureSupport } from "./capture.js";

const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
export function canEdit(take) {
  return !!Context && (take.mode === "audio" || captureSupport(take.mode === "starfield" ? "camera" : take.mode));
}

function check(signal) {
  if (signal.aborted) throw new DOMException("Edit cancelled.", "AbortError");
}

export async function decodeAudio(blob) {
  const ctx = new Context({sampleRate:48000});
  try {
    return await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally { await ctx.close(); }
}

export function clipAudio(buffer, start, end, gain) {
  const {sampleRate, length, numberOfChannels} = buffer;
  const first = Math.max(0, Math.round(sampleRate * start));
  const count = Math.min(length, Math.round(sampleRate * end)) - first;
  if (!(count > 0)) throw new Error("Choose a longer section.");
  const channels = Array.from({length:numberOfChannels}, (_,i) => buffer.getChannelData(i));
  const frameSize = numberOfChannels * 2;
  const output = new ArrayBuffer(44 + count * frameSize);
  const data = new DataView(output);
  const text = (i,s) => [...s].forEach((char,j) => data.setUint8(i+j, char.charCodeAt(0)));
  text(0,"RIFF");
  data.setUint32(4, output.byteLength-8, true);
  text(8,"WAVEfmt ");
  data.setUint32(16,16,true);
  data.setUint16(20,1,true);
  data.setUint16(22,numberOfChannels,true);
  data.setUint32(24,sampleRate,true);
  data.setUint32(28,sampleRate*frameSize,true);
  data.setUint16(32,frameSize,true);
  data.setUint16(34,16,true);
  text(36,"data");
  data.setUint32(40,count*frameSize,true);
  let peak = 0, offset = 44;
  for (let i = first; i < first+count; i++) {
    for (const channel of channels) {
      const sample = Math.max(-1, Math.min(1, channel[i]*gain));
      peak = Math.max(peak, Math.abs(sample));
      data.setInt16(offset, Math.round(sample*32767), true);
      offset += 2;
    }
  }
  const blob = new Blob([output], {type:"audio/wav"});
  return { blob, mime:blob.type, durationMs:1000*count/sampleRate, silent:peak < 0.0001 };
}

function waitFor(media, event, signal) {
  check(signal);
  return new Promise((resolve,reject) => {
    const cleanup = () => {
      clearTimeout(timeout);
      media.removeEventListener(event, success);
      media.removeEventListener("error", failure);
      signal.removeEventListener("abort", failure);
    };
    const success = () => { cleanup(); resolve(); };
    const failure = () => { cleanup(); reject(new Error("Couldn’t read that section. Export your original file instead.")); };
    const timeout = setTimeout(failure,12000);
    media.addEventListener(event, success);
    media.addEventListener("error", failure);
    signal.addEventListener("abort", failure);
  });
}

export async function renderEdit(take,{start,end,gain,signal,progress}) {
  check(signal);
  if (!(Number.isFinite(start) && start>=0 && Number.isFinite(end) && end>start &&
        Number.isFinite(gain) && gain>0 && gain<=1.5)) throw new Error("Check your selection.");
  if (take.mode==="audio" && take.durationMs>0 && take.durationMs<=300000) {
    const decoded = await decodeAudio(take.blob);
    check(signal);
    return clipAudio(decoded,start,end,gain);
  }
  const video = take.mode!=="audio";
  const source = document.createElement(video?"video":"audio");
  source.playsInline = true;
  source.preload = "auto";
  const ctx = new Context();
  const url = URL.createObjectURL(take.blob);
  const stream = new MediaStream();
  let recorder, timer;
  try {
    await ctx.resume();
    check(signal);
    const ready = waitFor(source,"loadeddata",signal);
    source.src = url;
    await ready;
    if (start>0) {
      const seeked = waitFor(source,"seeked",signal);
      source.currentTime = start;
      await seeked;
      if (Math.abs(source.currentTime-start)>.15) throw new Error("Couldn’t seek to the start point.");
    }
    const input = ctx.createMediaElementSource(source);
    const volume = ctx.createGain();
    volume.gain.value = gain;
    const dest = ctx.createMediaStreamDestination();
    const meter = ctx.createAnalyser();
    const samples = new Float32Array(meter.fftSize);
    input.connect(volume).connect(meter).connect(dest);
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    let draw = () => {};
    if (video) {
      const canvas = document.createElement("canvas");
      canvas.width = source.videoWidth;
      canvas.height = source.videoHeight;
      if (!canvas.width || !canvas.height) throw new Error("The video frame is missing.");
      const target = canvas.getContext("2d",{alpha:false});
      draw = () => target.drawImage(source,0,0);
      draw();
      stream.addTrack(canvas.captureStream(30).getVideoTracks()[0]);
    }
    recorder = createRecorder(stream);
    const pieces = [];
    recorder.ondataavailable = e => { if (e.data.size) pieces.push(e.data); };
    let silent = true, failed = false;
    recorder.onerror = () => { failed = true; };
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    const duration = end-start;
    const begin = performance.now();
    recorder.start();
    await source.play();
    await new Promise((resolve,reject) => {
      function tick() {
        try {
          check(signal);
          if (source.error || failed || recorder.state==="inactive" || document.hidden ||
              performance.now()-begin > duration*1000+8000) {
            throw new Error("Editing stopped. Keep this tab open and try again.");
          }
          draw();
          meter.getFloatTimeDomainData(samples);
          if (silent && samples.some(sample => Math.abs(sample)>.0001)) silent = false;
          progress(Math.max(0,Math.min(1,(source.currentTime-start)/duration)));
          if (source.currentTime>=end || source.ended) { resolve(); return; }
          timer = setTimeout(tick, 1000/60);
        } catch (error) { reject(error); }
      }
      tick();
    });
    source.pause();
    recorder.stop();
    await stopped;
    check(signal);
    if (!pieces.length || failed) throw new Error("Couldn’t make this edit. Your original is unchanged.");
    const mime = pieces[0].type || recorder.mimeType;
    return {blob:new Blob(pieces, {type:mime}), mime, durationMs:1000*Math.max(0,source.currentTime-start), silent};
  } finally {
    clearTimeout(timer);
    if (recorder && recorder.state!=="inactive") recorder.stop();
    source.pause();
    for (const track of stream.getTracks()) track.stop();
    source.removeAttribute("src");
    source.load();
    URL.revokeObjectURL(url);
    await ctx.close();
  }
}
