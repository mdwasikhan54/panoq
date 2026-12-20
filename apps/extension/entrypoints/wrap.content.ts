import { defineContentScript } from 'wxt/utils/define-content-script';
import { AudioMonitor } from '../src/audio-monitor';
import { createSettingsMirror, wrapGetUserMedia } from '../src/camera-wrap';
import { ClapToggle } from '../src/clap-toggle';
import { FramingPipeline } from '../src/framing-pipeline';
import { profileForHostname } from '../src/site-compat';
import { PHOTO_EVENT, downloadDataURL, photoFilename } from '../src/photo-booth';
import { createIframeTransport, TrackerWeb } from '../src/tracker-web';

// Runs in the page's MAIN world so it can patch the page's own
// navigator.mediaDevices.getUserMedia. Works on ANY site that opens the
// webcam (Meet, Zoom, Teams, Messenger, WhatsApp Web, OmeTV, ...).
// Stage C: each camera track gets a live FramingPipeline — face
// tracking via the inference-host iframe, AutoFramer smoothing, WebGL2
// compositor output. Stopping the output track stops the pipeline.
// Stage D: double-clap toggles the camera with TRUE release — the
// source track stops (LED off) while the output keeps streaming.
// Fail-open by design: any failure returns the raw camera stream.
// The MAIN world has no chrome.runtime (undefined in the page's
// world), so the inference-host URL comes from the ISOLATED-world
// bridge, which publishes it on <html data-panoq-inference-host-url>.
// Throws when the bridge has not published it yet — the tracker's
// init records the failure and its watchdog retries (by then the
// bridge has run).
export function getInferenceHostUrl(doc: Document = document): string {
  const url = doc.documentElement?.dataset?.panoqInferenceHostUrl;
  if (!url) throw new Error('inference host URL not published by the bridge');
  return url;
}

export default defineContentScript({
  matches: ['<all_urls>'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    const md = navigator.mediaDevices;
    if (!md || typeof md.getUserMedia !== 'function') return;
    if ((window as unknown as { __panoqWrapped?: boolean }).__panoqWrapped) return;
    (window as unknown as { __panoqWrapped?: boolean }).__panoqWrapped = true;
    // DOM marker too: the ISOLATED-world bridge cannot read the page's
    // window, but it can read the DOM — this is how it knows the MAIN
    // world actually loaded (Firefox < 128 has no MAIN world at all).
    document.documentElement.dataset.panoqWrapped = 'true';

    const originalGum = md.getUserMedia.bind(md);
    const mirror = createSettingsMirror(document);
    // Panic key: instantly turn the extension OFF for this page — stop
    // every live pipeline and let all future calls through raw.
    let panicked = false;
    const pipelinesLive = new Set<FramingPipeline>();
    // Photo booth: the bridge forwards the popup's message as a DOM
    // event (the MAIN world cannot hear chrome.runtime). Capture from
    // the first live pipeline and download the framed PNG.
    window.addEventListener(PHOTO_EVENT, () => {
      try {
        if (!mirror.getSettings().features.photoBooth) return;
        const first = pipelinesLive.values().next().value as FramingPipeline | undefined;
        if (!first) return;
        void first.requestPhoto().then((url) => {
          if (url) downloadDataURL(url, photoFilename(new Date()));
        });
      } catch {
        // Never break the page on a photo request.
      }
    });
    document.addEventListener('keydown', (e) => {
      try {
        if (e.code === mirror.getSettings().panicKey && !panicked) {
          panicked = true;
          for (const pipeline of pipelinesLive) pipeline.stop();
          pipelinesLive.clear();
        }
      } catch {
        // Never break the page on a keypress.
      }
    });
    const pipelines = new WeakMap<MediaStreamTrack, FramingPipeline>();
    // Processed output -> source + pipeline (the clap toggle needs both).
    const byOutput = new WeakMap<
      MediaStreamTrack,
      { source: MediaStreamTrack; pipeline: FramingPipeline }
    >();
    // Source -> clap context, torn down when the stream is released.
    const clapBySource = new WeakMap<
      MediaStreamTrack,
      { monitor: AudioMonitor; audioCtx: AudioContext; clone: MediaStreamTrack }
    >();
    let lastVideoConstraints: MediaTrackConstraints | boolean = true;
    // The source the clap toggle deliberately stopped; its ending must
    // NOT release the pipeline — the output keeps streaming black.
    let cameraOffSource: MediaStreamTrack | null = null;

    // Per-site override: a hostname the user switched off in the popup
    // frames nothing, even when the master toggle is on. A panicked
    // page frames nothing at all.
    const getSettings = () => {
      const s = mirror.getSettings();
      const siteOn = s.sites[location.hostname] ?? true;
      if (panicked || !siteOn) return { ...s, framing: { ...s.framing, enabled: false } };
      return s;
    };

    const processVideoTrack = (track: MediaStreamTrack): MediaStreamTrack | null => {
      try {
        const tracker = new TrackerWeb({
          createTransport: () =>
            createIframeTransport(
              getInferenceHostUrl() +
                `?origin=${encodeURIComponent(location.origin)}`,
            ),
        });
        const pipeline = new FramingPipeline({
          tracker,
          getSettings,
          maxOutputHeight: profileForHostname(location.hostname).maxOutputHeight,
        });
        const out = pipeline.start(track);
        if (out) {
          pipelines.set(track, pipeline);
          pipelinesLive.add(pipeline);
          byOutput.set(out, { source: track, pipeline });
        }
        return out;
      } catch {
        return null;
      }
    };

    const setupClap = (tracks: MediaStreamTrack[]) => {
      try {
        if (!getSettings().features.clapToggle) return;
        const video = tracks.find((t) => t.kind === 'video');
        const audio = tracks.find((t) => t.kind === 'audio');
        if (!video || !audio) return;
        const entry = byOutput.get(video);
        if (!entry) return;
        const { source, pipeline } = entry;
        const audioCtx = new AudioContext();
        void audioCtx.resume().catch(() => undefined);
        // Clone the mic track: Meet's mute sets enabled=false on the
        // original, which would silence a monitor on it.
        const clone = audio.clone();
        const src = audioCtx.createMediaStreamSource(new MediaStream([clone]));
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const toggle = new ClapToggle({
          releaseCamera: () => {
            cameraOffSource = source;
            source.stop();
            pipeline.setSourceReleased(true);
          },
          reacquireCamera: async () => {
            try {
              // Original getUserMedia — the wrapped one would recurse.
              const fresh = await originalGum({ video: lastVideoConstraints, audio: false });
              const track = fresh.getVideoTracks()[0];
              if (!track) return null;
              cameraOffSource = null;
              pipeline.setSourceReleased(false, track);
              return track;
            } catch {
              return null;
            }
          },
        });
        const monitor = new AudioMonitor({
          analyser,
          onDoubleClap: () => toggle.handleDoubleClap(),
        });
        monitor.start();
        clapBySource.set(source, { monitor, audioCtx, clone });
      } catch {
        // Clap is a fun feature — never break the call.
      }
    };

    md.getUserMedia = wrapGetUserMedia(originalGum, {
      processVideoTrack,
      getSettings,
      createStream: (tracks) => {
        const stream = new MediaStream(tracks as MediaStreamTrack[]);
        setupClap(tracks as MediaStreamTrack[]);
        return stream;
      },
      onVideoConstraints: (v) => {
        lastVideoConstraints = v;
      },
      isReleaseSuppressed: (source) => source === cameraOffSource,
      onRelease: (source) => {
        const ctx = clapBySource.get(source);
        if (ctx) {
          ctx.monitor.stop();
          ctx.clone.stop();
          void ctx.audioCtx.close().catch(() => undefined);
          clapBySource.delete(source);
        }
        if (cameraOffSource === source) cameraOffSource = null;
        const pipeline = pipelines.get(source);
        if (pipeline) {
          pipeline.stop();
          pipelinesLive.delete(pipeline);
        }
        pipelines.delete(source);
      },
    });
  },
});
