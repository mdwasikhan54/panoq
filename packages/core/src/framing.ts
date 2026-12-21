// Framing math: from face boxes + frame size to the crop rect the
// compositor draws. Pure functions — no DOM, no GPU — so every case is
// unit-tested with exact numbers. Coordinates are pixels in frame space.
import type { FaceBox } from './vision-protocol';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameSize {
  width: number;
  height: number;
}

export interface FramingOptions {
  /** How far the window may pan from the frame centre, as a fraction
   *  of the frame size per side (0.10 = up to 10% each way). The window
   *  is the frame shrunk by twice this fraction, so the pan always has
   *  room to move in. 0 = the full frame, never moves. */
  panRange: number;
  /** 1 = the pan window as-is; >1 = a smaller window (user zoom). The
   *  window size never depends on the face — only its position does. */
  zoom: number;
  /** 0 = snap to target instantly; 1 = never move. Applied per frame. */
  smoothing: number;
  /** Width / height of the output (e.g. 1280/720). The crop is fitted to it. */
  outputAspect: number;
}

export const DEFAULT_FRAMING: FramingOptions = {
  panRange: 0.1,
  zoom: 1,
  smoothing: 0.35,
  outputAspect: 1280 / 720,
};

/** Union of all face boxes, or null when there is no face. */
export function unionBox(boxes: FaceBox[]): Rect | null {
  if (boxes.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.width);
    y1 = Math.max(y1, b.y + b.height);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** Expand a rect around its centre by a factor (1 = unchanged). */
export function expandRect(rect: Rect, factor: number): Rect {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const width = rect.width * factor;
  const height = rect.height * factor;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

/** Fit a rect to an aspect ratio by expanding its shorter side. */
export function fitAspect(rect: Rect, aspect: number): Rect {
  const current = rect.width / rect.height;
  if (Math.abs(current - aspect) < 1e-9) return { ...rect };
  if (current < aspect) {
    // Too tall: widen.
    const width = rect.height * aspect;
    return { x: rect.x - (width - rect.width) / 2, y: rect.y, width, height: rect.height };
  }
  // Too wide: heighten.
  const height = rect.width / aspect;
  return { x: rect.x, y: rect.y - (height - rect.height) / 2, width: rect.width, height };
}

/** Shrink a rect to fit inside the frame, preserving its aspect.
 *  clampRectToFrame below shrinks width and height independently,
 *  which breaks the aspect when only one side overflows — so fit the
 *  aspect first, shrink proportionally here, then clamp position. */
export function fitInsideFrame(rect: Rect, frame: FrameSize): Rect {
  const scale = Math.min(1, frame.width / rect.width, frame.height / rect.height);
  if (scale >= 1) return { ...rect };
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const width = rect.width * scale;
  const height = rect.height * scale;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

/** Clamp a rect inside the frame, shrinking it if it is larger. */
export function clampRectToFrame(rect: Rect, frame: FrameSize): Rect {
  const width = Math.min(rect.width, frame.width);
  const height = Math.min(rect.height, frame.height);
  const x = Math.min(Math.max(rect.x, 0), frame.width - width);
  const y = Math.min(Math.max(rect.y, 0), frame.height - height);
  return { x, y, width, height };
}

/** Pan for a face offset from the frame centre: nothing inside the
 *  dead zone, then proportional up to the max pan. */
function panAmount(offset: number, dead: number, max: number): number {
  const beyond = Math.abs(offset) - dead;
  if (beyond <= 0) return 0;
  return Math.sign(offset) * Math.min(beyond, max);
}

/** The crop rect to aim for this frame. The window is a fixed size —
 *  the frame shrunk by the pan range (and the user zoom) — and only
 *  its POSITION follows the face, with a dead zone: while the face
 *  stays near the frame centre the window does not move at all; once
 *  the face moves past the dead zone (half the pan range) the window
 *  pans after it, up to panRange each way from the frame centre, so
 *  the room stays in view and the frame only moves when the person
 *  moves toward the edge. No face = the centred window (the frame
 *  holds still). */
export function computeTargetRect(frame: FrameSize, face: Rect | null, opts: FramingOptions): Rect {
  const windowWidth = (frame.width * (1 - 2 * opts.panRange)) / opts.zoom;
  const windowHeight = (frame.height * (1 - 2 * opts.panRange)) / opts.zoom;
  const window = fitInsideFrame(
    fitAspect({ x: 0, y: 0, width: windowWidth, height: windowHeight }, opts.outputAspect),
    frame,
  );
  const maxPanX = opts.panRange * frame.width;
  const maxPanY = opts.panRange * frame.height;
  const faceCx = face ? face.x + face.width / 2 : frame.width / 2;
  const faceCy = face ? face.y + face.height / 2 : frame.height / 2;
  const cx = frame.width / 2 + panAmount(faceCx - frame.width / 2, maxPanX / 2, maxPanX);
  const cy = frame.height / 2 + panAmount(faceCy - frame.height / 2, maxPanY / 2, maxPanY);
  return clampRectToFrame(
    { x: cx - window.width / 2, y: cy - window.height / 2, width: window.width, height: window.height },
    frame,
  );
}

/** Ease the current rect toward the target. alpha 0 = frozen, 1 = snap. */
export function smoothRect(prev: Rect, target: Rect, smoothing: number): Rect {
  const alpha = 1 - smoothing;
  const lerp = (a: number, b: number) => a + (b - a) * alpha;
  return {
    x: lerp(prev.x, target.x),
    y: lerp(prev.y, target.y),
    width: lerp(prev.width, target.width),
    height: lerp(prev.height, target.height),
  };
}
