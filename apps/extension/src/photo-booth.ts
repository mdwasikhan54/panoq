// Photo booth: capture the framed output as a PNG download. The
// pipeline resolves the data URL on the next drawn frame (so a WebGL
// canvas is read while its buffer is still live); this module only
// owns the filename and the download itself.
export const PHOTO_EVENT = 'panoq:photo';

/** panoq-2026-12-19-120500.png — local time, no separators that break files. */
export function photoFilename(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `panoq-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.png`
  );
}

/** Trigger a browser download of a data URL. No-op if the URL is empty. */
export function downloadDataURL(url: string, filename: string): void {
  if (!url) return;
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
