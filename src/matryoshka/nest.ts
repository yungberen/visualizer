import { clamp, smoothstep } from '../util/math';

/** outline of a doll standing at y 0: radius, height; it opens at SPLIT */
export const LINE: [number, number][] = [[0.56, 0], [0.62, 0.05], [0.74, 0.35], [0.79, 0.68], [0.76, 0.95], [0.66, 1.18], [0.53, 1.33], [0.5, 1.45], [0.53, 1.62], [0.5, 1.82], [0.39, 1.98], [0.21, 2.08], [0, 2.11]];
export const SPLIT = 0.9, THICK = 0.045, ROW = 7;
const cat = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
/** smooth radius at a height */
export function radius(y: number) {
  let i = 0;
  while (i < LINE.length - 2 && LINE[i + 1][1] < y) i++;
  const at = (k: number) => LINE[clamp(k, 0, LINE.length - 1)][0], t = clamp((y - LINE[i][1]) / (LINE[i + 1][1] - LINE[i][1]));
  return Math.max(0, cat(at(i - 1), at(i), at(i + 1), at(i + 2), t));
}

export const size = (k: number) => 1.5 * 0.79 ** k;
/** where doll k stands in the row; the row is centred on x 0 */
export const HOME = (() => {
  const x = [0];
  for (let k = 1; k < ROW; k++) x.push(x[k - 1] + 0.88 * (size(k - 1) + size(k)));
  const mid = (x[ROW - 1] + 0.8 * size(ROW - 1) - 0.8 * size(0)) / 2;
  return x.map((v) => v - mid);
})();

export interface Place { x: number; y: number; open: number; inside: boolean }
/** The row at packing stage b (0 all out, 1 all in one): the smallest jumps first, and then travels in its new home. */
export function pack(b: number): Place[] {
  const out: Place[] = [], n = ROW - 1, slide = smoothstep(0.1, 1, b) * -HOME[0], t = (k: number) => clamp(b * n - (n - k));
  for (let k = 0; k < ROW; k++) {
    const own = k ? t(k) : 0, open = k < n ? Math.sin(Math.PI * t(k + 1)) ** 0.6 : 0;
    if (!k || own <= 0) out.push({ x: HOME[k] + slide, y: 0, open, inside: false });
    else {
      const to = out[k - 1], from = HOME[k] + slide, u = smoothstep(0, 0.85, own);
      out.push({ x: from + (to.x - from) * u, y: to.y + 4 * u * (1 - u) * (0.75 * size(k - 1) + 0.9), open, inside: own >= 1 });
    }
  }
  return out;
}
