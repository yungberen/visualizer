import { rng } from '../util/math';

export const SHERDS = 56, RIVALS = 6, TAU = Math.PI * 2;
/** half outline of the amphora: radius, height */
const LINE: [number, number][] = [[1.35, 0], [1.42, 0.28], [0.98, 0.5], [0.86, 0.75], [1.35, 1.5], [2.1, 2.8], [2.68, 4.2], [2.9, 5.4], [2.72, 6.4], [2.05, 7.2], [1.32, 7.6], [1.12, 8.1], [1.12, 8.8], [1.34, 9.25], [1.72, 9.45], [1.76, 9.85], [1.66, 10]];
/** smooth outline at 0..1: radius, height, length along the outline */
const TABLE = (() => {
  const out: [number, number, number][] = [], n = 40;
  let len = 0;
  for (let i = 0; i < LINE.length - 1; i++) for (let k = 0; k < n; k++) {
    const p = [LINE[Math.max(0, i - 1)], LINE[i], LINE[i + 1], LINE[Math.min(LINE.length - 1, i + 2)]], t = k / n;
    const c = (j: 0 | 1) => 0.5 * (2 * p[1][j] + (p[2][j] - p[0][j]) * t + (2 * p[0][j] - 5 * p[1][j] + 4 * p[2][j] - p[3][j]) * t * t + (3 * p[1][j] - p[0][j] - 3 * p[2][j] + p[3][j]) * t * t * t);
    const x = c(0), y = c(1), last = out[out.length - 1];
    if (last) len += Math.hypot(x - last[0], y - last[1]);
    out.push([x, y, len]);
  }
  return out;
})();
export const LONG = TABLE[TABLE.length - 1][2], WIDE = TAU * 2.4;
export function outline(s: number): { r: number; y: number; nr: number; ny: number } {
  let i = 1;
  while (i < TABLE.length - 1 && TABLE[i][2] < s) i++;
  const a = TABLE[i - 1], b = TABLE[i], t = Math.min(1, Math.max(0, (s - a[2]) / (b[2] - a[2]))), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { r: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, nr: (b[1] - a[1]) / l, ny: -(b[0] - a[0]) / l };
}
/** clay does not break in straight lines; the same bend is in the shader, and it closes round the vase */
const K = TAU / WIDE;
export const warp = (x: number, y: number): [number, number] => [x + 0.16 * Math.sin(y * 3.1 + 1.3) + 0.07 * Math.sin(y * 8.7), y + 0.16 * Math.sin(x * K * 7) + 0.06 * Math.sin(x * K * 19 + 0.7)];
const far = (ax: number, ay: number, bx: number, by: number) => {
  let d = Math.abs(ax - bx) % WIDE;
  if (d > WIDE / 2) d = WIDE - d;
  return Math.hypot(d, ay - by);
};

/** The vase as patches. A patch on a break is there once for every sherd it belongs to; the shader cuts it exactly. */
export function smash(nx = 144, ny = 100) {
  const R = rng(23), seeds: [number, number][] = [];
  // far from each other, so that no piece is a splinter
  while (seeds.length < SHERDS) {
    let best: [number, number] = [0, 0], d = -1;
    for (let k = 0; k < 7; k++) {
      const c: [number, number] = [R() * WIDE, R() * LONG], m = Math.min(9, ...seeds.map((s) => far(c[0], c[1], s[0], s[1])));
      if (m > d) [best, d] = [c, m];
    }
    seeds.push(best);
  }
  const owner = (x: number, y: number) => {
    const [a, b] = warp(x, y);
    let k = 0, d = 1e9;
    seeds.forEach((s, i) => {
      const e = far(a, b, s[0], s[1]);
      if (e < d) [k, d] = [i, e];
    });
    return k;
  };
  const pos: number[] = [], nor: number[] = [], own: number[] = [], rival: number[][] = Array.from({ length: RIVALS / 2 }, () => []), index: number[] = [];
  const middle = seeds.map(() => [0, 0, 0, 0]);
  const near = (v: number, to: number) => (v - to > WIDE / 2 ? v - WIDE : to - v > WIDE / 2 ? v + WIDE : v);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x0 = (i / nx) * WIDE, x1 = ((i + 1) / nx) * WIDE, y0 = (j / ny) * LONG, y1 = ((j + 1) / ny) * LONG, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, ids = new Set<number>();
    for (let a = 0; a <= 3; a++) for (let b = 0; b <= 3; b++) ids.add(owner(x0 + ((x1 - x0) * a) / 3, y0 + ((y1 - y0) * b) / 3));
    const [wx, wy] = warp(cx, cy), order = seeds.map((s, k) => ({ k, d: far(wx, wy, s[0], s[1]) })).sort((a, b) => a.d - b.d);
    for (const id of ids) {
      const others = order.filter((o) => o.k !== id).slice(0, RIVALS), base = pos.length / 4;
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
        const o = outline(y);
        pos.push(x, o.r, o.y, y);
        nor.push(o.nr, o.ny);
        own.push(near(seeds[id][0], wx), seeds[id][1], id);
        others.forEach((q, k) => rival[Math.floor(k / 2)].push(near(seeds[q.k][0], wx), seeds[q.k][1]));
      }
      index.push(base, base + 2, base + 1, base, base + 3, base + 2);
      const o = outline(cy), w = cx * K, m = middle[id];
      m[0] += Math.cos(w) * o.r;
      m[1] += o.y;
      m[2] += Math.sin(w) * o.r;
      m[3]++;
    }
  }
  return { seeds, owner, pos, nor, own, rival, index, middle: middle.map((m) => [m[0] / m[3], m[1] / m[3], m[2] / m[3]]) };
}
