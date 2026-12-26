/**
 * Photosensitive safety: every full-frame luminance jump (signal loss, strobes) must ask here.
 * Safe mode allows at most 3 per second, spaced >= 250 ms (WCAG 2.3.1 general flash threshold).
 */
export class FlashGate {
  private times: number[] = [];
  allow(t: number, safe: boolean): boolean {
    const max = safe ? 3 : 8;
    this.times = this.times.filter((x) => t - x < 1);
    if (this.times.length >= max) return false;
    if (safe && this.times.length && t - this.times[this.times.length - 1] < 0.25) return false;
    this.times.push(t);
    return true;
  }
}
