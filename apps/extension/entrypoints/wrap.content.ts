import { defineContentScript } from 'wxt/utils/define-content-script';
import { wrapGetUserMedia } from '../src/camera-wrap';

// Runs in the page's MAIN world so it can patch the page's own
// navigator.mediaDevices.getUserMedia. Works on ANY site that opens the
// webcam (Meet, Zoom, Teams, Messenger, WhatsApp Web, OmeTV, ...).
// Spike commit 2: straight passthrough through a canvas (no crop yet -
// the crop/compositor lands in Stage C). Fail-open by design.
export default defineContentScript({
  matches: ['<all_urls>'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    const md = navigator.mediaDevices;
    if (!md || typeof md.getUserMedia !== 'function') return;
    if ((window as unknown as { __panoqWrapped?: boolean }).__panoqWrapped) return;
    (window as unknown as { __panoqWrapped?: boolean }).__panoqWrapped = true;

    const processVideoTrack = (track: MediaStreamTrack): MediaStreamTrack | null => {
      try {
        const video = document.createElement('video');
        video.muted = true;
        video.srcObject = new MediaStream([track]);
        void video.play().catch(() => undefined);
        const canvas = document.createElement('canvas');
        const draw = () => {
          if (track.readyState === 'ended') return;
          if (video.videoWidth > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            canvas.getContext('2d')?.drawImage(video, 0, 0);
          }
          requestAnimationFrame(draw);
        };
        draw();
        return canvas.captureStream(30).getVideoTracks()[0] ?? null;
      } catch {
        return null;
      }
    };

    const isEnabled = () => document.documentElement.dataset.panoqEnabled !== 'false';

    md.getUserMedia = wrapGetUserMedia(md.getUserMedia.bind(md), {
      processVideoTrack,
      isEnabled,
      createStream: (tracks) => new MediaStream(tracks as MediaStreamTrack[]),
    });
  },
});
