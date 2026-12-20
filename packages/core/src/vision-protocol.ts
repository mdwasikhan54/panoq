// Message protocol between the page wrapper (MAIN world) and the
// inference-host iframe, plus a client with timeout + fail-open.
// The frame travels as a transferable ImageBitmap; the host forwards it
// to the vision worker and returns face boxes. Any failure (timeout,
// worker error, no host) resolves to null — the caller frames the
// full picture instead of breaking the call.

export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
}

export interface DetectRequest {
  type: 'panoq-detect';
  id: number;
  bitmap: ImageBitmap;
}

export interface DetectResult {
  type: 'panoq-detect-result';
  id: number;
  boxes: FaceBox[];
}

export interface DetectError {
  type: 'panoq-detect-error';
  id: number;
  message: string;
}

export interface HostReady {
  type: 'panoq-host-ready';
}

export interface HostError {
  type: 'panoq-host-error';
  message: string;
}

/** One recognised hand: the top gesture category + its handedness. */
export interface GestureResult {
  category: string;
  score: number;
  handedness: 'Left' | 'Right' | 'Unknown';
  /** Hand landmarks (normalised 0..1), wrist first; empty when unavailable. */
  landmarks: Array<{ x: number; y: number }>;
}

export interface GestureRequest {
  type: 'panoq-gesture';
  id: number;
  bitmap: ImageBitmap;
}

export interface GestureResultMsg {
  type: 'panoq-gesture-result';
  id: number;
  gestures: GestureResult[];
}

export interface GestureError {
  type: 'panoq-gesture-error';
  id: number;
  message: string;
}

/** One segmentation: the person-confidence mask (0..1 per pixel). */
export interface SegmentResult {
  mask: Float32Array;
  width: number;
  height: number;
}

export interface SegmentRequest {
  type: 'panoq-segment';
  id: number;
  bitmap: ImageBitmap;
}

export interface SegmentResultMsg {
  type: 'panoq-segment-result';
  id: number;
  mask: Float32Array;
  width: number;
  height: number;
}

export interface SegmentError {
  type: 'panoq-segment-error';
  id: number;
  message: string;
}

export type HostMessage =
  | DetectResult
  | DetectError
  | GestureResultMsg
  | GestureError
  | SegmentResultMsg
  | SegmentError
  | HostReady
  | HostError;

export interface VisionTransport {
  postMessage: (msg: DetectRequest | GestureRequest | SegmentRequest, transfer: Transferable[]) => void;
  addListener: (fn: (msg: HostMessage) => void) => void;
}

export class VisionClient {
  private nextId = 1;
  private pending = new Map<
    number,
    {
      resolve: (result: FaceBox[] | GestureResult[] | SegmentResult | null) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  constructor(
    private transport: VisionTransport,
    // A CPU-fallback detect can take over 500 ms; timing it out just
    // to retry is worse than waiting for the real result.
    private timeoutMs = 1500,
  ) {
    transport.addListener((msg) => this.onMessage(msg));
  }

  /** Send one frame for detection. Resolves null on timeout or error. */
  detect(bitmap: ImageBitmap): Promise<FaceBox[] | null> {
    const id = this.nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(null);
      }, this.timeoutMs);
      this.pending.set(id, { resolve: (r) => resolve(r as FaceBox[] | null), timer });
      this.send({ type: 'panoq-detect', id, bitmap }, [bitmap], timer, id, resolve);
    });
  }

  /** Send one frame for person segmentation. Resolves null on timeout or error. */
  segment(bitmap: ImageBitmap): Promise<SegmentResult | null> {
    const id = this.nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(null);
      }, this.timeoutMs);
      this.pending.set(id, { resolve: (r) => resolve(r as SegmentResult | null), timer });
      this.send({ type: 'panoq-segment', id, bitmap }, [bitmap], timer, id, resolve);
    });
  }

  /** Send one frame for gesture recognition. Resolves null on timeout or error. */
  detectGestures(bitmap: ImageBitmap): Promise<GestureResult[] | null> {
    const id = this.nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(null);
      }, this.timeoutMs);
      this.pending.set(id, { resolve: (r) => resolve(r as GestureResult[] | null), timer });
      this.send({ type: 'panoq-gesture', id, bitmap }, [bitmap], timer, id, resolve);
    });
  }

  /**
   * Post one message to the host. A synchronous throw (dead channel,
   * failed transfer) must resolve null — a rejected promise is
   * invisible: the pipeline swallows it, detects climbs, and the
   * diagnostics show no error and no timeout.
   */
  private send<T>(
    msg: DetectRequest | GestureRequest | SegmentRequest,
    transfer: Transferable[],
    timer: ReturnType<typeof setTimeout>,
    id: number,
    resolve: (result: T | null) => void,
  ): void {
    try {
      this.transport.postMessage(msg, transfer);
    } catch {
      clearTimeout(timer);
      this.pending.delete(id);
      resolve(null);
    }
  }

  private onMessage(msg: HostMessage): void {
    if (msg.type === 'panoq-host-ready' || msg.type === 'panoq-host-error') return;
    const p = this.pending.get(msg.id);
    if (!p) return;
    clearTimeout(p.timer);
    this.pending.delete(msg.id);
    if (msg.type === 'panoq-detect-result') p.resolve(msg.boxes);
    else if (msg.type === 'panoq-gesture-result') p.resolve(msg.gestures);
    else if (msg.type === 'panoq-segment-result')
      p.resolve({ mask: msg.mask, width: msg.width, height: msg.height });
    else p.resolve(null);
  }
}
