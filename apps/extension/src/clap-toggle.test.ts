import { describe, expect, it, vi } from 'vitest';
import { ClapToggle } from './clap-toggle';

describe('ClapToggle', () => {
  it('starts on, releases the camera on the first toggle', async () => {
    const releaseCamera = vi.fn();
    const reacquireCamera = vi.fn(async () => null);
    const toggle = new ClapToggle({ releaseCamera, reacquireCamera });
    expect(toggle.cameraOff).toBe(false);
    await toggle.toggle();
    expect(releaseCamera).toHaveBeenCalledTimes(1);
    expect(toggle.cameraOff).toBe(true);
  });

  it('re-acquires on the second toggle and comes back on', async () => {
    const track = {} as MediaStreamTrack;
    const releaseCamera = vi.fn();
    const reacquireCamera = vi.fn(async () => track);
    const states: boolean[] = [];
    const toggle = new ClapToggle({ releaseCamera, reacquireCamera, onStateChange: (off) => states.push(off) });
    await toggle.toggle();
    await toggle.toggle();
    expect(reacquireCamera).toHaveBeenCalledTimes(1);
    expect(toggle.cameraOff).toBe(false);
    expect(states).toEqual([true, false]);
  });

  it('stays off when re-acquire fails', async () => {
    const releaseCamera = vi.fn();
    const reacquireCamera = vi.fn(async () => null);
    const toggle = new ClapToggle({ releaseCamera, reacquireCamera });
    await toggle.toggle();
    await toggle.toggle();
    expect(reacquireCamera).toHaveBeenCalledTimes(1);
    expect(toggle.cameraOff).toBe(true);
  });

  it('ignores a toggle while one is already running', async () => {
    let resolveReacquire: (t: MediaStreamTrack | null) => void = () => undefined;
    const releaseCamera = vi.fn();
    const reacquireCamera = vi.fn(
      () => new Promise<MediaStreamTrack | null>((resolve) => (resolveReacquire = resolve)),
    );
    const toggle = new ClapToggle({ releaseCamera, reacquireCamera });
    await toggle.toggle(); // off
    const second = toggle.toggle(); // starts reacquire
    const third = toggle.toggle(); // ignored while busy
    resolveReacquire({} as MediaStreamTrack);
    await second;
    await third;
    expect(reacquireCamera).toHaveBeenCalledTimes(1);
    expect(toggle.cameraOff).toBe(false);
  });
});
