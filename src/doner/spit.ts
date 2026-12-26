import { clamp, lerp, smoothstep } from '../util/math';

export const COLS = 256, ROWS = 64, TALL = 10, GROW = 1.25;
const TAU = Math.PI * 2;
/** the meat without music: narrow below, wide above, round at the ends; h is 0..1 */
export const profile = (h: number) => (0.75 + 1.75 * smoothstep(-0.1, 0.95, h)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (h - 0.93) / 0.07) ** 2)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (0.05 - h) / 0.05) ** 2));

/** The surface of the spit. It turns past the grill, and there the sound is written into it, column by column. */
export class Spit {
  /** per point: how much it stands out, how well done it is */
  data = new Uint8Array(COLS * ROWS * 4);
  turn = 0;
  private last = 0;

  /** angle in the shop to column on the meat */
  col(angle: number) {
    return ((Math.floor(((angle - this.turn) / TAU) * COLS) % COLS) + COLS) % COLS;
  }
  /** where the grill is, all columns that went by since the last call take the spectrum */
  roast(by: number, grill: number, bands: ArrayLike<number>) {
    const from = this.last;
    this.turn += by;
    this.last = Math.floor(((grill - this.turn) / TAU) * COLS);
    const n = Math.min(COLS, from - this.last);
    for (let k = 0; k < n; k++) {
      const c = (((this.last + k) % COLS) + COLS) % COLS;
      for (let y = 0; y < ROWS; y++) {
        const f = (1 - y / (ROWS - 1)) * (bands.length - 1.001), i = Math.floor(f), v = clamp(lerp(bands[i], bands[i + 1], f - i)), j = (y * COLS + c) * 4;
        this.data[j] = this.data[j] * 0.25 + v * 255 * 0.75;
        this.data[j + 1] = Math.min(255, this.data[j + 1] + 60 + 120 * v);
      }
    }
  }
  /** the knife takes what stands out between two heights; gives the radius it had */
  cut(angle: number, h0: number, h1: number, wide = 9) {
    const c = this.col(angle), a = Math.max(0, Math.round(h0 * ROWS)), b = Math.min(ROWS - 1, Math.round(h1 * ROWS));
    const r = this.radius(angle, (h0 + h1) / 2);
    for (let y = a; y <= b; y++) for (let k = -wide; k <= wide; k++) {
      const j = (y * COLS + ((c + k + COLS) % COLS)) * 4, e = 1 - Math.abs(k) / (wide + 1);
      this.data[j] *= 1 - 0.85 * e;
      this.data[j + 1] *= 1 - 0.95 * e;
    }
    return r;
  }
  radius(angle: number, h: number) {
    const y = clamp(Math.round(h * (ROWS - 1)), 0, ROWS - 1);
    return profile(h) + (this.data[(y * COLS + this.col(angle)) * 4] / 255) * GROW;
  }
}
