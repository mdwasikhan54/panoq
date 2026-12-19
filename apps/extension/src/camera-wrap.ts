// Camera wrap: replaces a page's getUserMedia video tracks with
// canvas-processed tracks, keeping the original audio untouched.
// Fail-open everywhere: any error returns the original stream, so a
// call can never break because of Panoq.
//
// Two worlds: the MAIN-world wrapper cannot touch chrome.storage, so
// the ISOLATED-world bridge mirrors the settings onto <html> as
// data-panoq-settings (plus a version counter). SettingsMirror reads
// them back and validates them before use.
//
// stop() semantics: the outgoing processed track is the one the page
// holds. Stopping it stops the source track too (releasing the camera)
// and runs onRelease once, so the compositor can free its canvas and
// animation loop. If the source track ends first (camera unplugged),
// the processed track ends with it.
import { DEFAULT_SETTINGS, validateSettings, type PanoqSettings } from '@panoq/core';

export interface TrackLike {
  kind: string;
  id: string;
  readyState?: string;
  onended?: ((ev: Event) => void) | null;
  stop: () => void;
}

export interface StreamLike {
  getVideoTracks: () => TrackLike[];
  getAudioTracks: () => TrackLike[];
}

export type GetUserMediaFn = (constraints: MediaStreamConstraints) => Promise<MediaStream>;

export interface DocumentLike {
  documentElement: {
    getAttribute(name: string): string | null;
    setAttribute(name: string, value: string): void;
  };
}

export const SETTINGS_ATTR = 'data-panoq-settings';
export const SETTINGS_VERSION_ATTR = 'data-panoq-settings-version';

/** Bridge side: write settings onto <html> and bump the version.
 *  Only the CURRENT site's flag is written — the full sites map
 *  would expose the user's per-site choices for every other site to
 *  any script on this page. The wrapper only ever needs this page's
 *  flag, so that is all it gets. */
export function applySettingsToDocument(doc: DocumentLike, settings: PanoqSettings, host: string): void {
  const siteOn = settings.sites[host] ?? true;
  const shared: PanoqSettings = { ...settings, sites: { [host]: siteOn } };
  doc.documentElement.setAttribute(SETTINGS_ATTR, JSON.stringify(shared));
  const version = Number(doc.documentElement.getAttribute(SETTINGS_VERSION_ATTR) ?? '0') || 0;
  doc.documentElement.setAttribute(SETTINGS_VERSION_ATTR, String(version + 1));
}

/** Wrapper side: read settings from <html>, cached by version.
 *  Bad or missing data falls back to the defaults — never throws. */
export function createSettingsMirror(doc: DocumentLike): { getSettings(): PanoqSettings } {
  let cachedVersion: string | null = null;
  let cached: PanoqSettings = { ...DEFAULT_SETTINGS };
  return {
    getSettings() {
      const version = doc.documentElement.getAttribute(SETTINGS_VERSION_ATTR);
      if (version !== null && version === cachedVersion) return cached;
      const raw = doc.documentElement.getAttribute(SETTINGS_ATTR);
      if (raw === null) {
        cachedVersion = version;
        cached = { ...DEFAULT_SETTINGS };
        return cached;
      }
      try {
        cached = validateSettings(JSON.parse(raw) as Partial<PanoqSettings>);
      } catch {
        cached = { ...DEFAULT_SETTINGS };
      }
      cachedVersion = version;
      return cached;
    },
  };
}

export interface WrapDeps<T extends TrackLike> {
  /** Returns a processed video track for the given source track, or null to pass through. */
  processVideoTrack: (track: T) => T | null;
  /** Current settings. Checked on every call; framing.enabled gates processing. */
  getSettings: () => PanoqSettings;
  /** Builds the outgoing stream from tracks (injectable for tests). */
  createStream: (tracks: T[]) => MediaStream;
    /** Runs once when a processed track is released (stopped or source ended). */
  onRelease?: (source: T) => void;
  /** Reports the video constraints of each wrapped call (clap re-acquire needs them). */
  onVideoConstraints?: (video: MediaTrackConstraints | boolean) => void;
  /** When true for a source, that source ending does NOT release the
   *  pipeline — the clap toggle stopped it on purpose and the output
   *  keeps streaming. A real stop of the processed track always releases. */
  isReleaseSuppressed?: (source: T) => boolean;
}

/** Wrap getUserMedia so the page receives the processed stream. */
export function wrapGetUserMedia<T extends TrackLike>(
  original: GetUserMediaFn,
  deps: WrapDeps<T>,
): GetUserMediaFn {
  return async (constraints) => {
    const stream = await original(constraints);
    let settings: PanoqSettings;
    try {
      settings = deps.getSettings();
    } catch {
      return stream;
    }
    if (!settings.framing.enabled) return stream;
    try {
      if (constraints.video !== undefined) deps.onVideoConstraints?.(constraints.video);
      const videoTracks = stream.getVideoTracks() as unknown as T[];
      if (videoTracks.length === 0) return stream;
      const audioTracks = stream.getAudioTracks() as unknown as T[];
      const out: T[] = [];
      for (const video of videoTracks) {
        if (video.readyState === 'ended') {
          out.push(video);
          continue;
        }
        const processed = deps.processVideoTrack(video);
        if (!processed) {
          out.push(video);
          continue;
        }
        out.push(wrapProcessedTrack(processed, video, deps));
      }
      return deps.createStream([...out, ...audioTracks]);
    } catch {
      return stream; // fail-open: never break the call
    }
  };
}

/** The outgoing track: stopping it releases the source and the
 *  compositor, exactly once. A source that ends does the same. */
function wrapProcessedTrack<T extends TrackLike>(processed: T, source: T, deps: WrapDeps<T>): T {
  let released = false;
  const originalStop = processed.stop.bind(processed);
  const release = (fromSourceEnd: boolean) => {
    if (released) return;
    // Suppression only covers the source-ended path: the clap toggle
    // stopped the camera on purpose. A real stop always releases, or
    // the page would think the camera is off while the pipeline leaks.
    if (fromSourceEnd && deps.isReleaseSuppressed?.(source)) return;
    released = true;
    try {
      originalStop();
    } catch {
      // already stopped — still release the rest
    }
    try {
      source.stop();
    } catch {
      // already stopped
    }
    try {
      deps.onRelease?.(source);
    } catch {
      // never break the call
    }
  };
  const prevOnEnded = source.onended ?? null;
  source.onended = (ev) => {
    try {
      prevOnEnded?.(ev);
    } catch {
      // ignore a throwing handler
    }
    release(true);
  };
  processed.stop = () => release(false);
  return processed;
}
