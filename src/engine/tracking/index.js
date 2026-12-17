import { openLandmarker, localAssets } from './mediapipe.js';

const cancelled = () => new DOMException('Tracker closed', 'AbortError');

async function openWorker(options, signal) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  let pending, delegate, closed = false, failure;
  function fail(error) {
    failure = error;
    pending?.reject(error);
  }
  worker.onmessage = ({ data }) => {
    if (data.type === 'error') return fail(new Error(data.message));
    delegate = data.delegate;
    pending?.resolve(data.result);
  };
  worker.onerror = event => {
    event.preventDefault();
    fail(new Error(event.message || 'Worker unavailable'));
  };
  worker.onmessageerror = () => fail(new Error('Frame transfer failed'));

  // Only the frame pump sends work. Never queue a second image in the worker.
  function send(message, transfer, timeout) {
    if (closed || failure) return Promise.reject(failure ?? cancelled());
    if (pending) return Promise.reject(new Error('Worker is busy'));
    let timer;
    return new Promise((resolve, reject) => {
      pending = { resolve, reject };
      timer = setTimeout(() => reject(new Error('Worker timed out')), timeout);
      worker.postMessage(message, transfer);
    }).finally(() => {
      clearTimeout(timer);
      pending = null;
    });
  }
  function close() {
    if (closed) return;
    closed = true;
    signal?.removeEventListener('abort', close);
    fail(cancelled());
    // Termination also releases WASM/graphics resources during hung initialization.
    worker.terminate();
  }
  signal?.addEventListener('abort', close, { once: true });
  try {
    signal?.throwIfAborted();
    await send({ type: 'init', options }, [], 15000);
  } catch (error) {
    close();
    throw error;
  }
  return {
    get delegate() { return delegate; },
    execution: 'worker',
    async detect(source, timestamp) {
      const bitmap = await createImageBitmap(source);
      try {
        return await send({ type: 'detect', bitmap, timestamp }, [bitmap], 3000);
      } finally {
        bitmap.close(); // also safe after transfer
      }
    },
    close,
  };
}

export async function createTracker({ preferWorker = true, cpuOnly = false, assets = localAssets,
  signal, mainFactory = openLandmarker, workerFactory = openWorker,
  workerCapable = typeof Worker === 'function' && typeof createImageBitmap === 'function'
    && typeof OffscreenCanvas === 'function',
} = {}) {
  signal?.throwIfAborted();
  const options = { assets, cpuOnly };
  const main = () => mainFactory({ ...options, signal });
  let runner, closed = false;
  if (preferWorker && workerCapable) {
    try { runner = await workerFactory(options, signal); }
    catch { signal?.throwIfAborted(); }
  }
  runner ??= await main();

  return {
    get delegate() { return runner.delegate; },
    get execution() { return runner.execution; },
    async detect(source, timestamp) {
      if (closed) throw cancelled();
      try { return await runner.detect(source, timestamp); }
      catch (error) {
        if (closed || signal?.aborted || runner.execution !== 'worker') throw error;
        runner.close();
        runner = await main();
        if (closed || signal?.aborted) {
          runner.close();
          throw cancelled();
        }
        return { hands: [], inferenceMs: 0, recovering: true };
      }
    },
    close() {
      if (closed) return;
      closed = true;
      runner.close();
    },
  };
}
