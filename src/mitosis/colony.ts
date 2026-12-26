/** Cells that divide. One unit is the radius of a grown cell. */
export interface Cell {
  x: number; y: number; r: number;
  /** the other half, while they still hang together: 1 one body .. 0 two cells */
  mate: Cell | null; bond: number;
  /** direction of the spindle */
  axis: number;
  /** 0..1 how far the chromosomes stand in line */
  ready: number;
  hue: number; seed: number;
  /** 1 alive .. 0 gone */
  life: number; dying: boolean;
}
export const MAX = 512;

export class Colony {
  cells: Cell[] = [];
  constructor(private random: () => number) {}

  seed(n: number, wide: number) {
    this.cells = Array.from({ length: n }, () => {
      const w = this.random() * 7, d = Math.sqrt(this.random()) * wide;
      return this.born(Math.cos(w) * d, Math.sin(w) * d);
    });
  }
  private born(x: number, y: number): Cell {
    return { x, y, r: 1, mate: null, bond: 0, axis: this.random() * Math.PI, ready: 0, hue: this.random(), seed: this.random(), life: 1, dying: false };
  }
  get alive() {
    return this.cells.filter((c) => !c.dying).length;
  }
  /** cell c becomes two */
  divide(c: Cell) {
    if (c.dying || this.cells.length >= MAX) return;
    if (c.mate) c.mate.mate = null;
    const dx = Math.cos(c.axis) * 0.12, dy = Math.sin(c.axis) * 0.12, b: Cell = { ...c, x: c.x + dx, y: c.y + dy, seed: this.random(), hue: (c.hue + (this.random() - 0.5) * 0.42 + 1) % 1 };
    c.x -= dx;
    c.y -= dy;
    c.mate = b;
    b.mate = c;
    c.bond = b.bond = 1;
    c.r = b.r = c.r * 0.86;
    this.cells.push(b);
  }
  divideAll() {
    for (const c of [...this.cells]) this.divide(c);
  }
  /** all but n cells fade away; the ones in the middle stay */
  cull(n: number) {
    [...this.cells].filter((c) => !c.dying).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)).slice(n).forEach((c) => (c.dying = true));
  }

  /** `space` is how far cells keep apart, `pull` how strongly they stay together, `split` seconds for one division; `bodies` push cells aside (x, y, r) */
  step(dt: number, o: { space: number; pull: number; split: number; time: number; bodies?: [number, number, number][] }) {
    const L = this.cells;
    for (const c of L) {
      c.r += (1 - c.r) * (1 - Math.exp(-dt / 0.35));
      if (c.dying) c.life -= dt / (0.3 + 0.7 * c.seed);
      if (c.mate) {
        c.bond = Math.max(0, c.bond - dt / o.split);
        c.ready = c.bond;
      }
      // the same weak pull everywhere, or the middle is crushed
      const pull = o.pull / Math.max(1, Math.hypot(c.x, c.y) / 3);
      c.x += (-c.x * pull + 0.22 * Math.sin(o.time * 0.7 + c.seed * 40)) * dt;
      c.y += (-c.y * pull + 0.22 * Math.cos(o.time * 0.6 + c.seed * 70)) * dt;
    }
    for (const c of L) if (c.mate && c.bond <= 0) {
      c.mate.mate = null;
      c.mate = null;
      // the next spindle stands across the last one
      c.axis += Math.PI / 2 + (this.random() - 0.5) * 0.7;
    }
    this.cells = L.filter((c) => c.life > 0);
    for (const c of this.cells) if (c.mate && c.mate.life <= 0) c.mate = null;
    // sort along x, so that a cell meets only its neighbours
    const S = [...this.cells].sort((a, b) => a.x - b.x);
    for (let k = 0; k < 4; k++) for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
      const a = S[i], b = S[j], far = (a.r + b.r) * o.space, dx = b.x - a.x;
      if (dx > 2.6 * o.space) break;
      const dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-3, want = a.mate === b ? far * (1 - a.bond) ** 0.7 : far;
      if (d >= want) continue;
      const q = (0.5 * (want - d) * (a.mate === b ? 0.5 : 0.45)) / d;
      a.x -= dx * q;
      a.y -= dy * q;
      b.x += dx * q;
      b.y += dy * q;
    }
    for (const [x, y, r] of o.bodies ?? []) for (const c of this.cells) {
      const dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy) || 1e-3;
      if (d > r + c.r) continue;
      c.x += (dx / d) * (r + c.r - d) * 0.6;
      c.y += (dy / d) * (r + c.r - d) * 0.6;
    }
  }
}
/** the colony as a face, u and v -1..1: 0 skin, 1 eye, 2 mouth, 3 tongue, 4 cheek */
export function face(u: number, v: number, mouth: number, wink: number): number {
  const a = Math.abs(u), shut = u > 0 ? wink : 0;
  if (((a - 0.36) / 0.14) ** 2 + ((v - 0.28) / (0.21 * (1 - 0.75 * shut))) ** 2 < 1) return 1;
  const h = 0.12 + 0.36 * mouth;
  if ((u / 0.52) ** 2 + ((v + 0.22) / h) ** 2 < 1 && v < -0.18) return v < -0.22 - 0.55 * h && a < 0.3 ? 3 : 2;
  return ((a - 0.68) / 0.15) ** 2 + ((v + 0.05) / 0.12) ** 2 < 1 ? 4 : 0;
}
/** or as a heart that beats: 2 inside, 0 outside */
export function heart(u: number, v: number, beat: number): number {
  const s = 0.52 + 0.14 * beat, x = Math.abs(u) / s, y = (v + 0.12) / s;
  return x * x + (y - 0.75 * Math.sqrt(x)) ** 2 < 1 ? 2 : 0;
}
