import { defineContentScript } from 'wxt/utils/define-content-script';
import { createSettingsMirror, wrapGetUserMedia } from '../src/camera-wrap';
import { FramingPipeline } from '../src/framing-pipeline';
import { createIframeTransport, TrackerWeb } from '../src/tracker-web';

// Runs in the page's MAIN world so it can patch the page's own
// navigator.mediaDevices.getUserMedia. Works on ANY site that opens the
// webcam (Meet, Zoom, Teams, Messenger, WhatsApp Web, OmeTV, ...).
// Stage C: each camera track gets a live FramingPipeline — face
// tracking via the inference-host iframe, AutoFramer smoothing, WebGL2
// compositor output. Stopping the output track stops the pipeline.
// Fail-open by design: any failure returns the raw camera stream.
export default defineContentScript({
  matches: ['<all_urls>'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    const md = navigator.mediaDevices;
    if (!md || typeof md.getUserMedia !== 'function') return;
    if ((window as unknown as { __panoqWrapped?: boolean }).__panoqWrapped) return;
    (window as unknown as { __panoqWrapped?: boolean }).__panoqWrapped = true;

    const mirror = createSettingsMirror(document);
    const pipelines = new WeakMap<MediaStreamTrack, FramingPipeline>();

    // Per-site override: a hostname the user switched off in the popup
    // frames nothing, even when the master toggle is on.
    const getSettings = () => {
      const s = mirror.getSettings();
      const siteOn = s.sites[location.hostname] ?? true;
      return siteOn ? s : { ...s, framing: { ...s.framing, enabled: false } };
    };

    const processVideoTrack = (track: MediaStreamTrack): MediaStreamTrack | null => {
      try {
        const tracker = new TrackerWeb({
          createTransport: () =>
            createIframeTransport(chrome.runtime.getURL('inference-host.html')),
        });
        const pipeline = new FramingPipeline({
          tracker,
          getSettings,
        });
        const out = pipeline.start(track);
        if (out) pipelines.set(track, pipeline);
        return out;
      } catch {
        return null;
      }
    };

    md.getUserMedia = wrapGetUserMedia(md.getUserMedia.bind(md), {
      processVideoTrack,
      getSettings,
      createStream: (tracks) => new MediaStream(tracks as MediaStreamTrack[]),
      onRelease: (source) => {
        pipelines.get(source)?.stop();
        pipelines.delete(source);
      },
    });
  },
});
