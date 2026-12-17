import { openLandmarker } from './mediapipe.js';

let tracker;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      tracker = await openLandmarker(data.options);
      self.postMessage({ type: 'ready', delegate: tracker.delegate });
    } else if (data.type === 'detect') {
      const result = await tracker.detect(data.bitmap, data.timestamp);
      self.postMessage({ type: 'result', result, delegate: tracker.delegate });
    }
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message });
  } finally {
    data.bitmap?.close();
  }
};
