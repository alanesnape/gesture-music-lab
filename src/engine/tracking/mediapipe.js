import { model, verifyModel } from './model.js';

const root = new URL('../../../', import.meta.url);
const sdk = new URL('node_modules/@mediapipe/tasks-vision/', root);
export const localAssets = Object.freeze({
  module: new URL('vision_bundle.mjs', sdk).href,
  wasm: new URL('wasm', sdk).href,
  model: new URL(model.file, root).href,
});

function unpack(result) {
  return result.landmarks.slice(0, 2).map((landmarks, i) => {
    const label = result.handedness[i]?.[0];
    return {
      landmarks, worldLandmarks: result.worldLandmarks?.[i],
      handedness: label?.categoryName, score: label?.score,
    };
  });
}

// Keep MediaPipe classes inside the vision adapter. The runner owns the model
// bytes until close so a failed GPU context can be replaced without a download.
export async function openLandmarker({ assets = localAssets, cpuOnly = false, signal,
  sdkLoader = () => import(assets.module),
  loadBytes = async () => {
    // Only the pinned Google download can cross origins. The local
    // playground continues to require a same-origin model.
    const response = await fetch(assets.model, {
      signal, credentials: 'omit', mode: assets.model === model.url ? 'cors' : 'same-origin',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error('Hand model unavailable. Run npm run model.');
    return verifyModel(new Uint8Array(await response.arrayBuffer()));
  },
} = {}) {
  const [{ FilesetResolver, HandLandmarker }, bytes] = await Promise.all([sdkLoader(), loadBytes()]);
  signal?.throwIfAborted();
  // The document loader injects classic scripts. Module workers need the ESM loader.
  const inWorker = typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope;
  const files = await FilesetResolver.forVisionTasks(assets.wasm, inWorker);
  let delegate, task, closed = false;
  async function create(backend) {
    signal?.throwIfAborted();
    if (closed) throw new DOMException('Tracker closed', 'AbortError');
    const runner = await HandLandmarker.createFromOptions(files, {
      baseOptions: { delegate: backend, modelAssetBuffer: bytes.slice() },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    });
    if (closed || signal?.aborted) {
      runner.close();
      throw new DOMException('Tracker closed', 'AbortError');
    }
    delegate = backend;
    task = runner;
  }
  if (!cpuOnly) {
    try { await create('GPU'); }
    catch (error) { if (signal?.aborted) throw error; }
  }
  if (!task) await create('CPU');

  return {
    get delegate() { return delegate; },
    execution: 'main',
    async detect(source, timestamp) {
      signal?.throwIfAborted();
      if (closed) throw new DOMException('Tracker closed', 'AbortError');
      const started = performance.now();
      try {
        const hands = unpack(task.detectForVideo(source, timestamp));
        return { hands, inferenceMs: performance.now() - started };
      } catch (error) {
        if (delegate !== 'GPU') throw error;
        task.close();
        task = null;
        await create('CPU');
        // Video may have advanced during recovery. Wait for a new timestamp.
        return { hands: [], inferenceMs: 0, recovering: true };
      }
    },
    close() {
      closed = true;
      task?.close();
      task = null;
    },
  };
}
