import type { Limb } from './clay';

const TAU = Math.PI * 2;
const sin = Math.sin, cos = Math.cos;

/** Every figure is modelled for one phase `p` of its loop. x is forward, y up, z sideways. */
export function horse(p: number): Limb[] {
  const w = p * TAU, pitch = sin(w + 0.6) * 0.13, bob = sin(w * 1 - 0.5) * 0.06, out: Limb[] = [];
  const at = (x: number, y: number): [number, number] => [x * cos(pitch) - y * sin(pitch), 0.72 + bob + x * sin(pitch) + y * cos(pitch)];
  const limb = (a: number[], b: number[], ra: number, rb: number, za = 0, zb = za) => out.push([a[0], a[1], za, b[0], b[1], zb, ra, rb]);
  const rump = at(-0.27, 0.02), chest = at(0.25, 0.02);
  limb(rump, chest, 0.145, 0.15);
  limb(at(-0.3, 0.03), at(-0.2, 0.01), 0.15, 0.13);
  const nod = sin(w + 2.4) * 0.09, poll = at(0.56, 0.36 + nod);
  limb(at(0.3, 0.08), poll, 0.115, 0.06);
  limb(poll, [poll[0] + 0.2, poll[1] - 0.15 + nod * 0.4], 0.062, 0.036);
  for (const z of [-0.025, 0.025]) limb(poll, [poll[0] - 0.02, poll[1] + 0.09], 0.02, 0.008, z, z * 1.6);
  for (let i = 0; i < 4; i++) {
    const m = [at(0.52 - i * 0.075, 0.39 + nod - i * 0.07), [0, 0]];
    m[1] = [m[0][0] - 0.09, m[0][1] + 0.03 + sin(w + i) * 0.02];
    limb(m[0], m[1], 0.026, 0.012);
  }
  let tail = at(-0.41, 0.09);
  for (let i = 0; i < 4; i++) {
    const next: [number, number] = [tail[0] - 0.105, tail[1] + 0.03 - i * 0.03 + sin(w - i * 0.9) * 0.05];
    limb(tail, next, 0.042 - i * 0.007, 0.036 - i * 0.008);
    tail = next;
  }
  // gallop: hind pair pushes off, fore pair lands half a stride later
  const legs = [[-0.27, 0.075, 0], [-0.27, -0.075, 0.1], [0.26, 0.07, 0.46], [0.26, -0.07, 0.57]];
  for (const [x, z, lag] of legs) {
    const q = w - lag * TAU, hind = x < 0, swing = sin(q) * 0.85 + (hind ? -0.05 : 0.1), lift = Math.max(0, cos(q)) * 1.45 + 0.12;
    const hip = at(x, -0.05), knee: [number, number] = [hip[0] + sin(swing) * 0.29, hip[1] - cos(swing) * 0.29];
    const s2 = swing - lift, hoof: [number, number] = [knee[0] + sin(s2) * 0.31, knee[1] - cos(s2) * 0.31];
    limb(hip, knee, 0.085, 0.038, z);
    limb(knee, hoof, 0.034, 0.024, z);
    limb(hoof, [hoof[0] + cos(s2) * 0.03, hoof[1] + sin(s2) * 0.03 - 0.015], 0.032, 0.03, z);
  }
  return out;
}

/** leaps out of the wave and dives back; under water for the last third of the loop */
export function fish(p: number): Limb[] {
  const q = p / 0.68;
  if (q > 1) return [];
  const out: Limb[] = [], path = (u: number): [number, number] => [(u - 0.5) * 1.9, 4 * u * (1 - u) * 1.2 - 0.2];
  let prev: [number, number] | null = null;
  const girth = [0.03, 0.055, 0.105, 0.15, 0.168, 0.155, 0.115, 0.06], n = girth.length;
  for (let i = 0; i < n; i++) {
    const u = q + (i / (n - 1) - 0.5) * 0.36, c = path(u), wag = sin(p * TAU * 3 - i * 0.7) * 0.05 * (1 - i / n), z = wag;
    if (prev) out.push([prev[0], prev[1], sin(p * TAU * 3 - (i - 1) * 0.7) * 0.05 * (1 - (i - 1) / n), c[0], c[1], z, girth[i - 1], girth[i]]);
    else {
      const b = path(u - 0.09), an = Math.atan2(c[1] - b[1], c[0] - b[0]);
      for (const s of [-1, 1]) out.push([c[0], c[1], z, c[0] - cos(an + s * 0.65) * 0.27, c[1] - sin(an + s * 0.65) * 0.27, z, 0.04, 0.014]);
    }
    if (i === 4) {
      out.push([c[0], c[1] + 0.12, z, c[0] - 0.14, c[1] + 0.29, z, 0.05, 0.012]);
      for (const s of [-1, 1]) out.push([c[0] + 0.05, c[1] - 0.03, z + s * 0.12, c[0] - 0.1, c[1] - 0.1, z + s * 0.29, 0.04, 0.012]);
    }
    prev = c;
  }
  // nothing may hang out below the disc it swims in
  const deep = -0.02;
  return out.filter((l) => Math.max(l[1], l[4]) > deep).map((l) => {
    if (Math.min(l[1], l[4]) > deep) return l;
    const low = l[1] < l[4] ? 0 : 3, top = 3 - low, k = (l[top + 1] - deep) / (l[top + 1] - l[low + 1]);
    const c = [...l] as Limb;
    for (let j = 0; j < 3; j++) c[low + j] = l[top + j] + (l[low + j] - l[top + j]) * k;
    return c;
  });
}

/** a cupped hand on a wrist; dips, throws, and waits open for the ball */
export function hand(p: number): Limb[] {
  const dip = p < 0.25 ? sin((p / 0.25) * Math.PI) * 0.17 : 0, open = p < 0.25 ? 0.25 : 0.35 + 0.65 * sin(((p - 0.25) / 0.75) * Math.PI), y = 0.52 - dip;
  const out: Limb[] = [[0, -0.05, 0, 0, y - 0.16, 0, 0.1, 0.066], [0, y - 0.16, 0, 0, y, 0, 0.07, 0.12], [-0.05, y, -0.07, -0.05, y, 0.07, 0.085, 0.085]];
  const digits = [[2.5, 0.2, 0.17], [3.0, 0.235, 0.2], [3.5, 0.225, 0.19], [4.02, 0.17, 0.14], [0.35, 0.17, 0.14]];
  for (const [an, a, b] of digits) {
    const dx = cos(an), dz = sin(an), lean = 0.35 + open * 0.55, tip = lean - 1.1 + open * 0.95;
    const x0 = dx * 0.12, z0 = dz * 0.12, x1 = x0 + dx * sin(lean) * a, z1 = z0 + dz * sin(lean) * a, y1 = y + 0.03 + cos(lean) * a;
    out.push([x0, y + 0.03, z0, x1, y1, z1, 0.045, 0.038], [x1, y1, z1, x1 + dx * sin(tip) * b, y1 + cos(tip) * b, z1 + dz * sin(tip) * b, 0.037, 0.027]);
  }
  return out;
}
export const ballHeight = (p: number) => {
  if (p < 0.25) return 0.72 - sin((p / 0.25) * Math.PI) * 0.17;
  const q = (p - 0.25) / 0.75;
  return 0.72 + 4 * q * (1 - q) * 0.95;
};

export function bird(p: number): Limb[] {
  const w = p * TAU, y = -sin(w) * 0.07, out: Limb[] = [
    [-0.17, y, 0, 0.13, y + 0.02, 0, 0.045, 0.07], [0.13, y + 0.02, 0, 0.25, y + 0.07, 0, 0.055, 0.05], [0.27, y + 0.07, 0, 0.36, y + 0.05, 0, 0.03, 0.01],
    [-0.17, y, 0, -0.38, y + 0.01, 0.06, 0.03, 0.014], [-0.17, y, 0, -0.38, y + 0.01, -0.06, 0.03, 0.014],
  ];
  const a1 = sin(w) * 0.75 + 0.1, a2 = a1 + sin(w - 1.1) * 0.8;
  for (const s of [-1, 1]) {
    const e = [0.02, y + 0.03 + sin(a1) * 0.27, s * cos(a1) * 0.27], t = [-0.1, e[1] + sin(a2) * 0.34, e[2] + s * cos(a2) * 0.34];
    for (const back of [0, 0.045, 0.09, 0.135, 0.18]) {
      out.push([0.08 - back, y + 0.03, s * 0.04, e[0] + 0.06 - back, e[1], e[2], 0.032, 0.03]);
      out.push([e[0] + 0.06 - back, e[1], e[2], t[0] + 0.03 - back * 1.35, t[1], t[2] - s * back * 0.9, 0.03, 0.014]);
    }
  }
  return out;
}
