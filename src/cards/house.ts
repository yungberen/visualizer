/** a card is 1 wide and TALL high */
export const TALL = 1.4, LEVELS = 8, LEAN = 0.36;
export interface Spot { x: number; y: number; /** turned about the depth axis; 0 is upright, a quarter turn is lying */ tilt: number; level: number }
/** A house of cards, in the order somebody builds it: tents of two cards, then roofs, level by level. */
export const HOUSE: Spot[] = (() => {
  const out: Spot[] = [], half = (TALL / 2) * Math.sin(LEAN), high = TALL * Math.cos(LEAN), step = half * 4 + 0.03;
  for (let l = 0; l < LEVELS; l++) {
    const n = LEVELS - l, y = l * (high + 0.03), x = (i: number) => (i - (n - 1) / 2) * step;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) out.push({ x: x(i) + s * half, y: y + high / 2, tilt: s * LEAN, level: l });
    for (let i = 0; i < n - 1; i++) out.push({ x: (x(i) + x(i + 1)) / 2, y: y + high + 0.015, tilt: Math.PI / 2, level: l });
  }
  return out;
})();
export const HIGH = LEVELS * (TALL * Math.cos(LEAN) + 0.03);

/** The end of a won Solitaire: a card hops off to one side and leaves its picture everywhere. Place after t steps. */
export function hop(seed: number, t: number, floor: number, top: number, speed: number) {
  const vx = (seed < 0.5 ? -1 : 1) * speed * (0.5 + ((seed * 7.7) % 1)), g = 9, T0 = Math.sqrt((2 * (top - floor)) / g);
  let y = top, left = t, high = top - floor, T = T0;
  if (left < T) y = top - 0.5 * g * left * left;
  else {
    left -= T;
    for (let k = 0; k < 12; k++) {
      high *= 0.68;
      T = Math.sqrt((2 * high) / g);
      if (left < 2 * T) break;
      left -= 2 * T;
    }
    y = floor + Math.max(0, high - 0.5 * g * (left - T) ** 2);
  }
  return { x: vx * t, y };
}
