// ClapToggle: the camera on/off state behind the double-clap gesture.
// Off means TRUE camera release: the source track is stopped, so the
// camera LED goes dark and the hardware is free — while the output
// track keeps streaming (a black frame until the card renderer lands
// in commit 27). On re-acquires the camera with the original
// constraints and hands the fresh track back to the pipeline.
export interface ClapToggleDeps {
  releaseCamera: () => void;
  reacquireCamera: () => Promise<MediaStreamTrack | null>;
  onStateChange?: (cameraOff: boolean) => void;
}

export class ClapToggle {
  private off = false;
  private busy = false;

  constructor(private deps: ClapToggleDeps) {}

  get cameraOff(): boolean {
    return this.off;
  }

  async toggle(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      if (!this.off) {
        this.deps.releaseCamera();
        this.off = true;
        this.deps.onStateChange?.(true);
      } else {
        const track = await this.deps.reacquireCamera();
        if (track) {
          this.off = false;
          this.deps.onStateChange?.(false);
        }
        // Reacquire failed (denied, unplugged): stay off, camera stays released.
      }
    } finally {
      this.busy = false;
    }
  }

  /** Double-clap handler: one entry point, guarded against overlap. */
  handleDoubleClap(): void {
    void this.toggle();
  }
}
