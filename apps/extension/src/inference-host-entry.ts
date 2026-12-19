import { createInferenceHost } from './inference-host';

// Runs inside the inference-host iframe (an extension page, so chrome.*
// APIs are available). Spawns the vision worker and relays messages
// between the page and the worker.
const host = createInferenceHost({
  workerFactory: () => new Worker(new URL('./vision-worker.ts', import.meta.url), { type: 'module' }),
  postToPage: (msg) => window.parent.postMessage(msg, '*'),
  wasmBaseUrl: chrome.runtime.getURL('wasm/'),
  modelPath: chrome.runtime.getURL('models/blaze_face_short_range.tflite'),
  gestureModelPath: chrome.runtime.getURL('models/gesture_recognizer.task'),
  segmentModelPath: chrome.runtime.getURL('models/selfie_segmenter.tflite'),
});

window.addEventListener('message', (ev) => {
  host.handlePageMessage(ev.data);
});
