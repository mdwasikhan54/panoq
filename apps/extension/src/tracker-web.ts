// TrackerWeb: the core Tracker<ImageBitmap> adapter for the extension.
// It talks to the inference-host iframe (spike commit 3) through the
// core VisionClient: one frame in as a transferable ImageBitmap, face
// boxes back. Fail-open everywhere — if the host never becomes ready,
// init still resolves and detect returns null (unknown, NOT "no face":
// the pipeline keeps the last good detections and never feeds
// look-away from an unknown result). The boxes carry no keypoints yet:
// the spike protocol is boxes-only; keypoints land with the gesture
// work if needed.
import { VisionClient, toDetection, type Detection, type FaceBox, type GestureResult, type HostMessage, type Tracker, type TrackerStatus, type VisionTransport } from '@panoq/core';

export interface TrackerWebTransport extends VisionTransport {
  dispose?: () => void;
}

export interface TrackerWebDeps {
  /** Creates the iframe host channel (injectable for tests). */
  createTransport: () => TrackerWebTransport;
  /** Per-detect timeout (default 500 ms, from the VisionClient). */
  timeoutMs?: number;
  /** How long init waits for host-ready before proceeding anyway. */
  readyTimeoutMs?: number;
}

/** Build the real iframe channel for the inference host. Thin wiring:
 *  an invisible iframe + window message routing. Not unit-tested
 *  (needs a DOM); the adapter above it is. */
export function createIframeTransport(iframeUrl: string, doc: Document = document): TrackerWebTransport {
  const iframe = doc.createElement('iframe');
  iframe.src = iframeUrl;
  iframe.style.display = 'none';
  doc.documentElement.appendChild(iframe);
  const listeners: Array<(msg: HostMessage) => void> = [];
  const onMessage = (ev: MessageEvent) => {
    if (ev.source !== iframe.contentWindow) return;
    const msg = ev.data as HostMessage;
    if (msg && typeof msg.type === 'string') listeners.forEach((fn) => fn(msg));
  };
  doc.defaultView?.addEventListener('message', onMessage);
  return {
    postMessage: (msg, transfer) => {
      iframe.contentWindow?.postMessage(msg, '*', transfer);
    },
    addListener: (fn) => {
      listeners.push(fn);
    },
    dispose: () => {
      doc.defaultView?.removeEventListener('message', onMessage);
      iframe.remove();
    },
  };
}

export class TrackerWeb implements Tracker<ImageBitmap> {
  readonly kind = 'web';
  private client: VisionClient | null = null;
  private transport: TrackerWebTransport | null = null;
  private ready = false;
  private readyWaiters: Array<() => void> = [];
  private lastError: string | null = null;
  private detects = 0;
  private detectTimeouts = 0;

  constructor(private deps: TrackerWebDeps) {}

  async init(): Promise<void> {
    if (this.client) return;
    // The host (iframe + worker + wasm + model) can be slow on first
    // load; if it never answers, retry twice with a fresh iframe
    // instead of failing silently forever with detect returning [].
    for (let attempt = 0; attempt < 3; attempt++) {
      this.transport?.dispose?.();
      this.transport = this.deps.createTransport();
      this.transport.addListener((msg) => {
        if (msg.type === 'panoq-host-ready') {
          this.ready = true;
          this.readyWaiters.splice(0).forEach((fn) => fn());
        } else if (msg.type === 'panoq-host-error') {
          this.lastError = msg.message ?? 'worker failed';
        }
      });
      this.client = new VisionClient(this.transport, this.deps.timeoutMs ?? 500);
      await new Promise<void>((resolve) => {
        if (this.ready) return resolve();
        const timer = setTimeout(() => resolve(), this.deps.readyTimeoutMs ?? 2000);
        this.readyWaiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
      if (this.ready) return;
    }
  }

  /** Live health for the popup diagnostics: host ready, last worker
   *  error, and how many detects ran vs timed out. */
  getStatus(): TrackerStatus {
    return {
      ready: this.ready,
      lastError: this.lastError,
      detects: this.detects,
      detectTimeouts: this.detectTimeouts,
    };
  }

  /** Detect faces. Returns null when the answer is unknown — no
   *  client yet, or the host timed out / errored — so the caller can
   *  tell a dead tracker apart from an empty frame. */
  async detect(frame: ImageBitmap): Promise<Detection[] | null> {
    if (!this.client) return null;
    this.detects++;
    const boxes: FaceBox[] | null = await this.client.detect(frame);
    if (boxes === null) {
      this.detectTimeouts++;
      return null;
    }
    return boxes.map((box) => toDetection(box));
  }

  /** Recognise hand gestures on one frame. [] when the recognizer is
   *  not loaded or the frame has no hands — fail-open, never throws. */
  async detectGestures(frame: ImageBitmap): Promise<GestureResult[]> {
    if (!this.client) return [];
    const gestures = await this.client.detectGestures(frame);
    return gestures ?? [];
  }

  async segment(frame: ImageBitmap): Promise<{ mask: Float32Array; width: number; height: number } | null> {
    if (!this.client) return null;
    return this.client.segment(frame);
  }

  dispose(): void {
    this.transport?.dispose?.();
    this.transport = null;
    this.client = null;
    this.ready = false;
  }
}
