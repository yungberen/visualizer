import { clamp } from '../util/math';

export const COLS = 144, ROWS = 180;
/** Inks: 0 paper, 1 dark, 2 accent, 3 second accent, 4 sky */
export type Ink = 0 | 1 | 2 | 3 | 4;
/** x to the right, y up, both -1..1 across the field */
type Picture = (x: number, y: number) => Ink;

const mod = (a: number, n: number) => ((a % n) + n) % n;
const ell = (x: number, y: number, rx: number, ry: number) => Math.hypot(x / rx, y / ry);

/** A chessboard with a ball pushing through it */
const bulge: Picture = (x, y) => {
  const r = Math.hypot(x, y) / 0.86;
  let u = x, v = y;
  if (r < 1) {
    const k = (Math.asin(r) / (Math.PI / 2)) / Math.max(r, 1e-4);
    u *= k * 0.62;
    v *= k * 0.62;
  }
  const odd = mod(Math.floor(u * 6.5) + Math.floor(v * 6.5), 2) === 1;
  return r < 1 ? (odd ? 2 : 0) : odd ? 1 : 3;
};

const eye: Picture = (x, y) => {
  const lid = 0.62 * (1 - (x / 0.94) ** 2), r = Math.hypot(x, y);
  if (Math.abs(x) < 0.94 && y < lid && y > -lid * 0.86) {
    if (Math.hypot(x + 0.16, y - 0.18) < 0.1) return 0;
    if (r < 0.2) return 1;
    if (r < 0.47) return mod(Math.floor((Math.atan2(y, x) / Math.PI) * 14) + Math.floor(r * 13), 2) ? 4 : 3;
    return r < 0.53 ? 1 : 0;
  }
  if (Math.abs(x) < 1 && y < lid + 0.1 && y > -lid * 0.86 - 0.08) return 1;
  return mod(Math.floor((Math.atan2(y, x) / Math.PI) * 16), 2) ? 2 : 3;
};

const lips: Picture = (x, y) => {
  const w = clamp(1 - (x / 0.88) ** 2), bow = 0.5 * w ** 0.7 - 0.13 * Math.exp(-((x / 0.13) ** 2)), low = -0.66 * w ** 0.6;
  if (y < bow && y > low) {
    const top = 0.2 * w - 0.02, bottom = -0.32 * w + 0.02;
    if (y < top && y > bottom) {
      if (y > top - 0.15 && Math.abs(x) < 0.6) return mod(x * 7, 1) < 0.1 ? 1 : 0;
      return ell(x, y + 0.34, 0.42, 0.24) < 1 ? 3 : 1;
    }
    return Math.hypot((x + 0.3) * 0.5, y + 0.47) < 0.05 ? 0 : 2;
  }
  return Math.hypot(mod(x * 5 + Math.floor(y * 5) * 0.5, 1) - 0.5, mod(y * 5, 1) - 0.5) < 0.27 ? 0 : 4;
};

/** The smiley, but it is melting */
const melt: Picture = (x, y) => {
  const r = Math.hypot(x, y - 0.14), drip = 0.16 + 0.36 * Math.abs(Math.sin(x * 9.2 + 0.6)) * (0.6 + 0.4 * Math.sin(x * 4));
  const face = r < 0.74 || (Math.abs(x) < 0.66 && y < 0.1 && y > 0.14 - Math.sqrt(Math.max(0, 0.55 - x * x)) - drip);
  if (!face) return mod(Math.floor((x + y) * 7), 2) ? 4 : 0;
  if (ell(Math.abs(x) - 0.25, y - 0.36, 0.085, 0.17) < 1) return 1;
  if (Math.abs(Math.abs(x) - 0.25) < 0.03 && y < 0.3 && y > 0.06 - x * 0.2) return 1;
  const m = Math.hypot(x, y - 0.12);
  return m > 0.4 && m < 0.5 && y < 0.02 ? 1 : 3;
};

const swirl: Picture = (x, y) => {
  const r = Math.hypot(x, y) + 1e-3, a = Math.atan2(y, x) / (2 * Math.PI), l = Math.log(r) * 1.7;
  const arm = mod(Math.floor((a + l) * 6), 2), ring = mod(Math.floor((a - l) * 6), 2);
  return r < 0.07 ? 2 : arm ? (ring ? 1 : 2) : ring ? 0 : 4;
};

const heart: Picture = (x, y) => {
  const px = Math.abs(x) * 1.12, py = y * 1.12 + 0.12;
  // distance-like value that grows outwards in heart-shaped rings
  const d = Math.sqrt(px * px + (py * 1.15 - 0.62 * Math.sqrt(px)) ** 2);
  return ([2, 0, 2, 3, 1, 4, 0, 4, 3, 1] as const)[Math.min(9, Math.floor(d * 7))];
};

export const PICTURES: Picture[] = [eye, bulge, lips, swirl, melt, heart];

/** `out` holds one ink per domino, row by row from the top of the picture */
export function paint(n: number, out: Uint8Array) {
  const f = PICTURES[n % PICTURES.length];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) out[r * COLS + c] = f(((c + 0.5) / COLS) * 2 - 1, 1 - ((r + 0.5) / ROWS) * 2);
}
