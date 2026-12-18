// Camera wrap: replaces a getUserMedia video track with a canvas-processed
// track, keeping the original audio tracks untouched.
// Fail-open everywhere: any error returns the original stream, so a call
// can never break because of Panoq.

export interface TrackLike {
  kind: string;
  id: string;
  stop: () => void;
}

export interface StreamLike {
  getVideoTracks: () => TrackLike[];
  getAudioTracks: () => TrackLike[];
}

export type GetUserMediaFn = (constraints: MediaStreamConstraints) => Promise<MediaStream>;

export interface WrapDeps<T extends TrackLike> {
  /** Returns a processed video track for the given source track, or null to pass through. */
  processVideoTrack: (track: T) => T | null;
  /** Whether framing is currently enabled. Checked on every call. */
  isEnabled: () => boolean;
  /** Builds the outgoing stream from tracks (injectable for tests). */
  createStream: (tracks: T[]) => MediaStream;
}

/** Wrap getUserMedia so the page receives the processed stream. */
export function wrapGetUserMedia<T extends TrackLike>(
  original: GetUserMediaFn,
  deps: WrapDeps<T>,
): GetUserMediaFn {
  return async (constraints) => {
    const stream = await original(constraints);
    if (!deps.isEnabled()) return stream;
    try {
      const videoTracks = stream.getVideoTracks() as unknown as T[];
      if (videoTracks.length === 0) return stream;
      const video = videoTracks[0]!;
      const processed = deps.processVideoTrack(video);
      if (!processed) return stream;
      const audioTracks = stream.getAudioTracks() as unknown as T[];
      return deps.createStream([processed, ...audioTracks]);
    } catch {
      return stream; // fail-open: never break the call
    }
  };
}
