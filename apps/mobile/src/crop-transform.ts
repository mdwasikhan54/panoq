// Crop transform for the framed preview: the cover-fit math that makes
// the AutoFramer target rect fill the frame. The Skia worklet applies
// the same math inline (worklets cannot call imported functions), so
// keep the two in sync — the tests below pin this implementation.
export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CropTransform {
  /** Scale applied first. */
  scale: number;
  /** Top-left of the target in frame pixels (translated after scaling). */
  translateX: number;
  translateY: number;
}

export function cropTransform(
  target: NormalizedRect,
  frameWidth: number,
  frameHeight: number,
): CropTransform {
  const tw = Math.max(target.width * frameWidth, 1);
  const th = Math.max(target.height * frameHeight, 1);
  const scale = Math.max(frameWidth / tw, frameHeight / th);
  return {
    scale,
    translateX: target.x * frameWidth,
    translateY: target.y * frameHeight,
  };
}
