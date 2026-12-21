// FramingPipeline: the live auto-framing loop for one camera track.
// Video -> (detect at most every 100 ms) -> AutoFramer -> WebGL2
// compositor -> canvas.captureStream output. The tracker starts in the
// background; until it reports faces the AutoFramer holds the full
// frame, so a slow model never breaks the picture. Renderer is chosen
// once at start: WebGL2 if it constructs, plain 2D canvas otherwise.
// A failed GL draw just skips that frame and retries the next one.
// stop() cancels the loop, stops the output track and disposes the
// tracker — the wrapper calls it when the page stops the track.
import {
  AutoFramer,
  BRB_CARD,
  CAMERA_OFF_CARD,
  DEFAULT_AUTO_FRAMER,
  SHIELD_CARD,
  DEFAULT_GESTURE_CONFIGS,
  GestureMachine,
  LookAwayDetector,
  PresenceHold,
  BackgroundPlate,
  SnapDetector,
  tipDistance,
  WaveDetector,
  type CardContent,
  type Detection,
  type PanoqSettings,
  type Rect,
  type Tracker,
} from '@panoq/core';
import { computeOutputSize, DEFAULT_COMPOSITOR, DEFAULT_ENHANCEMENT, WebGLCompositor, type EnhancementParams } from './webgl-compositor';
import { analyzeFrame, enhancementForFrame, smoothEnhancement } from './frame-analyzer';
import { renderCard } from './card-renderer';
import { spotlightDetection } from './spotlight';
import { SnapRenderer } from './snap-renderer';
import { BackgroundEffectRenderer } from './background-effect';
import { powerProfile } from '@panoq/core';
import { ReactionOverlay, renderReaction } from './reactions';
import {
  degradationFor,
  detectIntervalFor,
  SelfBenchmark,
  type DegradationLevel,
} from './benchmark';

export const DETECT_INTERVAL_MS = 100;
export const ANALYZE_INTERVAL_MS = 500;
export const BENCHMARK_WINDOW_MS = 2000;

export interface FramingPipelineDeps {
  tracker: Tracker<ImageBitmap>;
  getSettings: () => PanoqSettings;
  /** Tallest output for this site (Zoom and Teams both cap at 720p).
   *  Defaults to 720. */
  maxOutputHeight?: number;
  /** Override for environments without WebGL2 (tests, fallback). */
  createCompositor?: (canvas: HTMLCanvasElement) => WebGLCompositor | null;
  /** A/B wipe position across the output (0..1); -1 disables it. */
  getWipe?: () => number;
}

export class FramingPipeline {
  private video: HTMLVideoElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private compositor: WebGLCompositor | null = null;
  private outputTrack: MediaStreamTrack | null = null;
  private autoFramer: AutoFramer | null = null;
  private lastFramingKey = '';
  private lastDetections: Detection[] = [];
  /** B1: whether the tracker has ever produced a real (non-null)
   *  result, and whether the latest result is unknown. A dead
   *  tracker must never read as "no face" — unknown is treated as
   *  present, so look-away cannot fire while the tracker is down
   *  or still loading. */
  private trackerHasResult = false;
  private trackerUnknown = true;
  private sourceReleased = false;
  private lookAway = new LookAwayDetector();
  private lookAwayActive = false;
  private cardCanvas: HTMLCanvasElement | null = null;
  private cardKey = '';
  private thumbsUp = new GestureMachine({ kind: 'thumbs-up', ...DEFAULT_GESTURE_CONFIGS['thumbs-up'] });
  private wave = new WaveDetector();
  private palmHold = new PresenceHold({ activateAfterMs: 300, deactivateAfterMs: 300 });
  private shielded = false;
  private pointHold = new PresenceHold({ activateAfterMs: 200, deactivateAfterMs: 300 });
  private spotlight: { x: number; y: number } | null = null;
  private snapDetector = new SnapDetector();
  private snapRenderer: SnapRenderer | null = null;
  private snapActive = false;
  private snapStarting = false;
  private snapEndsAt = 0;
  private plate = new BackgroundPlate();
  private plateCanvas: HTMLCanvasElement | null = null;
  private bgMask: { mask: Float32Array; width: number; height: number } | null = null;
  private lastBgSegment = 0;
  private bgSegmenting = false;
  private bgRenderer: BackgroundEffectRenderer | null = null;
  private photoPending: ((url: string | null) => void) | null = null;
  private photoTimer: ReturnType<typeof setTimeout> | null = null;
  private reaction = new ReactionOverlay();
  private reactionCanvas: HTMLCanvasElement | null = null;
  private reactionEmoji = '';
  private lastGesturePoll = 0;
  private gestureInFlight = false;
  private lastDetect = 0;
  private detectInFlight = false;
  private lastPlayRetry = 0;
  private lastAnalyze = 0;
  private enhancement: EnhancementParams = DEFAULT_ENHANCEMENT;
  private benchmark = new SelfBenchmark();
  private degradation: DegradationLevel = 0;
  private lastFps = 0;
  private lastBenchmarkAt = 0;
  private lastDiagAt = 0;
  private raf = 0;
  private running = false;

  constructor(private deps: FramingPipelineDeps) {}

  /** Start framing a source track. Returns the framed output track, or null to pass through. */
  start(source: MediaStreamTrack): MediaStreamTrack | null {
    try {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = new MediaStream([source]);
      void video.play().catch(() => undefined);
      let canvas = document.createElement('canvas');
      let compositor: WebGLCompositor | null = null;
      try {
        compositor = this.deps.createCompositor
          ? this.deps.createCompositor(canvas)
          : new WebGLCompositor(canvas, DEFAULT_COMPOSITOR);
      } catch {
        compositor = null; // 2D fallback below
        // A canvas that held a failed WebGL context can never give a
        // 2D context (getContext('2d') returns null on it), so the
        // fallback would draw nothing — start over with a fresh one.
        canvas = document.createElement('canvas');
      }
      this.video = video;
      this.canvas = canvas;
      this.compositor = compositor;
      if (!compositor) this.ctx2d = canvas.getContext('2d');
      const out = canvas.captureStream(30).getVideoTracks()[0] ?? null;
      if (!out) return null;
      this.outputTrack = out;
      this.running = true;
      void this.deps.tracker.init().catch(() => undefined);
      this.loop();
      return out;
    } catch {
      return null;
    }
  }

  /**
   * True camera release: drop the video element's source so the loop
   * draws black, or hand it a fresh track to resume. The output track
   * never stops — the call keeps receiving video the whole time.
   */
  /**
   * Capture the next drawn frame as a PNG data URL. Resolves on the
   * next frame (a WebGL canvas must be read while its buffer is live);
   * resolves null if no frame is drawn within 2 s.
   */
  requestPhoto(): Promise<string | null> {
    if (this.photoPending !== null) return Promise.resolve(null);
    return new Promise<string | null>((resolve) => {
      this.photoPending = resolve;
      this.photoTimer = setTimeout(() => {
        if (this.photoPending === resolve) {
          this.photoPending = null;
          resolve(null);
        }
      }, 2000);
    });
  }

  /** Read the output canvas after a draw, resolving a pending capture. */
  private capturePending(): void {
    if (this.photoPending === null) return;
    const resolve = this.photoPending;
    this.photoPending = null;
    if (this.photoTimer !== null) {
      clearTimeout(this.photoTimer);
      this.photoTimer = null;
    }
    try {
      resolve(this.canvas ? this.canvas.toDataURL('image/png') : null);
    } catch {
      resolve(null);
    }
  }

  setSourceReleased(released: boolean, track?: MediaStreamTrack): void {
    this.sourceReleased = released;
    const video = this.video;
    if (!video) return;
    if (released) {
      video.pause();
      video.srcObject = null;
      this.lastDetections = [];
    } else if (track) {
      video.srcObject = new MediaStream([track]);
      void video.play().catch(() => undefined);
      this.autoFramer?.reset();
      this.lastDetections = [];
    }
  }

  /** Draw the card for the current muted state (cached per card + size). */
  private drawCard(card: CardContent): void {
    const canvas = this.canvas;
    if (!canvas) return;
    const key = `${card.title}:${canvas.width}x${canvas.height}`;
    if (!this.cardCanvas || this.cardKey !== key) {
      this.cardCanvas = renderCard(card, canvas.width, canvas.height);
      this.cardKey = key;
    }
    if (this.compositor) {
      const full = { x: 0, y: 0, width: canvas.width, height: canvas.height };
      this.compositor.draw(this.cardCanvas, full, canvas.width, canvas.height, DEFAULT_ENHANCEMENT);
    } else {
      this.ctx2d?.drawImage(this.cardCanvas, 0, 0);
    }
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.raf);
    this.outputTrack?.stop();
    this.outputTrack = null;
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
      this.video = null;
    }
    // Release the GL context too — a new start creates a new one,
    // and browsers cap live contexts per page.
    this.compositor?.dispose();
    this.compositor = null;
    this.ctx2d = null;
    this.deps.tracker.dispose();
  }

  private ensureFramer(fw: number, fh: number, settings: PanoqSettings): AutoFramer {
    const key = `${fw}x${fh}:${settings.framing.panRange}:${settings.framing.zoom}:${settings.framing.smoothing}`;
    if (!this.autoFramer || this.lastFramingKey !== key) {
      const size = computeOutputSize(fw, fh, 1280, this.deps.maxOutputHeight ?? 720);
      this.autoFramer = new AutoFramer({
        ...DEFAULT_AUTO_FRAMER,
        frame: { width: fw, height: fh },
        panRange: settings.framing.panRange,
        zoom: settings.framing.zoom,
        outputAspect: size.width / size.height,
        smoothing: settings.framing.smoothing,
      });
      this.lastFramingKey = key;
    }
    return this.autoFramer;
  }

  private frameCanvas: HTMLCanvasElement | null = null;
  /** createImageBitmap(video) failures, for the diagnostics. A count
   *  that climbs while detects stays 0 means the frame source, not
   *  the tracker, is broken. */
  private bitmapErrors = 0;
  /** WebGL draw failures, for the diagnostics. A count that climbs
   *  while the video freezes means the compositor is failing draws —
   *  draw() returning false used to be ignored silently. */
  private drawErrors = 0;

  /**
   * Await a promise, but give up after `ms` instead of waiting
   * forever. createImageBitmap on a video with no current frame can
   * hang instead of rejecting, which used to wedge detection with
   * detects stuck at 0 and no error anywhere (Wasi's Meet tab,
   * v1.0.2: loop at 61 fps, detects 0, bitmapErrors 0). A rejection
   * counts as "no bitmap" too, so the caller always moves on. A late
   * bitmap is closed so it does not leak.
   */
  private async withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), ms);
    });
    const settled = await Promise.race([
      p.then(
        (v) => {
          clearTimeout(timer);
          return v;
        },
        () => {
          clearTimeout(timer);
          return null;
        },
      ),
      timeout,
    ]);
    if (settled === null) {
      void p.then((v) => (v as unknown as ImageBitmap)?.close?.()).catch(() => undefined);
    }
    return settled;
  }

  /**
   * One frame as a bitmap for detection. createImageBitmap(video) can
   * reject — or hang — even when the video has frames — the pipeline's
   * video element is detached, and on some pages its play() stalls
   * with no current frame to bitmap — so fall back to drawing the
   * video onto a 2D canvas and bitmapping that. Each path gets 500 ms
   * before it is abandoned. Returns null only when both paths fail;
   * the failure is counted so the diagnostics show it instead of
   * failing silently (Wasi's Meet tab, v1.0.1: the loop ran at 61 fps
   * with detects stuck at 0 and no error anywhere).
   */
  private async frameBitmap(video: HTMLVideoElement): Promise<ImageBitmap | null> {
    const direct = await this.withTimeout(createImageBitmap(video), 500);
    if (direct) return direct;
    try {
      if (!this.frameCanvas) this.frameCanvas = document.createElement('canvas');
      const c = this.frameCanvas;
      c.width = video.videoWidth;
      c.height = video.videoHeight;
      const ctx = c.getContext('2d');
      if (!ctx) {
        this.bitmapErrors++;
        return null;
      }
      ctx.drawImage(video, 0, 0);
      const fromCanvas = await this.withTimeout(createImageBitmap(c), 500);
      if (!fromCanvas) this.bitmapErrors++;
      return fromCanvas;
    } catch {
      this.bitmapErrors++;
      return null;
    }
  }

  private loop = (): void => {
    if (!this.running) return;
    // requestAnimationFrame stops firing in a hidden tab — the call
    // would freeze on the last frame. Drive the loop with a timer
    // while hidden (100 ms is plenty for the card/detect cadence).
    this.raf = document.hidden ? window.setTimeout(this.loop, 100) : requestAnimationFrame(this.loop);
    const video = this.video;
    const canvas = this.canvas;
    if (!video || !canvas) return;
    // Camera released: nothing to sense, show the camera-off card.
    // Look-away / shield are NOT checked here — their card decision
    // lives after the sensing below, so a BRB or shield card can clear
    // the moment the face returns or the palm lowers.
    if (this.sourceReleased) {
      this.drawCard(CAMERA_OFF_CARD);
      this.capturePending();
      return;
    }
    if (video.videoWidth === 0) return;
    const fw = video.videoWidth;
    const fh = video.videoHeight;
    const settings = this.deps.getSettings();
    const now = performance.now();
    // Auto-framing off means raw passthrough for a live pipeline too
    // — the toggle used to be read only when a NEW call started
    // (camera-wrap gates new getUserMedia calls), so turning it off
    // mid-call did nothing until the camera was re-opened.
    const framingOn = settings.framing.enabled;
    // The detached video's play() can stall with metadata but no
    // frame (readyState 1) — then createImageBitmap hangs and
    // detection never runs. Re-kick play() while the video has no
    // current frame, at most once a second.
    if (video.readyState < 2 && now - this.lastPlayRetry >= 1000) {
      this.lastPlayRetry = now;
      void video.play().catch(() => undefined);
    }
    const power = powerProfile(settings.lowPower);
    // Low power floors the detect cadence at 200 ms; the degradation
    // ladder can still slow it further.
    const detectInterval = Math.max(detectIntervalFor(this.degradation), power.detectIntervalMs);
    // No current frame, nothing to detect — skip the attempt entirely
    // instead of creating a bitmap promise that can hang.
    if (
      framingOn &&
      video.readyState >= 2 &&
      detectInterval > 0 &&
      now - this.lastDetect >= detectInterval &&
      !this.detectInFlight
    ) {
      this.lastDetect = now;
      this.detectInFlight = true;
      const detectStart = performance.now();
      this.frameBitmap(video)
        .then((bitmap) => {
          if (!bitmap) {
            this.detectInFlight = false;
            return;
          }
          return this.deps.tracker
            .detect(bitmap)
            .then((d) => {
              if (d === null) {
                // Unknown, not "no face": keep the last good
                // detections and leave look-away alone (B1).
                this.trackerUnknown = true;
                return;
              }
              this.trackerUnknown = false;
              this.trackerHasResult = true;
              this.lastDetections = d;
            })
            .catch(() => undefined)
            .finally(() => {
              this.benchmark.recordDetect(performance.now() - detectStart);
              this.detectInFlight = false;
              bitmap.close();
            });
        })
        .catch(() => {
          this.detectInFlight = false;
        });
    }
    // Hand gestures: poll at most every 200 ms, gated on the feature
    // toggles and on the tracker offering gestures at all. One poll
    // feeds both the thumbs-up machine and the wave detector.
    // Snaps are fast (~100 ms), so the poll runs twice as often while
    // snap vanish is on — otherwise the close falls between samples.
    // The poll has persistent gates (low-power hands off, no gesture
    // feature on, tracker without gestures) and transient ones
    // (cadence, in-flight). When a persistent gate closes, the shield
    // and spotlight must clear at once — otherwise the last state
    // sticks forever, because the poll never runs again to clear it.
    const gesturesLive =
      framingOn &&
      power.handsEnabled &&
      (settings.features.thumbsUp ||
        settings.features.wavePan ||
        settings.features.palmShield ||
        settings.features.spotlight ||
        settings.features.snapVanish) &&
      !!this.deps.tracker.detectGestures;
    if (!gesturesLive) {
      this.shielded = false;
      this.spotlight = null;
    }
    const gestureInterval = settings.features.snapVanish ? 100 : 200;
    if (
      gesturesLive &&
      video.readyState >= 2 &&
      now - this.lastGesturePoll >= gestureInterval &&
      !this.gestureInFlight
    ) {
      this.lastGesturePoll = now;
      this.gestureInFlight = true;
      this.frameBitmap(video)
        .then((bitmap) => {
          if (!bitmap) {
            this.gestureInFlight = false;
            return;
          }
          return this.deps.tracker
            .detectGestures!(bitmap)
            .then((gestures) => {
              const list = gestures ?? [];
              if (settings.features.thumbsUp) {
                const top = list.find((g) => g.category === 'Thumb_Up');
                if (this.thumbsUp.update(!!top, top?.score ?? 0, now) === 'triggered') {
                  this.reaction.show('👍', now);
                }
              }
              if (settings.features.wavePan) {
                // Wrist x is landmark 0 of the first hand.
                const wristX = list[0]?.landmarks?.[0]?.x;
                if (wristX !== undefined && this.wave.update(wristX, now) === 'triggered') {
                  // Snap the frame to the face at once, no easing lag.
                  this.autoFramer?.reset();
                  this.reaction.show('👋', now);
                }
              }
              if (settings.features.palmShield) {
                const palm = list.some((g) => g.category === 'Open_Palm' && g.score >= 0.7);
                this.shielded = this.palmHold.update(palm, now);
              } else {
                this.shielded = false;
              }
              if (settings.features.spotlight) {
                // Index fingertip is landmark 8.
                const point = list.find((g) => g.category === 'Pointing_Up' && g.score >= 0.7);
                const tip = point?.landmarks?.[8];
                const active = this.pointHold.update(!!tip, now);
                this.spotlight = active && tip ? { x: tip.x, y: tip.y } : null;
              } else {
                this.spotlight = null;
              }
              if (settings.features.snapVanish && this.deps.tracker.segment) {
                const hand = list[0];
                const thumb = hand?.landmarks?.[4];
                const index = hand?.landmarks?.[8];
                if (
                  thumb &&
                  index &&
                  this.snapDetector.update(tipDistance(thumb, index), now) === 'triggered'
                ) {
                  void this.startSnap(now);
                }
              }
            })
            .catch(() => undefined)
            .finally(() => {
              this.gestureInFlight = false;
              bitmap.close();
            });
        })
        .catch(() => {
          this.gestureInFlight = false;
        });
    }
    // Self-benchmark: every 2 s, re-read the ladder rung from the
    // measured detect time, draw time and fps.
    const fps = this.benchmark.tick(now);
    // A hidden tab loops on a 100 ms timer (~10 fps) — feeding that
    // into the ladder would drop a hidden call to rung 4 (raw
    // passthrough) for throttling that is not real slowness.
    if (fps > 0 && !document.hidden) this.lastFps = fps;
    if (now - this.lastBenchmarkAt >= BENCHMARK_WINDOW_MS) {
      this.lastBenchmarkAt = now;
      const snap = this.benchmark.snapshot(this.lastFps);
      this.degradation = degradationFor(snap);
      this.benchmark.reset();
    }
    // Publish live health for the popup diagnostics (read by the
    // bridge from <html data-panoq-diag>): whether the inference host
    // answered, its last error, faces seen, fps and degradation rung.
    // A dead tracker used to fail silently; now it is visible.
    if (now - this.lastDiagAt >= 2000) {
      this.lastDiagAt = now;
      try {
        const st = this.deps.tracker.getStatus?.();
        document.documentElement.dataset.panoqDiag = JSON.stringify({
          trackerReady: st?.ready ?? false,
          trackerError: st?.lastError ?? null,
          detects: st?.detects ?? 0,
          detectTimeouts: st?.detectTimeouts ?? 0,
          bitmapErrors: this.bitmapErrors,
          drawErrors: this.drawErrors,
          videoReadyState: video.readyState,
          videoPaused: video.paused,
          videoTime: Math.round(video.currentTime * 100) / 100,
          faces: this.lastDetections.length,
          fps: this.lastFps,
          degradation: this.degradation,
          lookAway: this.lookAwayActive,
        });
      } catch {
        // Never break the loop on diagnostics.
      }
    }
    // Look-away mute: a sustained absence mutes the video; the face
    // coming back resumes it. Gated on the feature toggle AND on the
    // tracker actually knowing: look-away only runs after the tracker
    // has produced at least one real result, and never while the
    // latest result is unknown (B1 — a dead or still-loading tracker
    // used to read as "no face" and put a BRB card over a live call).
    if (framingOn && settings.features.lookAwayMute && this.trackerHasResult && !this.trackerUnknown) {
      this.lookAwayActive =
        this.lookAway.update(this.lastDetections.length > 0, now) === 'away';
    } else {
      this.lookAwayActive = false;
    }
    // Card decision AFTER the sensing above: while the face is away or
    // the palm is up, show the card — but detection and gesture polling
    // already ran this frame, so the card clears on its own the moment
    // the face returns or the palm lowers. (This check used to sit at
    // the top of the loop and return before any sensing, so a BRB or
    // shield card, once shown, could never clear without a reload.)
    if (this.lookAwayActive || this.shielded) {
      this.drawCard(this.shielded ? SHIELD_CARD : BRB_CARD);
      this.capturePending();
      return;
    }
    // Background plate: while the room is empty, snapshot the frame
    // so a snap has a real backdrop to dissolve onto.
    if (this.plate.update(this.lastDetections.length === 0, now)) {
      this.capturePlate();
    }
    const framer = this.ensureFramer(fw, fh, settings);
    // Spotlight: while the finger is up, the framer centres on the
    // fingertip instead of the face, then eases back when it lowers.
    const detections =
      this.spotlight !== null
        ? [spotlightDetection(this.spotlight.x, this.spotlight.y, fw, fh)]
        : this.lastDetections;
    const target = framer.update(detections, now / 1000);
    // The output cap is the smallest of the power profile, the
    // site profile and the degradation ladder.
    const maxOutputHeight = Math.min(power.maxOutputHeight, this.deps.maxOutputHeight ?? 720);
    const size =
      this.degradation >= 3
        ? computeOutputSize(fw, fh, 854, Math.min(480, maxOutputHeight))
        : computeOutputSize(fw, fh, 1280, maxOutputHeight);
    // Re-measure the frame twice a second and ease the enhancement
    // values toward the new ones, so the picture never flickers.
    if (now - this.lastAnalyze >= ANALYZE_INTERVAL_MS) {
      this.lastAnalyze = now;
      const analysis = analyzeFrame(video);
      const next = enhancementForFrame(settings.enhancement, analysis);
      this.enhancement = smoothEnhancement(
        this.enhancement,
        this.degradation >= 2 ? { ...next, denoise: 0, sharpen: 0 } : next,
      );
    }
    if (this.degradation >= 4 || !framingOn) {
      // Last rung, or framing switched off mid-call: raw camera, no
      // framing — the call stays intact.
      // Drawn through the active renderer with neutral enhancement,
      // which is visually the raw frame (a 2D canvas cannot be drawn
      // onto a WebGL canvas, so there is no separate 2D path here).
      const full = { x: 0, y: 0, width: fw, height: fh };
      if (this.compositor) {
        if (canvas.width !== size.width || canvas.height !== size.height) {
          this.compositor.setOutputSize(size.width, size.height);
        }
        if (!this.compositor.draw(video, full, fw, fh, DEFAULT_ENHANCEMENT)) this.drawErrors++;
      } else {
        this.draw2D(video, full, size);
      }
      this.capturePending();
      return;
    }
    if (this.snapActive && this.plateCanvas) {
      // Dissolving: the person is gone, so draw the captured room
      // full-frame, then the particles on top — never the live video.
      const full = { x: 0, y: 0, width: fw, height: fh };
      if (this.compositor) {
        if (canvas.width !== size.width || canvas.height !== size.height) {
          this.compositor.setOutputSize(size.width, size.height);
        }
        this.compositor.draw(this.plateCanvas, full, fw, fh, DEFAULT_ENHANCEMENT);
      } else {
        this.draw2D(this.plateCanvas, full, size);
      }
      this.drawReaction(now);
      this.drawSnap(now);
      this.capturePending();
      return;
    }
    // Background effect: re-segment twice a second while it is on.
    if (
      settings.backgroundEffect !== 'off' &&
      !this.snapActive &&
      this.deps.tracker.segment &&
      now - this.lastBgSegment >= power.backgroundSegmentMs
    ) {
      void this.segmentBackground(now);
    }
    const source = this.renderBackground(video, fw, fh, settings);
    if (this.compositor) {
      if (canvas.width !== size.width || canvas.height !== size.height) {
        this.compositor.setOutputSize(size.width, size.height);
      }
      // A false return skips this frame; the next frame retries. A
      // false return that keeps happening is counted, so a frozen
      // video has a visible cause in the diagnostics.
      const drawStart = performance.now();
      // Reduced motion disables the A/B wipe.
      const wipe = settings.reduceMotion ? -1 : (this.deps.getWipe?.() ?? -1);
      if (!this.compositor.draw(source, target, fw, fh, this.enhancement, wipe)) this.drawErrors++;
      this.benchmark.recordDraw(performance.now() - drawStart);
    } else {
      this.draw2D(source, target, size);
    }
    this.drawReaction(now);
    this.drawSnap(now);
    this.capturePending();
  };

  /** Segment the person for the background effect (twice a second
   *  while it is on). Fail-open: a failed segment just leaves the
   *  previous mask — or the raw video when there is none yet. */
  private async segmentBackground(now: number): Promise<void> {
    if (this.bgSegmenting) return;
    const video = this.video;
    const segment = this.deps.tracker.segment;
    if (!video || !segment || video.videoWidth === 0) return;
    this.bgSegmenting = true;
    this.lastBgSegment = now;
    try {
      const bitmap = await createImageBitmap(video);
      try {
        const result = await segment.call(this.deps.tracker, bitmap);
        if (!result) return;
        this.bgMask = { mask: result.mask, width: result.width, height: result.height };
      } finally {
        bitmap.close();
      }
    } catch {
      // Fail-open: the video keeps playing, background unmasked.
    } finally {
      this.bgSegmenting = false;
    }
  }

  /** The background-effect canvas for this frame, or the raw video
   *  when the effect is off, has no mask yet, or a snap is running. */
  private renderBackground(
    video: HTMLVideoElement,
    fw: number,
    fh: number,
    settings: PanoqSettings,
  ): HTMLVideoElement | HTMLCanvasElement {
    if (settings.backgroundEffect === 'off' || this.snapActive) return video;
    if (!this.bgMask || !this.deps.tracker.segment) return video;
    if (!this.bgRenderer) {
      this.bgRenderer = new BackgroundEffectRenderer({
        createCanvas: (w, h) => {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          return c;
        },
      });
    }
    return (
      this.bgRenderer.render(
        video,
        this.bgMask.mask,
        this.bgMask.width,
        this.bgMask.height,
        settings.backgroundEffect,
        fw,
        fh,
      ) ?? video
    );
  }

  /**
   * Start a snap vanish: segment the person, dissolve them into
   * particles. One snap at a time; a snap while one is running is
   * ignored. Fail-open: any failure just leaves the video as-is.
   */
  private async startSnap(now: number): Promise<void> {
    if (this.snapActive || this.snapStarting) return;
    const video = this.video;
    const canvas = this.canvas;
    const segment = this.deps.tracker.segment;
    if (!video || !canvas || !segment || video.videoWidth === 0) return;
    this.snapStarting = true;
    try {
      const bitmap = await createImageBitmap(video);
      try {
        const result = await segment.call(this.deps.tracker, bitmap);
        if (!result) return;
        // Reduced motion: no particle burst — the plate appears
        // as a clean cut and clears after 1.2 s.
        if (this.deps.getSettings().reduceMotion) {
          this.snapEndsAt = now + 1200;
          this.snapActive = true;
          return;
        }
        if (!this.snapRenderer) {
          this.snapRenderer = new SnapRenderer({
            createCanvas: (w, h) => {
              const c = document.createElement('canvas');
              c.width = w;
              c.height = h;
              return c;
            },
          });
        }
        this.snapRenderer.start(
          result.mask,
          result.width,
          result.height,
          video,
          canvas.width,
          canvas.height,
          now,
        );
        this.snapActive = true;
      } finally {
        bitmap.close();
      }
    } catch {
      // Fail-open: the video keeps playing, no dissolve.
    } finally {
      this.snapStarting = false;
    }
  }

  /** Snapshot the current video frame as the background plate. */
  private capturePlate(): void {
    const video = this.video;
    const canvas = this.canvas;
    if (!video || !canvas || video.videoWidth === 0) return;
    if (!this.plateCanvas) this.plateCanvas = document.createElement('canvas');
    this.plateCanvas.width = canvas.width;
    this.plateCanvas.height = canvas.height;
    const ctx = this.plateCanvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, this.plateCanvas.width, this.plateCanvas.height);
  }

  /** Paint the snap particles over the frame, if a dissolve is running.
   *  Reduced motion has no renderer — the plate alone shows until
   *  the cut ends. */
  private drawSnap(now: number): void {
    if (!this.snapActive) return;
    if (!this.snapRenderer) {
      if (now >= this.snapEndsAt) this.snapActive = false;
      return;
    }
    const canvas = this.canvas;
    if (!canvas) return;
    const layer = this.snapRenderer.draw(now);
    if (layer && this.compositor) {
      this.compositor.drawOverlay(layer, 0, 0, canvas.width, canvas.height);
    } else if (layer && this.ctx2d) {
      this.ctx2d.drawImage(layer, 0, 0);
    }
    if (this.snapRenderer.done) this.snapActive = false;
  }

  /** Overlay the active reaction (bottom-right, scaled + faded —
   *  static in reduced motion). */
  private drawReaction(now: number): void {
    const state = this.reaction.current(now, this.deps.getSettings().reduceMotion);
    const canvas = this.canvas;
    if (!state || !canvas) return;
    if (!this.reactionCanvas || this.reactionEmoji !== state.emoji) {
      this.reactionCanvas = renderReaction(state.emoji);
      this.reactionEmoji = state.emoji;
    }
    const base = Math.round(Math.min(canvas.width, canvas.height) * 0.22);
    const size = Math.max(24, Math.round(base * state.scale));
    const x = canvas.width - size - 24;
    const y = canvas.height - size - 24;
    if (this.compositor) {
      this.compositor.drawOverlay(this.reactionCanvas, x, y, size, size);
    } else if (this.ctx2d) {
      this.ctx2d.save();
      this.ctx2d.globalAlpha = state.opacity;
      this.ctx2d.drawImage(this.reactionCanvas, x, y, size, size);
      this.ctx2d.restore();
    }
  }

  private draw2D(
    video: HTMLVideoElement | HTMLCanvasElement,
    target: Rect,
    size: { width: number; height: number },
  ): void {
    const canvas = this.canvas;
    const ctx = this.ctx2d;
    if (!canvas || !ctx) return;
    if (canvas.width !== size.width || canvas.height !== size.height) {
      canvas.width = size.width;
      canvas.height = size.height;
    }
    ctx.drawImage(video, target.x, target.y, target.width, target.height, 0, 0, size.width, size.height);
  }
}
