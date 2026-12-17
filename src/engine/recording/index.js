import { assemble, encode } from './encoding.js';

const invalid = message => new DOMException(message, 'InvalidStateError');
const unsupported = message => new DOMException(message, 'NotSupportedError');
const aborted = () => new DOMException('Recording cancelled.', 'AbortError');

function level(value) {
  if (!Number.isFinite(value)) throw new TypeError('A finite gain is required.');
  return Math.max(0, Math.min(2, value));
}

function stopTracks(stream) {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

// An ignored browser prompt may never settle. Cancel the local wait immediately
// and close any late stream, even if a new take has since begun.
async function requestMic(take) {
  const devices = globalThis.navigator?.mediaDevices;
  if (!devices?.getUserMedia) throw unsupported('Microphone access requires HTTPS or localhost.');
  const pending = devices.getUserMedia({video: false, audio: true}).then(stream => {
    if (take.events.signal.aborted) return stopTracks(stream);
    take.mic = stream;
    if (!stream.getAudioTracks().length) throw new DOMException('No audio input.', 'NotFoundError');
  });
  const cancelled = new Promise((_, reject) => {
    take.events.signal.addEventListener('abort', () => reject(aborted()), {once: true});
  });
  await Promise.race([pending, cancelled]);
}

// Only the music tap touches a borrowed node. Sum both gains into a private
// compressor for peak control. The microphone has no path to the speakers.
function connectMix(take, context, output) {
  const destination = take.destination = context.createMediaStreamDestination();
  const guard = take.guard = context.createDynamicsCompressor();
  guard.threshold.value = -2;
  guard.knee.value = 0;
  guard.ratio.value = 20;
  guard.attack.value = .001;
  guard.release.value = .08;
  guard.connect(destination);
  const music = take.music = context.createGain();
  music.gain.value = take.musicGain;
  output.connect(music);
  music.connect(guard);
  if (take.mic) {
    const input = take.input = context.createMediaStreamSource(take.mic);
    const voice = take.voice = context.createGain();
    voice.gain.value = take.micGain;
    input.connect(voice);
    voice.connect(guard);
  }
  return destination.stream.getAudioTracks()[0];
}

/**
 * Borrows a running AudioContext, instrument output and a clean scene canvas.
 * The caller draws the selected scene and manages the source camera separately.
 * start() returns audio clock seconds. stop() waits for the final encoded chunk.
 */
export class PerformanceRecorder {
  #context;
  #output;
  #canvas;
  #onStop;
  #onError;
  #take = null;
  #disposed = false;

  constructor({context, output, canvas, onStop, onError}) {
    this.#context = context;
    this.#output = output;
    this.#canvas = canvas;
    this.#onStop = onStop;
    this.#onError = onError;
  }

  get state() {
    if (this.#disposed) return 'disposed';
    if (!this.#take) return 'idle';
    if (!this.#take.recorder) return 'starting';
    return this.#take.stopping ? 'stopping' : 'recording';
  }

  async start({mode, microphone = false, micGain = 1, musicGain = 1, fps = 30} = {}) {
    if (this.state !== 'idle') throw invalid('Recorder is ' + this.state + '.');
    if (!['camera', 'visualizer', 'audio'].includes(mode)) throw new TypeError('Invalid recording mode.');
    if (typeof microphone !== 'boolean') throw new TypeError('Explicit microphone choice required.');
    const video = mode !== 'audio';
    if (video && (!Number.isFinite(fps) || fps <= 0)) throw new RangeError('Invalid frame rate.');
    const context = this.#context;
    if (context?.state !== 'running' || !this.#output) throw invalid('Start the instrument first.');
    if (!globalThis.MediaRecorder || !globalThis.MediaStream || !context.createMediaStreamDestination)
      throw unsupported('This browser cannot record media.');
    if (video && !this.#canvas?.captureStream) throw unsupported('Canvas capture unavailable. Try audio only.');

    const take = this.#take = {
      mode, microphone, micGain: level(micGain), musicGain: level(musicGain),
      events: new AbortController(), chunks: []
    };
    const {signal} = take.events;
    try {
      if (microphone) await requestMic(take);
      if (signal.aborted) throw aborted();
      if (context.state !== 'running') throw invalid('Audio was interrupted.');
      const audio = connectMix(take, context, this.#output);
      const tracks = [audio];
      if (video) {
        take.picture = this.#canvas.captureStream(fps);
        tracks.unshift(take.picture.getVideoTracks()[0]);
      }
      for (const track of [...tracks, ...(take.mic?.getTracks() ?? [])]) {
        if (!track || track.readyState === 'ended') throw invalid('Media track unavailable.');
        track.addEventListener('ended', () => this.#finish(take, 'track-ended'), {signal});
      }
      context.addEventListener('statechange', () => {
        if (context.state !== 'running') this.#finish(take, 'context-interrupted');
      }, {signal});

      const stream = new MediaStream(tracks);
      const recorder = take.recorder = encode(stream, video);
      take.startedAt = context.currentTime;
      // MediaRecorder events are queued tasks, including the first dataavailable.
      recorder.addEventListener('dataavailable', ({data}) => {
        if (data?.size) take.chunks.push(data);
      }, {signal});
      recorder.addEventListener('error', event => {
        this.#fail(take, event.error ?? new Error('Media encoding failed.'));
      }, {signal});
      recorder.addEventListener('stop', () => this.#complete(take), {signal});
      return take.startedAt;
    } catch (error) {
      if (this.#take === take) this.#release(take);
      throw error;
    }
  }

  setLevels({micGain, musicGain} = {}) {
    const take = this.#take;
    if (!take || take.stopping) return;
    const now = this.#context.currentTime;
    if (micGain !== undefined) {
      take.micGain = level(micGain);
      take.voice?.gain.setTargetAtTime(take.micGain, now, .008);
    }
    if (musicGain !== undefined) {
      take.musicGain = level(musicGain);
      take.music?.gain.setTargetAtTime(take.musicGain, now, .008);
    }
  }

  stop() {
    const take = this.#take;
    if (!take) return Promise.resolve(null);
    if (!take.recorder) {
      this.#release(take);
      return Promise.resolve(null);
    }
    return this.#finish(take, 'user');
  }

  #finish(take, reason) {
    if (take.stopping) return take.stopping;
    take.reason = reason;
    take.endedAt = this.#context.currentTime;
    take.stopping = new Promise((resolve, reject) => {
      take.resolve = resolve;
      take.reject = reject;
    });
    // Automatic interruptions may have no awaiting consumer. onError still fires.
    take.stopping.catch(() => {});
    take.timeout = setTimeout(() => {
      this.#fail(take, new DOMException('Encoder did not finish.', 'TimeoutError'));
    }, 10000);
    try {
      if (take.recorder.state !== 'inactive') take.recorder.stop();
      stopTracks(take.mic);
      take.mic = null;
    } catch (error) {
      this.#fail(take, error);
    }
    return take.stopping;
  }

  #complete(take) {
    let result;
    try {
      result = {
        ...assemble(take.chunks, take.recorder, take.mode),
        mode: take.mode, microphone: take.microphone,
        startedAt: take.startedAt, reason: take.reason ?? 'recorder-ended',
        duration: Math.max(0, (take.endedAt ?? this.#context.currentTime) - take.startedAt)
      };
    } catch (error) {
      return this.#fail(take, error);
    }
    this.#release(take);
    take.resolve?.(result);
    this.#onStop?.(result);
  }

  #fail(take, error) {
    this.#release(take);
    take.reject?.(error);
    this.#onError?.(error);
  }

  #release(take) {
    this.#take = null;
    clearTimeout(take.timeout);
    take.events.abort();
    if (take.recorder && take.recorder.state !== 'inactive') {
      try { take.recorder.stop(); } catch { /* Already shutting down. */ }
    }
    stopTracks(take.mic);
    stopTracks(take.picture);
    stopTracks(take.destination?.stream);
    if (take.music) {
      // Never call output.disconnect() without a specific destination.
      try { this.#output.disconnect(take.music); } catch { /* Instrument already detached. */ }
    }
    for (const node of [take.music, take.input, take.voice, take.guard]) node?.disconnect();
    take.chunks.length = 0;
  }

  // Exit immediately without exporting. Use await stop() to keep a take.
  dispose() {
    this.#disposed = true;
    const take = this.#take;
    if (take) {
      this.#release(take);
      take.resolve?.(null);
    }
    this.#context = this.#output = this.#canvas = this.#onStop = this.#onError = null;
  }
}
