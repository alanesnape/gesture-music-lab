// Capture only. The caller owns page lifecycle, frame timing and display mirroring.
function captureReason(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'permission-denied';
    case 'NotFoundError':
    case 'NotReadableError':
    case 'OverconstrainedError':
      return 'device-unavailable';
    case 'AbortError':
    case 'InvalidStateError':
      return 'interrupted';
    default:
      return 'capture-failed';
  }
}

function stopTracks(stream) {
  for (const track of stream.getTracks()) track.stop();
}

/** One preview element per Camera. Construction and list() never request access. */
export class Camera {
  #video;
  #onState;
  #mediaDevices;
  #state = 'idle';
  #deviceId = '';
  #current = null;
  #disposed = false;

  constructor({ video, onState, mediaDevices = globalThis.navigator?.mediaDevices }) {
    this.#video = video;
    this.#onState = onState;
    this.#mediaDevices = mediaDevices;
  }

  get state() {
    return this.#state;
  }

  /** Browser privacy settings may leave the list empty or hide labels until start(). */
  async list() {
    if (this.#disposed || !this.#mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await this.#mediaDevices.enumerateDevices();
      if (this.#disposed) return [];
      return devices
        .filter(device => device.kind === 'videoinput' && device.deviceId)
        .map(({ deviceId, label }) => ({ deviceId, label }));
    } catch {
      return [];
    }
  }

  /** Resolve true on playback, false on failure, supersession or cancellation. */
  async start(deviceId = '') {
    if (this.#disposed) return false;
    this.#release();
    this.#deviceId = deviceId;
    const request = {};
    this.#current = request;
    this.#publish('requesting');
    if (this.#current !== request) return false;

    // Ignored permission prompts can stay pending indefinitely. Let the caller
    // stop waiting immediately while #connect still collects any late stream.
    const cancelled = new Promise(resolve => { request.cancel = () => resolve(false); });
    return Promise.race([cancelled, this.#connect(request, deviceId)]);
  }

  async #connect(request, deviceId) {
    if (globalThis.isSecureContext === false) return this.#fail(request, 'insecure-context');
    if (!this.#mediaDevices?.getUserMedia) return this.#fail(request, 'unsupported');

    const video = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'user' } };
    let stream;
    try {
      stream = await this.#mediaDevices.getUserMedia({ audio: false, video });
    } catch (error) {
      return this.#fail(request, captureReason(error));
    }

    if (this.#current !== request) {
      stopTracks(stream);
      return false;
    }

    request.stream = stream;
    const tracks = stream.getVideoTracks();
    if (!tracks.length || tracks.some(track => track.readyState === 'ended')) {
      return this.#fail(request, 'device-unavailable');
    }
    request.onEnded = () => this.#fail(request, 'interrupted');
    for (const track of tracks) track.addEventListener('ended', request.onEnded);

    try {
      this.#video.muted = true;
      this.#video.playsInline = true;
      this.#video.srcObject = stream;
      await this.#video.play();
    } catch {
      return this.#fail(request, 'playback-failed');
    }
    if (this.#current !== request) return false;
    this.#publish('running');
    return this.#current === request;
  }

  /** Pause releases hardware. Only an explicit resume requests the same device. */
  pause() {
    if (this.#state !== 'running' && this.#state !== 'requesting') return;
    this.#release();
    this.#publish('paused');
  }

  async resume() {
    return this.#state === 'paused' && this.start(this.#deviceId);
  }

  stop() {
    if (this.#state === 'stopped') return;
    this.#release();
    this.#deviceId = '';
    this.#publish('stopped');
  }

  dispose() {
    this.#disposed = true;
    this.stop();
    this.#onState = null;
    this.#video = null;
    this.#mediaDevices = null;
  }

  #release() {
    const request = this.#current;
    this.#current = null;
    request?.cancel?.();
    if (!request?.stream) return;
    const { stream, onEnded } = request;
    if (onEnded) {
      for (const track of stream.getVideoTracks()) track.removeEventListener('ended', onEnded);
    }
    stopTracks(stream);
    if (this.#video.srcObject === stream) {
      this.#video.pause();
      this.#video.srcObject = null;
    }
  }

  #fail(request, reason) {
    if (this.#current === request) {
      this.#release();
      this.#publish('error', reason);
    }
    return false;
  }

  #publish(state, reason) {
    this.#state = state;
    this.#onState?.(reason ? { state, reason } : { state });
  }
}
