export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Frame-rate independent exponential approach. `tau` = seconds to reach ~63%. */
export const approach = (cur: number, target: number, dt: number, tau: number) =>
  tau <= 0 ? target : cur + (target - cur) * (1 - Math.exp(-dt / tau));

/** Attack/release follower. */
export const follow = (cur: number, target: number, dt: number, attack: number, release: number) =>
  approach(cur, target, dt, target > cur ? attack : release);

/** Mulberry32 seeded RNG. */
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Rng = () => number;

export function pickWeighted<T>(items: T[], weight: (t: T) => number, r: Rng): T | undefined {
  let total = 0;
  for (const it of items) total += Math.max(0, weight(it));
  if (total <= 0) return undefined;
  let x = r() * total;
  for (const it of items) {
    x -= Math.max(0, weight(it));
    if (x <= 0) return it;
  }
  return items[items.length - 1];
}

/** Exponential moving average helper with time constant in seconds. */
export class Ema {
  value: number;
  constructor(public tau: number, init = 0) {
    this.value = init;
  }
  update(v: number, dt: number) {
    this.value = approach(this.value, v, dt, this.tau);
    return this.value;
  }
}
