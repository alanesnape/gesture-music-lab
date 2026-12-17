import { PerformanceRecorder } from '../../src/engine/recording/index.js';

const ONSET = .70;
const PULSE = .35;
const TOLERANCE_MS = 150;

// Read presentation timestamps from the encoded clip. Wall time here includes
// playback startup, frame delivery and script execution, so it is unsuitable.
async function flashOnset(blob) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const url = URL.createObjectURL(blob);
  const sample = document.createElement('canvas');
  sample.width = sample.height = 1;
  const pixel = sample.getContext('2d', {willReadFrequently: true});
  let timer, frame;
  try {
    return await new Promise((resolve, reject) => {
      let sawDark = false;
      const inspect = (_, {mediaTime}) => {
        pixel.drawImage(video, 0, 0, 1, 1);
        const red = pixel.getImageData(0, 0, 1, 1).data[0];
        if (red < 32) sawDark = true;
        if (sawDark && red > 220) return resolve(mediaTime);
        frame = video.requestVideoFrameCallback(inspect);
      };
      timer = setTimeout(() => reject(new Error('Flash playback timed out.')), 6000);
      video.onerror = () => reject(new Error('Could not decode the recorded video.'));
      video.onended = () => reject(new Error('No dark-to-white transition in recorded video.'));
      video.src = url;
      frame = video.requestVideoFrameCallback(inspect);
      video.play().catch(reject);
    });
  } finally {
    clearTimeout(timer);
    video.cancelVideoFrameCallback(frame);
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function checkAlignment() {
  const context = new AudioContext();
  const output = context.createAnalyser();
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const scene = canvas.getContext('2d');
  const recorder = new PerformanceRecorder({context, output, canvas});
  let timer;
  try {
    await context.resume();
    scene.fillRect(0, 0, canvas.width, canvas.height);
    const cue = await recorder.start({mode: 'visualizer', fps: 30}) + ONSET;
    const tone = context.createOscillator();
    const gain = context.createGain();
    gain.gain.value = .25;
    tone.frequency.value = 880;
    tone.connect(gain).connect(output);
    tone.start(cue);
    tone.stop(cue + PULSE);
    // Redraw even during silence to establish a video baseline before the cue.
    timer = setInterval(() => {
      const elapsed = context.currentTime - cue;
      scene.fillStyle = elapsed >= 0 && elapsed < PULSE ? 'white' : 'black';
      scene.fillRect(0, 0, canvas.width, canvas.height);
    }, 12);
    await new Promise(resolve => setTimeout(resolve, 1500));
    clearInterval(timer);
    const take = await recorder.stop();
    if (!take) throw new Error('Recording stopped before alignment could be checked.');

    // Chromium demuxes the recorded audio track into PCM. Find its first
    // substantial sample, ignoring low-amplitude codec noise before the tone.
    const audio = await context.decodeAudioData(await take.blob.arrayBuffer());
    const index = audio.getChannelData(0).findIndex(value => Math.abs(value) > .08);
    if (index < 0) throw new Error('No audible cue in the recorded clip.');
    const audioMs = Math.round(index / audio.sampleRate * 1000);
    const videoMs = Math.round(await flashOnset(take.blob) * 1000);
    const offsetMs = videoMs - audioMs;
    const result = {audioMs, videoMs, offsetMs, toleranceMs: TOLERANCE_MS};
    if (!Number.isFinite(offsetMs) || Math.abs(offsetMs) > TOLERANCE_MS ||
        Math.abs(audioMs - ONSET * 1000) > TOLERANCE_MS) {
      throw new Error('Recording alignment failed ' + JSON.stringify(result));
    }
    return result;
  } finally {
    clearInterval(timer);
    recorder.dispose();
    await context.close();
  }
}
