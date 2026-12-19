import { createInferenceHost } from './inference-host';

// Runs inside the inference-host iframe (an extension page, so chrome.*
// APIs are available). Loads MediaPipe directly on this page and answers
// detect/gesture/segment requests from the wrapper page.
const host = createInferenceHost({
  postToPage: (msg, transfer) => window.parent.postMessage(msg, '*', transfer),
  wasmBaseUrl: chrome.runtime.getURL('wasm/'),
  modelPath: chrome.runtime.getURL('models/blaze_face_short_range.tflite'),
  gestureModelPath: chrome.runtime.getURL('models/gesture_recognizer.task'),
  segmentModelPath: chrome.runtime.getURL('models/selfie_segmenter.tflite'),
});

window.addEventListener('message', (ev) => {
  host.handlePageMessage(ev.data);
});
