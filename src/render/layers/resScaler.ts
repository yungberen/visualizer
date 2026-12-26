import { clamp } from '../../util/math';

const MIN = 0.3, MAX = 0.8, STEP = 0.1;

/** Render scale for raymarched layers. If a smaller target did not make frames faster, something else is slow, so undo it. */
export class ResScaler {
  private ema = 16;
  private since = 0;
  /** frame time before the last scale-down, 0 = none pending */
  private lowered = 0;
  private hold = 0;
  constructor(public scale: number) {}

  adapt(frameMs: number) {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return;
    this.ema += (Math.min(frameMs, 100) - this.ema) / 15;
    this.since += frameMs;
    this.hold -= frameMs;
    if (this.since < 1000) return;
    this.since = 0;
    if (this.lowered) {
      const helped = this.ema < this.lowered * 0.95;
      this.lowered = 0;
      if (!helped) {
        this.scale = clamp(this.scale + STEP, MIN, MAX);
        this.hold = 20000;
        return;
      }
    }
    if (this.ema > 20 && this.scale > MIN && this.hold <= 0) {
      this.lowered = this.ema;
      this.scale = clamp(this.scale - STEP, MIN, MAX);
    } else if (this.ema < 14) this.scale = clamp(this.scale + STEP, MIN, MAX);
  }
}
