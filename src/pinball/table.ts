/** The playfield seen from above: x -5..5, y 0 (drain) .. 20 (top). Everything that moves is a circle or a flipper. */
export const HALF = 5, LONG = 20, R = 0.27;
export type P2 = [number, number];
export interface Ball { x: number; y: number; vx: number; vy: number; live: boolean; wait: number; spin: number }
export interface Bumper { x: number; y: number; r: number; hit: number }
export interface Wall { a: P2; b: P2; /** speed it adds */ kick: number; hit: number }
export const BUMPERS: [number, number, number][] = [[-1.9, 14.6, 0.85], [1.6, 15.2, 0.85], [-0.1, 12.2, 0.85], [-3.4, 11.4, 0.55], [3.3, 11.9, 0.55]];
const line = (pts: P2[], kick = 0): Wall[] => pts.slice(1).map((b, i) => ({ a: pts[i], b, kick, hit: 0 }));
/** the arch at the top, as short straight pieces */
const ARCH: P2[] = Array.from({ length: 25 }, (_, i) => {
  const w = Math.PI * (1 - i / 24);
  return [Math.cos(w) * HALF, 15 + Math.sin(w) * HALF];
});
export const LANES: P2[][] = [[[-HALF, 0], [-HALF, 15]], [[HALF, 0], [HALF, 15]], ARCH, [[-HALF, 6.4], [-3.95, 5.2], [-3.95, 3.9], [-2.35, 2.75]], [[HALF, 6.4], [3.95, 5.2], [3.95, 3.9], [2.35, 2.75]], [[-1.0, 17.0], [-1.0, 18.2]], [[1.0, 17.0], [1.0, 18.2]], [[-3.0, 16.6], [-3.0, 17.6]], [[3.0, 16.6], [3.0, 17.6]]];
export const SLINGS: P2[][] = [[[-3.0, 7.4], [-1.75, 5.0], [-3.0, 5.7], [-3.0, 7.4]], [[3.0, 7.4], [1.75, 5.0], [3.0, 5.7], [3.0, 7.4]]];
export const FLIP = 1.85, PIVOT = 2.3;

export class Table {
  balls: Ball[] = [];
  bumpers: Bumper[] = BUMPERS.map(([x, y, r]) => ({ x, y, r, hit: 0 }));
  walls: Wall[] = [...LANES.flatMap((l) => line(l)), ...SLINGS.flatMap((l) => [...line(l.slice(0, 2), 9), ...line(l.slice(1))])];
  /** left and right flipper, 0 down to 1 up */
  up = [0, 0];
  score = 0;
  hits = 0;
  /** the machine has been shaken: flippers are dead */
  tilt = false;
  /** a cat's paw on the glass side: a big round thing that swats, r = 0 when it is away */
  paw = { x: 0, y: 0, r: 0 };
  private hold = [0, 0];

  constructor(private random: () => number) {}

  /** a ball comes in from the top */
  launch(wait = 0) {
    this.balls.push({ x: 0, y: 0, vx: 0, vy: 0, live: false, wait, spin: 0 });
  }
  /** the end of flipper s (0 left, 1 right) */
  tip(s: number): P2 {
    const w = -0.52 + 1.08 * this.up[s], d = s ? -1 : 1;
    return [d * (-PIVOT + Math.cos(w) * FLIP), 2.6 + Math.sin(w) * FLIP];
  }

  /** `power` 0..1 is the music: it makes bumpers kick harder */
  step(dt: number, power: number) {
    const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
    for (const b of this.bumpers) b.hit *= Math.exp(-dt / 0.13);
    for (const w of this.walls) w.hit *= Math.exp(-dt / 0.13);
    for (let k = 0; k < n; k++) {
      const was = [this.up[0], this.up[1]];
      for (const s of [0, 1]) {
        const d = s ? -1 : 1, near = !this.tilt && this.balls.some((b) => b.live && b.vy < 0 && b.y < 3.3 && b.y > 1.2 && b.x * d < -0.15 && b.x * d > -PIVOT - 0.2);
        this.hold[s] = near ? 0.11 : this.hold[s] - h;
        this.up[s] = Math.min(1, Math.max(0, this.up[s] + (this.hold[s] > 0 ? h / 0.045 : -h / 0.12)));
      }
      for (const b of this.balls) {
        if (!b.live) {
          b.wait -= h;
          if (b.wait > 0) continue;
          Object.assign(b, { live: true, x: (this.random() - 0.5) * 6, y: 18, vx: (this.random() - 0.5) * 9, vy: -2 - 4 * this.random() });
        }
        b.vy -= 11.5 * h;
        const v = Math.hypot(b.vx, b.vy);
        if (v > 27) {
          b.vx *= 27 / v;
          b.vy *= 27 / v;
        }
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.spin += b.vx * h;
        for (const q of this.bumpers) {
          const dx = b.x - q.x, dy = b.y - q.y, d = Math.hypot(dx, dy) || 1e-3;
          if (d > q.r + R) continue;
          this.bounce(b, dx / d, dy / d, q.r + R - d, 0.6, 7 + 9 * power);
          q.hit = 1;
          this.score += 1000;
          this.hits++;
        }
        if (this.paw.r) {
          const dx = b.x - this.paw.x, dy = b.y - this.paw.y, d = Math.hypot(dx, dy) || 1e-3;
          if (d < this.paw.r + R) this.bounce(b, dx / d, dy / d, this.paw.r + R - d, 0.5, 13);
        }
        for (const w of this.walls) if (this.segment(b, w.a, w.b, R, 0.62, w.kick ? w.kick + 5 * power : 0)) {
          if (!w.kick) continue;
          w.hit = 1;
          this.score += 250;
          this.hits++;
        }
        for (const s of [0, 1]) {
          const moving = (this.up[s] - was[s]) / h;
          this.segment(b, [s ? PIVOT : -PIVOT, 2.6], this.tip(s), R + 0.16, 0.35, moving > 1 ? 17 + 6 * power : 0);
        }
        if (b.y < -0.6 || Math.abs(b.x) > HALF + 1 || b.y > LONG + 1) Object.assign(b, { live: false, wait: 0.25 + 0.5 * this.random() });
      }
      this.pairs();
      was[0] = this.up[0];
      was[1] = this.up[1];
    }
  }
  private bounce(b: Ball, nx: number, ny: number, deep: number, keep: number, kick: number) {
    b.x += nx * deep;
    b.y += ny * deep;
    const v = b.vx * nx + b.vy * ny;
    if (v < 0) {
      b.vx -= (1 + keep) * v * nx;
      b.vy -= (1 + keep) * v * ny;
    }
    if (kick) {
      const out = b.vx * nx + b.vy * ny;
      if (out < kick) {
        b.vx += (kick - out) * nx;
        b.vy += (kick - out) * ny;
      }
    }
  }
  private segment(b: Ball, a: P2, c: P2, r: number, keep: number, kick: number) {
    const lx = c[0] - a[0], ly = c[1] - a[1], t = Math.min(1, Math.max(0, ((b.x - a[0]) * lx + (b.y - a[1]) * ly) / (lx * lx + ly * ly))), dx = b.x - a[0] - lx * t, dy = b.y - a[1] - ly * t, d = Math.hypot(dx, dy) || 1e-3;
    if (d > r) return false;
    this.bounce(b, dx / d, dy / d, r - d, keep, kick);
    return true;
  }
  private pairs() {
    const L = this.balls;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-3;
      if (!a.live || !b.live || d > 2 * R) continue;
      const nx = dx / d, ny = dy / d, v = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny, deep = (2 * R - d) / 2;
      a.x -= nx * deep;
      a.y -= ny * deep;
      b.x += nx * deep;
      b.y += ny * deep;
      if (v > 0) continue;
      a.vx += v * nx;
      a.vy += v * ny;
      b.vx -= v * nx;
      b.vy -= v * ny;
    }
  }
}
