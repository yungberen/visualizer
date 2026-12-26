import { clamp, smoothstep } from '../util/math';

/** What presses from behind, as heights over a square of side 2. y is up. */
export const RELIEF = 128;
const g = (v: number, w: number) => Math.exp(-(v * v) / (w * w));

export function face(x: number, y: number, open: number) {
  const a = Math.abs(x), jaw = y < -0.2 ? 1 - 0.3 * smoothstep(-0.2, -0.95, y) : 1, drop = open * 0.13 * smoothstep(-0.25, -0.5, y);
  const yy = y + drop, e = 1 - (x / (0.7 * jaw)) ** 2 - (yy / 0.97) ** 2;
  if (e <= 0) return 0;
  let h = 0.86 * Math.sqrt(e) * smoothstep(-0.12, 0.3, e);
  const edge = smoothstep(0, 0.35, e);
  h += edge * 0.09 * g(y - 0.3, 0.08) * g(a - 0.25, 0.2);                    // brow
  h -= edge * 0.2 * g(a - 0.27, 0.15) * g(y - 0.14, 0.1);                    // eye socket
  h += edge * 0.1 * g(a - 0.27, 0.085) * g(y - 0.13, 0.06);                  // closed eye
  const down = smoothstep(0.3, -0.12, y);
  h += (0.07 + 0.25 * down) * g(x, 0.055 + 0.05 * down) * smoothstep(-0.2, -0.11, y) * smoothstep(0.42, 0.25, y); // nose
  h += 0.09 * g(a - 0.1, 0.05) * g(y + 0.11, 0.05);
  h += edge * 0.06 * g(a - 0.4, 0.16) * g(y + 0.1, 0.16);                    // cheek
  const mouth = Math.hypot(x / (0.25 - open * 0.05), (y + 0.4 + open * 0.05) / (0.035 + open * 0.17));
  h += 0.12 * g(mouth - 1.15, 0.45) * smoothstep(0.42, 0.2, a);              // lips
  h -= (0.05 + open * 0.42) * smoothstep(1.05, 0.55, mouth);
  h += edge * 0.1 * g(x, 0.17) * g(yy + 0.74, 0.12);                         // chin
  return Math.max(0, h);
}

/** Capsules pressed into the cloth: fingers x0, y0, x1, y1, radius */
const FINGERS = [[-0.24, 0.05, -0.36, 0.6, 0.085], [-0.08, 0.1, -0.11, 0.76, 0.09], [0.09, 0.1, 0.12, 0.72, 0.088], [0.25, 0.02, 0.34, 0.5, 0.078], [-0.24, -0.35, -0.68, 0.02, 0.1], [0, -0.5, 0, -1.1, 0.2]];
export function hand(x: number, y: number) {
  let h = 0.42 * Math.sqrt(Math.max(0, 1 - (x / 0.38) ** 2 - ((y + 0.2) / 0.42) ** 2));
  for (const [ax, ay, bx, by, r] of FINGERS) {
    const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)), d = Math.hypot(x - ax - dx * t, y - ay - dy * t) / r;
    // the cloth does not follow all the way round, it runs off in a skirt
    h = Math.max(h, (0.3 + 0.12 * t) * Math.max(Math.sqrt(Math.max(0, 1 - d * d * 0.5)) * smoothstep(1.7, 0.5, d), 0));
  }
  return h;
}

/** face with the mouth shut, face singing, right hand, left hand */
export function reliefs() {
  const out = [0, 1, 2, 3].map(() => new Float32Array(RELIEF * RELIEF));
  for (let j = 0; j < RELIEF; j++) for (let i = 0; i < RELIEF; i++) {
    const x = ((i + 0.5) / RELIEF) * 2 - 1, y = ((j + 0.5) / RELIEF) * 2 - 1, o = j * RELIEF + i;
    out[0][o] = face(x * 1.18, y * 1.18, 0);
    out[1][o] = face(x * 1.18, y * 1.18, 1);
    out[2][o] = hand(x * 1.1, y * 1.1);
    out[3][o] = hand(-x * 1.1, y * 1.1);
  }
  return out;
}

/** One thing pressing from behind. `kind` 0 = face, 1 = right hand, 2 = left hand; `turn` looks sideways. */
export interface Press { kind: 0 | 1 | 2; x: number; y: number; size: number; push: number; roll: number; turn: number; open: number }

export const SHEET_W = 192, SHEET_H = 120, HALF_W = 66, HALF_H = 41.25;

/** The whole cloth as one height map, rebuilt every frame: slope x, slope y, height, height of the pressed part. */
export class Sheet {
  readonly data = new Float32Array(SHEET_W * SHEET_H * 4);
  private src = reliefs();
  private h = new Float32Array(SHEET_W * SHEET_H);

  update(things: Press[], time: number, breath: number) {
    const { h, data, src } = this, W = SHEET_W, H = SHEET_H, step = (2 * HALF_W) / W;
    h.fill(0);
    for (const t of things) {
      if (t.push <= 0.01) continue;
      const c = Math.cos(t.roll), s = Math.sin(t.roll), reach = t.size * 1.42, k = t.size * t.push;
      const i0 = Math.max(0, Math.floor((t.x - reach + HALF_W) / step)), i1 = Math.min(W - 1, Math.ceil((t.x + reach + HALF_W) / step));
      const j0 = Math.max(0, Math.floor((t.y - reach + HALF_H) / step)), j1 = Math.min(H - 1, Math.ceil((t.y + reach + HALF_H) / step));
      const a = src[t.kind === 0 ? 0 : t.kind + 1], b = src[t.kind === 0 ? 1 : t.kind + 1];
      const read = (u: number, v: number) => {
        const x = (u * 0.5 + 0.5) * RELIEF - 0.5, y = (v * 0.5 + 0.5) * RELIEF - 0.5, xi = Math.floor(x), yi = Math.floor(y);
        if (xi < 0 || yi < 0 || xi >= RELIEF - 1 || yi >= RELIEF - 1) return 0;
        const fx = x - xi, fy = y - yi, o = yi * RELIEF + xi;
        const mix = (m: Float32Array) => (m[o] * (1 - fx) + m[o + 1] * fx) * (1 - fy) + (m[o + RELIEF] * (1 - fx) + m[o + RELIEF + 1] * fx) * fy;
        return mix(a) * (1 - t.open) + mix(b) * t.open;
      };
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = (i + 0.5) * step - HALF_W - t.x, py = (j + 0.5) * step - HALF_H - t.y, u = (px * c + py * s) / t.size, v = (py * c - px * s) / t.size;
        if (Math.abs(u) > 1 || Math.abs(v) > 1) continue;
        // a turned head: what sticks out moves further sideways
        const first = t.turn ? read(u, v) : 0, z = read(t.turn ? u - t.turn * first * 0.8 : u, v) * k, o = j * W + i;
        h[o] = Math.max(h[o], z);
      }
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = j * W + i, x = (i + 0.5) * step - HALF_W, y = (j + 0.5) * step - HALF_H;
      data[o * 4 + 3] = h[o];
      data[o * 4 + 2] = h[o] + 0.7 * Math.sin(x * 0.11 + time * 0.5) * Math.sin(y * 0.07 - time * 0.4) + breath * Math.exp(-(x * x + y * y) * 0.0012);
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = j * W + i, l = i ? o - 1 : o, r = i < W - 1 ? o + 1 : o, d = j ? o - W : o, u = j < H - 1 ? o + W : o;
      data[o * 4] = (data[r * 4 + 2] - data[l * 4 + 2]) / (step * 2);
      data[o * 4 + 1] = (data[u * 4 + 2] - data[d * 4 + 2]) / (step * 2);
    }
  }
}
