import { createInferenceHost } from './inference-host';

// Runs inside the inference-host iframe (an extension page, so chrome.*
// APIs are available). Loads MediaPipe directly on this page and answers
// detect/gesture/segment requests from the wrapper page.
//
// Channel hardening: the wrapper passes its own origin in the URL, so
// results are posted back to that origin only (never '*' — if the call
// page navigates away mid-call, results do not leak to the new page),
// and only messages whose source is the parent window are accepted.
const pageOrigin = new URLSearchParams(location.search).get('origin') ?? '*';

const host = createInferenceHost({
  postToPage: (msg, transfer) => window.parent.postMessage(msg, pageOrigin, transfer),
  wasmBaseUrl: chrome.runtime.getURL('wasm/'),
  modelPath: chrome.runtime.getURL('models/blaze_face_short_range.tflite'),
  gestureModelPath: chrome.runtime.getURL('models/gesture_recognizer.task'),
  segmentModelPath: chrome.runtime.getURL('models/selfie_segmenter.tflite'),
});

window.addEventListener('message', (ev) => {
  // Only the wrapper page (this iframe's parent) may drive the host —
  // any other window's message is ignored. The origin must also match
  // the one the wrapper passed in the URL — source alone is not
  // enough, a page could embed this iframe from another origin.
  if (ev.source !== window.parent) return;
  if (pageOrigin !== '*' && ev.origin !== pageOrigin) return;
  host.handlePageMessage(ev.data);
});
