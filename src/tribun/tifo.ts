import { Pen, cat, drummer, guitarist, type Ears } from '../chalk/draw';
import { clamp } from '../util/math';

export const W = 320, H = 52;
/** the card colours */
export const C = { white: 0, navy: 1, home: 2, away: 3, red: 4, yellow: 5, green: 6, blue: 7 } as const;

/** What the whole stand should show: one colour per seat. */
export class Picture {
  px = new Uint8Array(W * H);
  fill(c: number) {
    this.px.fill(c);
    return this;
  }
  set(x: number, y: number, c: number) {
    if (x >= 0 && x < W && y >= 0 && y < H) this.px[y * W + x] = c;
  }
  rect(x0: number, y0: number, x1: number, y1: number, c: number) {
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(H, Math.round(y1)); y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, Math.round(x1)); x++) this.px[y * W + x] = c;
    return this;
  }
  disc(cx: number, cy: number, rx: number, ry: number, c: number) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) this.set(x, y, c);
    return this;
  }
  line(ax: number, ay: number, bx: number, by: number, r: number, c: number) {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
    for (let y = Math.floor(Math.min(ay, by) - r); y <= Math.max(ay, by) + r; y++) for (let x = Math.floor(Math.min(ax, bx) - r); x <= Math.max(ax, bx) + r; x++) {
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / l);
      if ((x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2 <= r * r) this.set(x, y, c);
    }
    return this;
  }
  /** strokes from the blackboard, in cards */
  pen(p: Pen, x: number, y: number, s: number, r: number, inks: number[]) {
    for (const k of p.strokes) for (let i = 1; i < k.p.length; i++) this.line(x + k.p[i - 1][0] * s, y + k.p[i - 1][1] * s, x + k.p[i][0] * s, y + k.p[i][1] * s, r, inks[k.c]);
    return this;
  }
  /** in the middle, as high as `h` */
  text(t: string, y: number, h: number, r: number, c: number, x = W / 2) {
    const wide = (t.length * 5.4 - 1.4) * (h / 6);
    return this.pen(new Pen().text(t, 0, 0, h), x - wide / 2, y, 1, r, [c, c, c, c, c]);
  }
}

/** Sixteen thousand people, each with a card with two sides. They are quick, but nobody is as quick as the others. */
export class Tifo {
  /** old colour, new colour, how far the card has turned */
  data = new Uint8Array(W * H * 4);
  private phase = new Float32Array(W * H).fill(1);
  private slow: Float32Array;
  constructor(random: () => number) {
    this.slow = Float32Array.from({ length: W * H }, () => random() ** 2);
  }
  step(dt: number, want: Uint8Array) {
    const d = this.data, p = this.phase;
    let busy = 0;
    for (let i = 0, j = 0; i < p.length; i++, j += 4) {
      if (p[i] >= 1 && want[i] !== d[j + 1]) {
        d[j] = d[j + 1];
        d[j + 1] = want[i];
        p[i] = -this.slow[i] * 0.6;
      }
      if (p[i] < 1) {
        p[i] = Math.min(1, p[i] + dt * 8);
        busy++;
      }
      d[j + 2] = Math.max(0, p[i]) * 255;
    }
    return busy;
  }
}

type Show = (p: Picture, e: Ears, t: number) => void;
const M = W / 2;
export const SHOWS: Record<string, Show> = {
  stripes: (p, e, t) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) p.px[y * W + x] = Math.floor((x + y * 0.7 + 7 * Math.sin(y * 0.09 + t * 0.8) + t * 5) / 16) & 1 ? C.home : C.white;
    p.disc(M, H / 2, 23 + 2 * e.kick, 23 + 2 * e.kick, C.navy).disc(M, H / 2, 20 + 2 * e.kick, 20 + 2 * e.kick, C.yellow);
    p.text('FM', H / 2 - 8, 17, 2.1, C.navy);
  },
  bars: (p, e) => {
    p.fill(C.navy);
    const n = e.bands.length, w = 7;
    for (let i = 0; i < W / w; i++) {
      const k = Math.abs(i - Math.floor(M / w)), h = 2 + (H - 6) * (k < n ? e.bands[k] : 0);
      for (let y = 0; y < h; y++) p.rect(i * w + 1, y, i * w + w - 1, y + 1, y > 38 ? C.red : y > 24 ? C.yellow : k % 2 ? C.away : C.home);
      p.rect(i * w + 1, h + 1, i * w + w - 1, h + 3, C.white);
    }
  },
  eyes: (p, e, t) => {
    p.fill(C.home);
    const look = Math.sin(t * 0.785) * 11, up = 4 * Math.sin(t * 0.39), open = t % 8 > 7.6 ? 0.08 : 1;
    for (const s of [-1, 1]) {
      const x = M + s * 40;
      p.disc(x, 32, 25, 17 * open + 1, C.navy).disc(x, 32, 23, 15 * open + 0.5, C.white);
      if (open === 1) p.disc(x + look, 32 + up, 9 + 3 * e.kick, 9 + 3 * e.kick, C.navy).disc(x + look + 3, 36 + up, 3, 3, C.white);
      p.line(x - s * 20, 49 - 3 * e.snare, x + s * 20, 50, 1.6, C.navy);
    }
    p.disc(M, 7, 20, 2 + 7 * e.voice, C.navy).disc(M, 5, 13, 1 + 4 * e.voice, C.red);
  },
  /** every fourth beat is a hit; the ball must be slower than the cards */
  pong: (p, _e, t) => {
    p.fill(C.navy);
    const go = Math.floor(t / 4), f = (t / 4) % 1, at = (k: number) => 8 + 34 * (Math.abs(Math.sin(k * 12.9898) * 43758.5) % 1), y = at(go) + (at(go + 1) - at(go)) * f, right = go % 2 === 0, x = M + (right ? f * 2 - 1 : 1 - f * 2) * 60, hit = f < 0.12 ? 2 : 0;
    for (let i = 0; i < H; i += 8) p.rect(M - 1, i + 1, M + 1, i + 5, C.white);
    p.rect(M - 72 - hit, (right ? at(go) : y) - 8, M - 66, (right ? at(go) : y) + 8, C.home).rect(M + 66, (right ? y : at(go)) - 8, M + 72 + hit, (right ? y : at(go)) + 8, C.away);
    p.disc(x, y, 6, 6, C.yellow);
    p.text(String(Math.floor(go / 2) % 10), 36, 12, 1.2, C.white, M - 22).text(String(Math.floor((go + 1) / 2) % 10), 36, 12, 1.2, C.white, M + 22);
  },
  band: (p, e, t) => {
    p.fill(Math.floor(t / 4) % 2 ? C.away : C.yellow);
    const inks = [C.navy, C.red, C.red, C.blue, C.green], one = (f: (p: Pen, e: Ears) => void, x: number, s: number) => {
      const k = new Pen();
      f(k, e);
      p.pen(k, x, 2, s, 1.05, inks);
    };
    one(drummer, M - 52, 13.5);
    one(guitarist, M + 8, 13.5);
    one(cat, M + 62, 16);
  },
  heart: (p, e, t) => {
    p.fill(C.white);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = 19 + 4 * e.kick, a = (x - M) / k, b = (y - 24) / k, q = a * a + b * b - 1, inside = q * q * q - a * a * b * b * b;
      if (inside < 0) p.px[y * W + x] = C.red;
      else if (Math.floor(Math.hypot(x - M, (y - 24) * 1.1) / 9 - t * 0.7) % 2 === 0) p.px[y * W + x] = C.home;
    }
  },
  zipla: (p, e, t) => {
    const f = Math.floor(t) % 2 === 0;
    p.fill(f ? C.home : C.navy).text('ZIPLA!', 12 + 8 * e.kick, 27, 3.1, f ? C.white : C.yellow);
  },
  gol: (p, e, t) => {
    const f = Math.floor(t) % 2 === 0, ring = (t % 1) * 120;
    p.fill(f ? C.red : C.yellow);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(Math.hypot(x - M, (y - 26) * 1.2) - ring) < 7) p.px[y * W + x] = f ? C.yellow : C.red;
    const s = t < 1 ? Math.min(1, t * 1.6 + 0.2) : 1;
    p.text(t % 8 < 4 ? 'GOL!' : 'GOOOL', 24 - 18 * s, 36 * s * (1 + 0.06 * e.kick) * (t % 8 < 4 ? 1 : 0.86), 4.2 * s, C.navy).text(t % 8 < 4 ? 'GOL!' : 'GOOOL', 25.3 - 18 * s, 36 * s * (1 + 0.06 * e.kick) * (t % 8 < 4 ? 1 : 0.86), 2.7 * s, C.white);
  },
  /** seen as phone lights */
  night: (p, e, t) => {
    p.fill(C.navy).disc(M + 46, 37, 10, 10, C.yellow).disc(M + 51, 40, 9, 9, C.navy);
    for (let x = 0; x < W; x++) {
      const y = 17 + 5 * Math.sin(x * 0.045 + t * 0.5) + 17 * clamp(e.wave[(x * 3) % 1000] ?? 0, -1, 1);
      p.rect(x, y - 2.6, x + 1, y + 2.6, C.white);
    }
    for (let i = 0; i < 40; i++) p.set((i * 83) % W, 30 + ((i * 37) % 21), C.white);
  },
};
export const count = (p: Picture, n: number, t: number) => p.fill(n % 2 ? C.home : C.away).text(String(n), 5, 42 * (1.1 - 0.12 * (t % 1)), 3.8, C.white);
