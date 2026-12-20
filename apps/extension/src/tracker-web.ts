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
  /** Per-detect timeout (default 1500 ms — a CPU-fallback detect
   *  can take over 500 ms, and timing it out just to retry is worse
   *  than waiting for the real result). */
  timeoutMs?: number;
  /** How long init waits for host-ready before proceeding anyway
   *  (default 15 s — a first model load on a slow machine needs it;
   *  init is fire-and-forget, so a long wait blocks nothing). */
  readyTimeoutMs?: number;
  /** Delay between background watchdog retries (default 10 s). */
  watchdogDelayMs?: number;
}

/** Build the real iframe channel for the inference host. Thin wiring:
 *  an invisible iframe + window message routing. Not unit-tested
 *  (needs a DOM); the adapter above it is. */
export function createIframeTransport(iframeUrl: string, doc: Document = document): TrackerWebTransport {
  const iframe = doc.createElement('iframe');
  iframe.src = iframeUrl;
  iframe.style.display = 'none';
  doc.documentElement.appendChild(iframe);
  // Frames go to the extension origin only, never '*' — the iframe
  // URL is an extension URL, so its origin is the extension itself.
  const targetOrigin = new URL(iframeUrl, doc.baseURI).origin;
  const listeners: Array<(msg: HostMessage) => void> = [];
  const onMessage = (ev: MessageEvent) => {
    if (ev.source !== iframe.contentWindow) return;
    const msg = ev.data as HostMessage;
    if (msg && typeof msg.type === 'string') listeners.forEach((fn) => fn(msg));
  };
  doc.defaultView?.addEventListener('message', onMessage);
  return {
    postMessage: (msg, transfer) => {
      iframe.contentWindow?.postMessage(msg, targetOrigin, transfer);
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

/** Background recovery attempts after init gives up (B2). */
const MAX_WATCHDOG_RETRIES = 6;

export class TrackerWeb implements Tracker<ImageBitmap> {
  readonly kind = 'web';
  private client: VisionClient | null = null;
  private transport: TrackerWebTransport | null = null;
  private ready = false;
  private readyWaiters: Array<() => void> = [];
  private lastError: string | null = null;
  private detects = 0;
  private detectTimeouts = 0;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogRetries = 0;

  constructor(private deps: TrackerWebDeps) {}

  async init(): Promise<void> {
    if (this.client && this.ready) return;
    if (this.client) {
      // Re-entry while not ready (watchdog): drop the dead channel
      // so the retry starts from a fresh iframe.
      this.transport?.dispose?.();
      this.transport = null;
      this.client = null;
    }
    // The host (iframe + wasm + model) can be slow on first load; if
    // it never answers, retry twice with a fresh iframe. Each attempt
    // waits the full readiness timeout before restarting — a slow
    // load must not be torn down mid-progress (B2).
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        this.transport?.dispose?.();
        this.transport = this.deps.createTransport();
        this.transport.addListener((msg) => {
          if (msg.type === 'panoq-host-ready') {
            this.ready = true;
            this.lastError = null;
            this.readyWaiters.splice(0).forEach((fn) => fn());
          } else if (msg.type === 'panoq-host-error') {
            this.lastError = msg.message ?? 'worker failed';
            // A host error is a final answer for this attempt — wake
            // the readiness wait at once instead of burning the whole
            // 15 s timeout (x3 attempts) before the retry can start.
            this.readyWaiters.splice(0).forEach((fn) => fn());
          }
        });
        this.client = new VisionClient(this.transport, this.deps.timeoutMs ?? 1500);
        await new Promise<void>((resolve) => {
          if (this.ready) return resolve();
          const timer = setTimeout(() => resolve(), this.deps.readyTimeoutMs ?? 15000);
          this.readyWaiters.push(() => {
            clearTimeout(timer);
            resolve();
          });
        });
        if (this.ready) {
          this.clearWatchdog();
          return;
        }
        // The host stayed silent for the whole wait — say so, instead
        // of leaving the diagnostics with "not ready, no error" for
        // the page's lifetime. A real host error (above) is kept.
        if (!this.lastError) this.lastError = 'inference host did not answer';
      }
    } catch (err) {
      // init() used to die here and stay dead silently: start()
      // swallows init's rejection, so the tracker kept no client, no
      // error and no detects forever — while the pipeline loop, the
      // video and the bitmap path all looked healthy (Wasi's Meet
      // tab, v1.0.3: video playing, bitmaps fine, detects 0,
      // trackerError null). Record the failure so the diagnostics
      // name it, and let the watchdog retry — a transient failure
      // (page not ready yet) can recover on the next attempt.
      this.lastError = `init failed: ${err instanceof Error ? err.message : String(err)}`;
    }
    // Still not ready: keep a background watchdog so a tracker that
    // failed to load can recover later instead of staying dead for
    // the page's lifetime (B2). The pipeline runs on meanwhile —
    // detect() returns null (unknown) until the host answers.
    this.scheduleWatchdog();
  }

  /** Schedule one background re-init. Stops once the host is ready
   *  or the retry budget is spent; dispose() clears the timer. */
  private scheduleWatchdog(): void {
    if (this.watchdogTimer !== null || this.ready || this.watchdogRetries >= MAX_WATCHDOG_RETRIES) return;
    this.watchdogRetries++;
    this.watchdogTimer = setTimeout(() => {
      this.watchdogTimer = null;
      if (this.ready) return;
      void this.init().catch(() => undefined);
    }, this.deps.watchdogDelayMs ?? 10000);
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer !== null) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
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
    this.clearWatchdog();
    this.transport?.dispose?.();
    this.transport = null;
    this.client = null;
    this.ready = false;
  }
}
