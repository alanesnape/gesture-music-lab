// A pull loop with no backlog. Skip while busy, sample the next decoded frame
// rather than replaying old camera images after a slow inference.
export function pumpFrames({ video, tracker, onFrame, onError, onStats = () => {},
  maxFps = 30, maxAgeMs = 180, clock = performance }) {
  if (!Number.isFinite(maxFps) || maxFps <= 0 || !Number.isFinite(maxAgeMs) || maxAgeMs <= 0) {
    throw new RangeError('Frame limits must be positive');
  }
  const native = typeof video.requestVideoFrameCallback === 'function';
  let busy = false, stopped = false, token, lastMediaTime, lastStart = -Infinity;
  let lastPresented = 0, skipped = 0, stale = 0, completed = 0;
  const samples = [];

  function schedule() {
    token = native ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
  }

  function tick(now, metadata) {
    if (stopped) return;
    schedule();
    const mediaTime = metadata?.mediaTime ?? video.currentTime;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight ||
        !Number.isFinite(mediaTime)) return;
    // WebKit can report zero mediaTime throughout a live stream. Accept
    // another zero only if the compositor confirms a newly presented frame.
    const presented = metadata?.presentedFrames;
    if (mediaTime === lastMediaTime &&
        !(mediaTime === 0 && Number.isSafeInteger(presented) && presented > lastPresented)) return;
    // The pump is recreated for each new stream. Only accept forward
    // samples in that stream, even if inference callbacks were delayed.
    if (mediaTime < lastMediaTime) {
      stale++;
      return;
    }
    lastMediaTime = mediaTime;
    if (mediaTime === 0 && Number.isSafeInteger(presented)) lastPresented = presented;
    const captured = metadata?.captureTime;
    const age = Number.isFinite(captured) && captured > 0 && captured <= now ? now - captured : 0;
    if (age > maxAgeMs) {
      stale++;
      return;
    }
    const fps = tracker.execution === 'worker' ? maxFps : Math.min(maxFps, 20);
    if (busy || now <= lastStart || now - lastStart < 1000 / fps - 1) {
      skipped++;
      return;
    }
    busy = true;
    lastStart = now;
    void processFrame(now, video.videoWidth, video.videoHeight, age);
  }

  async function processFrame(timestamp, width, height, age) {
    try {
      const result = await tracker.detect(video, timestamp);
      if (stopped) return;
      const end = clock.now();
      const latencyMs = Math.max(0, end - timestamp);
      while (samples.length && end - samples[0].end > 1500) samples.shift();
      if (result.recovering || age + latencyMs > maxAgeMs) {
        stale++;
      } else {
        completed++;
        samples.push({ end, latencyMs });
        onFrame({ timestamp, width, height, hands: result.hands });
      }
      if (stopped) return;
      const span = samples.length > 1 ? end - samples[0].end : 0;
      const latencies = samples.map(sample => sample.latencyMs).sort((a, b) => a - b);
      onStats({
        execution: tracker.execution, delegate: tracker.delegate, completed, skipped, stale,
        fps: span > 0 ? (samples.length - 1) * 1000 / span : 0,
        inferenceMs: result.inferenceMs, latencyMs,
        p95Ms: latencies[Math.ceil(latencies.length * 0.95) - 1] ?? null,
      });
    } catch (error) {
      if (!stopped) {
        cancel();
        onError(error);
      }
    } finally {
      busy = false;
    }
  }

  function cancel() {
    if (stopped) return;
    stopped = true;
    if (native) video.cancelVideoFrameCallback(token);
    else cancelAnimationFrame(token);
  }
  schedule();
  return cancel;
}
