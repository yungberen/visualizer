/** Everything on the board is a list of strokes. A stroke: points x y z, thickness, colour, and how much it trembles. */
export type Pt = [number, number, number?];
export interface Stroke { p: Pt[]; w: number; c: number; shake: number }
export const WHITE = 0, YELLOW = 1, PINK = 2, BLUE = 3, GREEN = 4;
const TAU = 6.28318;

/** letters on a grid 4 wide, 6 high: strokes are separated by spaces, two digits per point */
const FONT: Record<string, string> = {
  A: '002640 1232', B: '0006364533034330300', C: '45361605011030 3041', D: '000626444220 2000', E: '46060040 0333', F: '460600 0333', G: '4536160501103041432 3', H: '0006 4046 0343', I: '2026 1030 1636', J: '46411000 0001', K: '0006 4603 1340', L: '060040', M: '0006234640', N: '00064046', O: '1001051636454130 3010', P: '000636454433 3303', Q: '100105163645413010 2240', R: '00063645443303 2340', S: '45361605041332 3241301001', T: '0646 2620', U: '060110304146', V: '062046', W: '0610233046', X: '0046 0640', Y: '0623 4623 2320', Z: '06460040',
  0: '1001051636454130 3010 1145', 1: '152620 1030', 2: '05163645440040', 3: '0516364544332342 4230100 1', 4: '3036023242', 5: '46060434433010', 6: '36160501103041423303', 7: '064610', 8: '1304051636454433130211 1130414233', 9: '43130405163645411000',
  '+': '2125 0343', '-': '0343', '=': '0242 0444', '(': '36141230', ')': '16343210', '/': '0046', '.': '2021', '!': '2622 2120', '?': '05163645342322 2120', '^': '042644', '*': '0145 0541',
};
const digits = (t: string): Pt[] => {
  const s = t.replace(/\D/g, ''), out: Pt[] = [];
  for (let i = 0; i + 1 < s.length; i += 2) out.push([Number(s[i]), Number(s[i + 1])]);
  return out;
};
const GLYPHS = Object.fromEntries(Object.entries(FONT).map(([k, v]) => [k, v.split(' ').filter((x) => x.length > 3).map(digits)]));

export class Pen {
  strokes: Stroke[] = [];
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private s = 1;
  private rot = 0;
  /** everything after this is drawn there, that big, that turned */
  at(x = 0, y = 0, z = 0, s = 1, rot = 0) {
    [this.ox, this.oy, this.oz, this.s, this.rot] = [x, y, z, s, rot];
    return this;
  }
  line(p: Pt[], c = WHITE, w = 0.06, shake = 1) {
    const k = Math.cos(this.rot) * this.s, n = Math.sin(this.rot) * this.s;
    this.strokes.push({ p: p.map(([x, y, z = 0]) => [this.ox + x * k - y * n, this.oy + x * n + y * k, this.oz + z * this.s]), w: w * this.s ** 0.6, c, shake: shake * this.s ** 0.5 });
    return this;
  }
  /** from a to b, bent sideways by k: an arm, a leg, a mouth */
  bow(a: Pt, b: Pt, k: number, c = WHITE, w = 0.06) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    return this.line(Array.from({ length: 9 }, (_, i) => {
      const t = i / 8, h = 4 * t * (1 - t) * k;
      return [a[0] + dx * t - dy * h, a[1] + dy * t + dx * h] as Pt;
    }), c, w);
  }
  round(x: number, y: number, rx: number, ry = rx, c = WHITE, w = 0.06, from = 0, to = 1.03, n = 22) {
    return this.line(Array.from({ length: n + 1 }, (_, i) => {
      const a = (from + ((to - from) * i) / n) * TAU;
      return [x + Math.cos(a) * rx, y + Math.sin(a) * ry] as Pt;
    }), c, w);
  }
  /** shading with the side of the chalk */
  hatch(x: number, y: number, rx: number, ry: number, c: number, gap = 0.13, w = 0.05) {
    for (let t = -0.92; t < 0.95; t += gap / Math.max(rx, ry)) {
      const h = Math.sqrt(1 - t * t) * 0.92;
      this.line([[x + rx * (t - h * 0.35), y - ry * h], [x + rx * (t + h * 0.35), y + ry * h]], c, w);
    }
    return this;
  }
  text(t: string, x: number, y: number, h: number, c = WHITE, w = 0.055) {
    const u = h / 6;
    [...t.toUpperCase()].forEach((k, i) => {
      for (const g of GLYPHS[k] ?? []) this.line(g.map(([a, b]) => [x + (i * 5.4 + a) * u, y + b * u]), c, w);
    });
    return this;
  }
  /** keeps only the first part of all that has been drawn since `from`, as if a hand were still drawing */
  cut(from: number, part: number) {
    if (part >= 1) return;
    const mine = this.strokes.splice(from), len = (s: Stroke) => s.p.reduce((a, q, i) => (i ? a + Math.hypot(q[0] - s.p[i - 1][0], q[1] - s.p[i - 1][1]) : 0), 0);
    let left = mine.reduce((a, s) => a + len(s), 0) * Math.max(0, part);
    for (const s of mine) {
      if (left <= 0) break;
      const p: Pt[] = [s.p[0]];
      for (let i = 1; i < s.p.length && left > 0; i++) {
        const [ax, ay, az = 0] = s.p[i - 1], [bx, by, bz = 0] = s.p[i], d = Math.hypot(bx - ax, by - ay), t = d > left ? left / d : 1;
        p.push([ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t]);
        left -= d;
      }
      this.strokes.push({ ...s, p });
    }
  }
}

/** what the drawings hear */
export interface Ears { beat: number; kick: number; snare: number; hat: number; voice: number; bass: number; wave: ArrayLike<number>; bands: ArrayLike<number> }

const eyes = (p: Pen, x: number, y: number, r: number, shut = false) => {
  for (const s of [-1, 1]) if (shut) p.bow([x + s * r - r * 0.35, y], [x + s * r + r * 0.35, y], -0.4);
  else p.line([[x + s * r, y - r * 0.25], [x + s * r, y + r * 0.3]], WHITE, 0.09);
};

export function drummer(p: Pen, e: Ears) {
  const nod = 0.12 * e.kick, hitL = e.snare, hitR = Math.max(e.hat, 0.2), y = 2.5 - nod;
  p.round(0, y + 0.55, 0.42, 0.46).hatch(0, y + 0.95, 0.4, 0.16, YELLOW, 0.1);
  eyes(p, 0.04, y + 0.6, 0.15);
  p.round(0.03, y + 0.36, 0.1, 0.04 + 0.12 * e.kick, PINK);
  p.bow([0, y + 0.08], [-0.05, 1.1], 0.06);
  const l: Pt = [-0.85, 1.45 + 0.9 * (1 - hitL)], r: Pt = [1.0, 1.75 + 0.75 * (1 - hitR)];
  p.bow([0, y - 0.15], l, 0.22).bow([0, y - 0.15], r, -0.22);
  p.line([l, [l[0] - 0.45, l[1] - 0.05 - 0.45 * hitL]], YELLOW).line([r, [r[0] + 0.45, r[1] - 0.05 - 0.35 * hitR]], YELLOW);
  // drums
  p.round(0, 0.62, 0.72 + 0.12 * e.kick, 0.66 + 0.12 * e.kick, BLUE, 0.075).round(0, 0.62, 0.52 + 0.14 * e.kick, 0.47 + 0.14 * e.kick, BLUE, 0.045).text('OF', -0.24, 0.45, 0.34, YELLOW);
  p.round(-1.25, 1.25, 0.42, 0.13, PINK).line([[-1.67, 1.25], [-1.64, 0.85], [-0.86, 0.85], [-0.83, 1.25]], PINK).line([[-1.6, 0.85], [-1.75, 0]]).line([[-0.9, 0.85], [-0.8, 0]]);
  const t = 0.22 * e.hat * Math.sin(e.beat * 25);
  p.line([[1.05, 1.62 - t], [1.95, 1.62 + t]], YELLOW, 0.075).line([[1.5, 1.62], [1.5, 0]]).line([[1.2, 0], [1.5, 0.3], [1.8, 0]]);
  if (e.snare > 0.6) for (let i = 0; i < 5; i++) p.line([[-1.25 + Math.cos(i * 0.6 + 0.4) * 0.5, 1.5 + Math.sin(i * 0.6 + 0.4) * 0.3], [-1.25 + Math.cos(i * 0.6 + 0.4) * 0.8, 1.5 + Math.sin(i * 0.6 + 0.4) * 0.55]], YELLOW);
}
export function guitarist(p: Pen, e: Ears) {
  const s = Math.sin(e.beat * Math.PI), hop = 0.18 * Math.abs(s), y = 2.35 + hop, sway = 0.16 * s;
  p.round(sway, y + 0.62, 0.36, 0.44);
  // hair that never rests
  for (let i = 0; i < 9; i++) p.bow([sway - 0.36 + i * 0.09, y + 0.95], [sway - 0.75 + i * 0.13 - 0.5 * s, y + 0.25 - 0.3 * (i % 3)], 0.2 * s, PINK, 0.05);
  p.bow([sway, y + 0.18], [0, 1.15 + hop], 0.08 * s).bow([0, 1.15 + hop], [-0.4, 0], 0.12).bow([0, 1.15 + hop], [0.45, 0], -0.12).line([[-0.4, 0], [-0.65, 0]]).line([[0.45, 0], [0.72, 0]]);
  const g = 0.35 + 0.12 * s, cx = 0.05, cy = 1.42 + hop, u = (a: number, b: number): Pt => [cx + a * Math.cos(g) - b * Math.sin(g), cy + a * Math.sin(g) + b * Math.cos(g)];
  p.line(Array.from({ length: 21 }, (_, i) => {
    const a = (i / 20) * TAU, r = 0.36 + 0.09 * Math.cos(2 * a);
    return u(-0.25 + Math.cos(a) * r * 1.25, Math.sin(a) * r);
  }), YELLOW, 0.075).line([u(0.1, 0.05), u(1.45, 0.05)], YELLOW).line([u(0.1, -0.05), u(1.45, -0.05)], YELLOW).round(...(u(-0.2, 0) as [number, number]), 0.1);
  // the strings show the sound
  p.line(Array.from({ length: 24 }, (_, i) => u(-0.5 + i * 0.082, 0.09 * (e.wave[i * 20] ?? 0) * Math.sin((i / 23) * Math.PI))), WHITE, 0.03);
  p.bow([sway, y], u(1.15, -0.05), -0.25).bow([sway, y], u(-0.2, 0.22 * Math.sin(e.beat * TAU)), 0.35);
}
/** mouth 0..1; at `mouth` > 1 it is bigger than the singer */
export function singer(p: Pen, e: Ears, mouth: number, breath: number) {
  const s = Math.sin(e.beat * Math.PI * 0.5), y = 2.5, r = 0.52 * (1 + 0.7 * breath);
  p.round(0.1 * s, y + 0.55 + 0.5 * breath, r, r * 1.05).round(0.1 * s, y + 0.55 + 0.5 * breath, r * 1.12, r * 1.18, YELLOW, 0.05, 0.02, 0.48);
  eyes(p, 0.1 * s, y + 0.75 + 0.6 * breath, 0.19, breath < 0.3 && e.voice > 0.55);
  const [mx, my] = mouthAt(e, breath);
  p.round(mx, my, 0.1 + 0.17 * mouth, 0.03 + 0.26 * mouth, PINK, 0.075);
  p.bow([0, y], [0, 1.2], 0.06 * s).line([[-0.48, 0.55], [0, 1.45], [0.48, 0.55], [-0.48, 0.55]], BLUE).line([[-0.16, 0.55], [-0.18, 0]]).line([[0.16, 0.55], [0.2, 0]]);
  p.bow([0, y - 0.3], [mx + 0.35, my - 0.32], -0.35).round(mx + 0.32, my - 0.18, 0.09, 0.11, YELLOW).line([[mx + 0.35, my - 0.3], [mx + 0.5, my - 0.62]], YELLOW, 0.08).bow([0, y - 0.3], [-0.8, 1.9 + 0.5 * s], 0.25);
}
export const mouthAt = (e: Ears, breath: number): [number, number] => [0.1 * Math.sin(e.beat * Math.PI * 0.5), 2.83 + 0.3 * breath];
export function cat(p: Pen, e: Ears, asleep = false) {
  const t = Math.sin(e.beat * Math.PI) * (asleep ? 0.2 : 1);
  if (asleep) {
    p.round(0, 0.42, 0.9, 0.42, YELLOW).round(0.62, 0.4, 0.33, 0.28, YELLOW).line([[0.4, 0.6], [0.45, 0.85], [0.6, 0.67]], YELLOW).line([[0.68, 0.67], [0.83, 0.84], [0.88, 0.55]], YELLOW).bow([-0.85, 0.3], [0.3, 0.1], -0.2, YELLOW);
    eyes(p, 0.65, 0.42, 0.12, true);
    for (let i = 0; i < 3; i++) p.text('Z', 1.1 + i * 0.35, 0.75 + i * 0.42 + 0.08 * Math.sin(e.beat + i), 0.22 + i * 0.1, BLUE);
    return;
  }
  p.round(0, 0.6, 0.42, 0.6, YELLOW).round(0.05 * t, 1.42, 0.4, 0.33, YELLOW).line([[-0.32, 1.6], [-0.34, 2.0], [-0.1, 1.74]], YELLOW).line([[0.12, 1.74], [0.36, 2.0], [0.36, 1.58]], YELLOW).bow([0.35, 0.15], [1.0, 0.9 + 0.35 * t], 0.35 * t - 0.3, YELLOW);
  eyes(p, 0.05 * t, 1.47, 0.16);
  p.round(0.05 * t, 1.3, 0.05 + 0.05 * e.voice, 0.03 + 0.08 * e.voice, PINK);
  for (const s of [-1, 1]) p.line([[s * 0.2, 1.33], [s * 0.62, 1.4]], WHITE, 0.03).line([[s * 0.2, 1.29], [s * 0.6, 1.24]], WHITE, 0.03);
}

/** small things for the flight */
export const DOODLES: ((p: Pen, e: Ears) => void)[] = [
  (p) => p.line(Array.from({ length: 11 }, (_, i) => [Math.sin((i * TAU * 2) / 5) * 0.9, Math.cos((i * TAU * 2) / 5) * 0.9]), YELLOW),
  (p, e) => p.line(Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * TAU, k = 0.055 * (1 + 0.25 * e.kick);
    return [16 * Math.sin(a) ** 3 * k, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * k];
  }), PINK, 0.08),
  (p) => p.round(-0.35, -0.6, 0.28, 0.2, BLUE).line([[-0.08, -0.55], [-0.08, 0.8], [0.7, 1.0], [0.7, -0.3]], BLUE).round(0.43, -0.35, 0.28, 0.2, BLUE),
  (p) => p.line([[0.15, 1.1], [-0.5, 0.05], [0.05, 0.1], [-0.2, -1.1], [0.6, 0.2], [0.02, 0.2], [0.15, 1.1]], YELLOW, 0.08),
  (p, e) => p.bow([-1, 0], [1, 0], 0.35).bow([-1, 0], [1, 0], -0.35).round(0.35 * Math.sin(e.beat), 0, 0.32, 0.32, BLUE).round(0.35 * Math.sin(e.beat), 0, 0.12, 0.12),
  (p) => p.bow([-0.9, 0], [0.6, 0], 0.32, GREEN).bow([-0.9, 0], [0.6, 0], -0.32, GREEN).line([[0.55, 0], [1.05, 0.42], [1.05, -0.42], [0.55, 0]], GREEN).round(-0.5, 0.08, 0.06),
  (p, e) => p.round(0, 0, 0.55, 0.55, PINK).bow([-1.15, -0.25], [1.15, 0.25], -0.16 + 0.05 * Math.sin(e.beat), YELLOW).bow([-1.15, -0.25], [1.15, 0.25], 0.16, YELLOW),
  (p, e) => p.line([[-0.32, -0.5], [-0.32, 0.4], [0, 1.1], [0.32, 0.4], [0.32, -0.5], [-0.32, -0.5]]).round(0, 0.3, 0.15, 0.15, BLUE).line([[-0.32, -0.1], [-0.7, -0.6], [-0.32, -0.5]], PINK).line([[0.32, -0.1], [0.7, -0.6], [0.32, -0.5]], PINK).line([[-0.2, -0.6], [0, -1.0 - 0.6 * e.bass], [0.2, -0.6]], YELLOW),
  (p, e) => cat(p, e),
  (p) => p.text('LA', -0.6, -0.4, 0.9, BLUE),
];
export const FORMULAS = ['E=MC^2', 'BASS+KICK=DROP', '4/4', 'DO RE MI FA', 'X=(A+B)/2', '1+1=11', 'F=440', '2*2=5!', 'SUS?', 'A^2+B^2=C^2', 'NOTA: 100', 'PI=3.14', '120 BPM', 'KOPYA YOK!'];
