export type V3 = [number, number, number];
/** tiles on the two long and the two short sides of one turn */
export const LONG = 5, SHORT = 3, TURN = 2 * (LONG + SHORT), RISE = 0.2;
/**
 * One turn of the stairs ends this far from where it began. Seen exactly along this line every turn
 * hides the one behind it, and an endless spiral looks like a ring that climbs into itself.
 */
export const STEP_OUT: V3 = [LONG - SHORT, TURN * RISE, LONG - SHORT];
const len = Math.hypot(...STEP_OUT);
export const MAGIC = STEP_OUT.map((v) => v / len) as V3;

/** middle of the top of tile k, any whole number */
export function tile(k: number): V3 {
  const j = Math.floor(k / TURN), i = k - j * TURN;
  const x = i < LONG ? i : i < 2 * LONG ? LONG : i < 2 * LONG + SHORT ? LONG - (i - 2 * LONG) : LONG - SHORT;
  const z = i < LONG ? 0 : i < 2 * LONG ? i - LONG : i < 2 * LONG + SHORT ? LONG : LONG - (i - 2 * LONG - SHORT);
  return [x + STEP_OUT[0] * j, k * RISE, z + STEP_OUT[2] * j];
}

/** where someone stands who is p steps up */
export function walk(p: number): { p: V3; dir: [number, number] } {
  const k = Math.floor(p), f = p - k, a = tile(k), b = tile(k + 1);
  return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], dir: [b[0] - a[0], b[2] - a[2]] };
}
