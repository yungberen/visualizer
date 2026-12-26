import { clamp } from '../util/math';
import { type Figure, dist } from './figures';

export const NX = 60, NY = 72, WIDE = 2.1;
/** pieces come in three sizes; a bigger one only fits where the figure is thick */
export const SIZES = [0.052, 0.085, 0.14];
const FIT = [0.65, 0.8, 0.9];

/**
 * Finds places in space that lie inside one figure seen from the front and inside another seen from
 * the side. Both share the height, so for every height any x of the first goes with any z of the second.
 */
export class Carve {
  bottom = 0;
  top = 3.3;
  // per size and figure: how many cells of a row are free up to here
  private rows = SIZES.map(() => [0, 1].map(() => new Uint16Array(NY * (NX + 1))));
  private heights = SIZES.map(() => new Float32Array(NY + 1));
  private field = new Float32Array(NX);

  set(a: Figure, b: Figure, scale = 1) {
    const span = [a, b].map((f) => {
      const y = [...f.bones.flatMap((q) => [q[1] - q[4], q[1] + q[4], q[3] - q[5], q[3] + q[5]]), ...(f.outline ?? []).map((p) => p[1])];
      return [Math.min(...y), Math.max(...y)];
    });
    // both get the same feet and the same crown, or a raised hand would have no partner
    this.bottom = (span[0][0] + span[1][0]) / 2;
    this.top = (span[0][1] + span[1][1]) / 2;
    [a, b].forEach((f, k) => {
      for (let j = 0; j < NY; j++) {
        const y = span[k][0] + ((j + 0.5) / NY) * (span[k][1] - span[k][0]);
        for (let i = 0; i < NX; i++) this.field[i] = dist(f, ((i + 0.5) / NX) * 2 * WIDE - WIDE, y);
        for (let s = 0; s < SIZES.length; s++) {
          const row = this.rows[s][k], o = j * (NX + 1);
          for (let i = 0; i < NX; i++) row[o + i + 1] = row[o + i] + (this.field[i] < (-SIZES[s] * FIT[s]) / scale ? 1 : 0);
        }
      }
    });
    this.bottom *= scale;
    this.top *= scale;
    for (let s = 0; s < SIZES.length; s++) for (let j = 0; j < NY; j++) {
      const wide = (k: number) => this.rows[s][k][j * (NX + 1) + NX], p = wide(0), q = wide(1);
      this.heights[s][j + 1] = this.heights[s][j] + (p && q ? Math.max(p, q) : 0);
    }
    this.scale = scale;
  }
  private scale = 1;

  /** u, v, w from 0 to 1 pick one of the places for a piece of that size; returns the size that did fit */
  place(size: number, u: number, v: number, w: number, out: { [i: number]: number }, o: number) {
    while (size > 0 && this.heights[size][NY] === 0) size--;
    const h = this.heights[size], want = Math.min(v, 0.9999) * h[NY];
    let lo = 0, hi = NY;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (h[m] <= want) lo = m;
      else hi = m;
    }
    const f = clamp((want - h[lo]) / (h[lo + 1] - h[lo] || 1));
    out[o + 1] = this.bottom + ((lo + f) / NY) * (this.top - this.bottom);
    [u, w].forEach((t, k) => {
      const row = this.rows[size][k], b = lo * (NX + 1), n = Math.min(t, 0.9999) * row[b + NX];
      let i = 0;
      while (i < NX - 1 && row[b + i + 1] <= n) i++;
      out[o + k * 2] = (((i + clamp(n - row[b + i])) / NX) * 2 * WIDE - WIDE) * this.scale;
    });
    return size;
  }
}
