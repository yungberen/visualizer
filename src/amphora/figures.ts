/** Black-figure people: up to 18 limbs, painted one group after another, feet at y 0, about 1 high, all look along +x. */
export const LIMBS = 18, KINDS = ['dj', 'hoplite', 'dancer', 'satyr', 'lyre', 'hoplite', 'dancer'] as const;
export type Kind = (typeof KINDS)[number];
/** a, b, their radii, and at the last limb of a group its colour: 1 black, 2 white, 3 red */
export type Limb = [ax: number, ay: number, bx: number, by: number, ra: number, rb: number, ink: number];
export interface Person { limbs: Limb[]; head: [number, number]; chest: [number, number]; hand: [number, number] }
type P = [number, number];

/** the joint between two limbs of these lengths; `side` says where it bends to */
export function bend(a: P, b: P, l1: number, l2: number, side: number): P {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(l1 + l2 - 1e-4, Math.max(1e-4, Math.hypot(dx, dy))), k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)) * side, n = Math.hypot(dx, dy) || 1;
  return [a[0] + (dx * k - dy * h) / n, a[1] + (dy * k + dx * h) / n];
}
const reach = (a: P, b: P, l: number): P => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return d <= l ? b : [a[0] + ((b[0] - a[0]) / d) * l, a[1] + ((b[1] - a[1]) / d) * l];
};

export function person(kind: Kind, beat: number, kick: number, snare: number): Person {
  const s = (n: number, o = 0) => Math.sin((Math.PI * beat) / n + o), up = (n: number, o = 0) => Math.abs(s(n, o)), skin = kind === 'dancer' ? 2 : 1, limbs: Limb[] = [];
  let hip: P = [0, 0.47 - 0.03 * kick], lean = 0.03, near: P = [0.1, 0], far: P = [-0.1, 0], hn: P = [0.3, 0.6], hf: P = [-0.3, 0.6];
  if (kind === 'dj') {
    hip = [-0.12, 0.46 - 0.03 * kick];
    near = [-0.02, 0];
    far = [-0.22, 0];
    lean = 0.07;
    hn = [0.3 + 0.05 * s(0.25) * (0.3 + snare), 0.535];
    hf = beat % 16 < 8 ? [0.02, 0.93] : [0.25, 0.98 + 0.06 * s(0.5)];
  } else if (kind === 'hoplite') {
    const l = Math.max(0, s(1)), r = Math.max(0, -s(1));
    near = [0.12 + 0.1 * l, 0.24 * l];
    far = [-0.14 + 0.24 * r, 0.24 * r];
    hip[1] += 0.03 * Math.max(l, r);
    hn = [0.16, 0.58];
    hf = [-0.2, 0.86 + 0.09 * up(1)];
  } else if (kind === 'dancer') {
    hip[0] = 0.05 * s(1);
    near = [0.1 + 0.05 * s(2), 0.07 * Math.max(0, s(1))];
    far = [-0.12, 0.07 * Math.max(0, -s(1))];
    lean = -0.05 * s(1);
    hn = [0.34 + 0.05 * s(1), 0.98 + 0.12 * s(1)];
    hf = [-0.34 + 0.05 * s(1), 0.98 - 0.12 * s(1)];
  } else if (kind === 'satyr') {
    const k = up(1), left = Math.floor(beat) % 2;
    hip = [0, 0.45 + 0.12 * k];
    near = left ? [0.34, 0.12 + 0.36 * k] : [0.04, 0.12 * k];
    far = left ? [-0.06, 0.12 * k] : [-0.36, 0.1 + 0.3 * k];
    lean = left ? -0.07 : 0.1;
    hn = left ? [0.34, 0.92] : [0.4, 0.62];
    hf = left ? [-0.38, 0.72] : [-0.26, 1.04];
  } else {
    near = [0.13, 0.04 * up(0.5)];
    hn = [0.2 + 0.03 * s(0.5), 0.66 + 0.06 * s(0.5)];
    hf = [0.27, 0.6];
    lean = 0.05 + 0.03 * s(2);
  }
  const chest: P = [hip[0] + lean, hip[1] + 0.27], neck: P = [chest[0] + lean * 0.3, chest[1] + 0.09], nod = 0.03 * kick, head: P = [neck[0] + 0.035 + nod, neck[1] + 0.085 - nod * 0.6];
  const arm = (sh: P, h: P, side: number, ink: number) => {
    const e0 = reach(sh, h, 0.31), e = bend(sh, e0, 0.155, 0.165, side);
    limbs.push([...sh, ...e, 0.034, 0.025, 0], [...e, ...e0, 0.026, 0.016, 0], [...e0, e0[0] + (e0[0] - e[0]) * 0.22, e0[1] + (e0[1] - e[1]) * 0.22, 0.02, 0.012, ink]);
    return e0;
  };
  const leg = (f: P) => {
    const an0: P = [f[0] - 0.02, f[1] + 0.035], h: P = [hip[0], hip[1] - 0.01], an = reach(h, an0, 0.455), k = bend(h, an, 0.225, 0.235, 1);
    limbs.push([...h, ...k, 0.07, 0.042, 0], [...k, ...an, 0.045, 0.02, 0], [...an, an[0] + 0.085, an[1] - 0.018, 0.021, 0.013, skin]);
  };
  arm([chest[0] - 0.02, chest[1] + 0.02], hf, hf[1] > chest[1] ? 1 : -1, skin);
  leg(far);
  if (kind === 'satyr') limbs.push([hip[0] - 0.05, hip[1] + 0.02, hip[0] - 0.2, hip[1] + 0.09 + 0.05 * s(0.5), 0.022, 0.03, 0], [hip[0] - 0.2, hip[1] + 0.09 + 0.05 * s(0.5), hip[0] - 0.3, hip[1] - 0.14, 0.032, 0.012, 1]);
  limbs.push([...hip, ...chest, 0.062, 0.088, kind === 'dancer' || kind === 'lyre' ? 3 : 1]);
  leg(near);
  limbs.push([...neck, ...head, 0.032, 0.058, 0], [head[0] + 0.02, head[1] - 0.012, head[0] + 0.062, head[1] - 0.008, 0.04, 0.012, skin]);
  if (kind === 'satyr' || kind === 'dj') limbs.push([head[0] + 0.03, head[1] - 0.045, head[0] + 0.045, head[1] - 0.12, 0.028, 0.006, 3]);
  const hand = arm([chest[0] + 0.01, chest[1] + 0.015], hn, hn[1] > chest[1] + 0.1 ? -1 : 1, skin);
  return { limbs, head, chest, hand };
}
