import { clamp, lerp } from '../util/math';

/** ax, ay, bx, by, radius at a, radius at b */
export type Bone = [number, number, number, number, number, number];
export type P2 = [number, number];
/** a silhouette: thick bones, a closed outline, or both */
export interface Figure { bones: Bone[]; outline?: P2[] }

/** angles: 0 hangs down, positive swings to +x, PI points up */
interface Pose { lean: number; hip: number; ar: P2; al: P2; lr: P2; ll: P2 }
const POSES: Pose[] = [
  { lean: 0, hip: 0, ar: [2.5, 2.8], al: [-2.5, -2.8], lr: [0.4, 0.12], ll: [-0.4, -0.12] },
  { lean: 0.18, hip: -0.16, ar: [2.35, 2.35], al: [-0.95, 0.75], lr: [0.55, 0.2], ll: [-0.12, -0.1] },
  { lean: 0.1, hip: 0.1, ar: [1.6, 1.6], al: [-1.6, -1.6], lr: [1.1, 0], ll: [-0.75, -0.95] },
  { lean: -0.32, hip: -0.05, ar: [1.9, 2.7], al: [-1.7, -2.7], lr: [1.65, 1.5], ll: [-0.08, -0.04] },
  { lean: 0, hip: 0, ar: [1.25, 3], al: [-1.25, -3], lr: [1.1, -0.35], ll: [-1.1, 0.35] },
  { lean: 0.05, hip: 0.18, ar: [1.5, 3.05], al: [-1.5, -0.1], lr: [0.45, -0.25], ll: [-0.4, -0.75] },
  { lean: 0, hip: 0, ar: [2.15, 2.15], al: [-2.15, -2.15], lr: [0.75, 0.75], ll: [-0.75, -0.75] },
  { lean: -0.2, hip: 0.14, ar: [0.9, 2.3], al: [-2.6, -1.5], lr: [0.2, -0.45], ll: [-0.65, -0.2] },
];

/** somebody who hits a new pose on every beat; `who` makes two of them dance differently */
export function dancer(beat: number, who: number): Figure {
  const n = Math.floor(beat), t = beat - n, pick = (k: number) => POSES[((k * 5 + who * 3 + Math.floor(k / 8) * who) % 8 + 8) % 8], a = pick(n - 1), b = pick(n), k = 1 - Math.exp(-9 * t) * Math.cos(t * 9);
  const m = (f: (p: Pose) => number) => lerp(f(a), f(b), k), end = (p: P2, an: number, l: number): P2 => [p[0] + Math.sin(an) * l, p[1] - Math.cos(an) * l];
  const bones: Bone[] = [], bone = (p: P2, q: P2, r: number, s: number) => (bones.push([...p, ...q, r, s]), q);
  const lean = m((p) => p.lean), hip: P2 = [m((p) => p.hip), 1.6], neck = end(hip, Math.PI - lean, 0.92);
  bone(hip, neck, 0.2, 0.25);
  const head = end(neck, Math.PI - lean * 0.4, 0.42);
  bone(neck, head, 0.1, 0.12);
  bones.push([...head, head[0], head[1] + 0.09, 0.225, 0.215]);
  for (const s of [1, -1]) {
    const arm = (i: 0 | 1) => m((p) => (s > 0 ? p.ar : p.al)[i]), leg = (i: 0 | 1) => m((p) => (s > 0 ? p.lr : p.ll)[i]);
    const shoulder: P2 = [neck[0] + s * 0.2, neck[1] - 0.02], elbow = bone(shoulder, end(shoulder, arm(0), 0.6), 0.125, 0.1);
    bone(elbow, end(elbow, arm(1), 0.62), 0.1, 0.085);
    const top: P2 = [hip[0] + s * 0.11, hip[1]], knee = bone(top, end(top, leg(0), 0.78), 0.165, 0.125), foot = bone(knee, end(knee, leg(1), 0.76), 0.125, 0.09);
    bone(foot, [foot[0] + s * 0.2, foot[1] - 0.02], 0.09, 0.075);
  }
  // whoever kneels or kicks still stands on the floor; a bounce on the beat
  const low = Math.min(...bones.map((q) => Math.min(q[1] - q[4], q[3] - q[5]))) - 0.1 * Math.abs(Math.sin(Math.PI * t));
  for (const q of bones) {
    q[1] -= low;
    q[3] -= low;
  }
  return { bones };
}

/** a head in profile that sings; looks along -x */
export function singer(open: number, nod: number): Figure {
  const o = clamp(open) * 0.42, p: P2[] = [[-0.62, 0], [-0.52, 0.35], [-0.45, 0.72], [-0.82, 1.05], [-1.04, 1.55], [-1.05, 2.15], [-0.86, 2.75], [-0.42, 3.12], [0.12, 3.25], [0.56, 3.1], [0.8, 2.76], [0.86, 2.4], [0.79, 2.2], [0.93, 1.93], [1.2, 1.6], [0.93, 1.49], [0.9, 1.42], [1.04, 1.32], [0.88, 1.24], [0.5, 1.2],
    [0.5, 1.17], [0.86 - o * 0.2, 1.16 - o * 0.9], [1 - o * 0.3, 1.06 - o], [0.83 - o * 0.3, 0.94 - o], [0.93 - o * 0.4, 0.74 - o * 0.95], [0.68 - o * 0.3, 0.52 - o * 0.6], [0.26, 0.58 - o * 0.3], [0.12, 0.3], [0.24, 0]];
  return { bones: [], outline: p.map(([x, y]) => [-(x + nod * 0.12 * (y - 0.5)), y] as P2) };
}

/** a cat that sits and nods; `sway` from -1 to 1 swings the tail one way and tips the head the other */
export function cat(sway: number, nod: number): Figure {
  const hx = -sway * 0.16, hy = 2.28 - nod * 0.16, c = Math.cos(-sway * 0.32), s = Math.sin(-sway * 0.32), on = (x: number, y: number): P2 => [hx + x * c + y * s, hy - x * s + y * c];
  const bones: Bone[] = [[0, 0.62, 0, 1.45, 0.62, 0.4], [0, 1.45, hx, hy, 0.38, 0.4], [-0.34, 0.16, 0.34, 0.16, 0.16, 0.16]];
  bones.push([...on(-0.14, 0), ...on(0.14, 0), 0.46, 0.46]);
  for (const k of [-1, 1]) bones.push([...on(k * 0.36, 0.28), ...on(k * 0.47, 0.76), 0.19, 0.03]);
  let p: P2 = [0.5, 0.22], a = 1.45;
  for (let i = 0; i < 7; i++) {
    a += 0.16 + sway * 0.24 * (i / 3);
    const q: P2 = [p[0] + Math.sin(a) * 0.27, p[1] - Math.cos(a) * 0.27];
    bones.push([...p, ...q, 0.13, 0.12]);
    p = q;
  }
  return { bones };
}

export function dist(f: Figure, x: number, y: number) {
  let d = 1e9;
  for (const [ax, ay, bx, by, ra, rb] of f.bones) {
    const ex = bx - ax, ey = by - ay, h = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey + 1e-9)), px = x - ax - ex * h, py = y - ay - ey * h;
    d = Math.min(d, Math.sqrt(px * px + py * py) - ra - (rb - ra) * h);
  }
  const o = f.outline;
  if (o) {
    let e = 1e9, inside = false;
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
      const ex = o[j][0] - o[i][0], ey = o[j][1] - o[i][1], h = clamp(((x - o[i][0]) * ex + (y - o[i][1]) * ey) / (ex * ex + ey * ey)), px = x - o[i][0] - ex * h, py = y - o[i][1] - ey * h;
      e = Math.min(e, px * px + py * py);
      if (o[i][1] > y !== o[j][1] > y && x < (ex * (y - o[i][1])) / ey + o[i][0]) inside = !inside;
    }
    d = Math.min(d, Math.sqrt(e) * (inside ? -1 : 1));
  }
  return d;
}
