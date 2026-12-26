import { describe, expect, it } from 'vitest';
import { Carve, SIZES } from './carve';
import { type Figure, cat, dancer, dist, singer } from './figures';

const top = (f: Figure) => Math.max(...f.bones.map((q) => Math.max(q[1] + q[4], q[3] + q[5])), ...(f.outline ?? []).map((p) => p[1]));
const low = (f: Figure) => Math.min(...f.bones.map((q) => Math.min(q[1] - q[4], q[3] - q[5])), ...(f.outline ?? []).map((p) => p[1]));

describe('carve', () => {
  it('puts every piece inside both figures at once', () => {
    const c = new Carve(), p = [0, 0, 0];
    for (const [a, b] of [[dancer(3.4, 0), dancer(3.4, 1)], [singer(1, 0), singer(0.2, 0.5)], [cat(0.8, 0), cat(-0.8, 1)]]) {
      c.set(a, b);
      for (let i = 0; i < 1500; i++) {
        const s = i % 3;
        const fit = c.place(s, (i * 0.754877) % 1, (i * 0.569841) % 1, (i * 0.438579) % 1, p, 0);
        const h = (p[1] - c.bottom) / (c.top - c.bottom), y = (f: Figure) => low(f) + h * (top(f) - low(f));
        // one cell of the grid is 0.07 wide
        expect(dist(a, p[0], y(a))).toBeLessThan(0.03 - SIZES[fit] * 0.5);
        expect(dist(b, p[2], y(b))).toBeLessThan(0.03 - SIZES[fit] * 0.5);
      }
    }
  });
  it('never leaves a piece outside, not even at the ends of the range', () => {
    const c = new Carve(), a = dancer(2.3, 0), p = [0, 0, 0];
    c.set(a, a);
    for (const u of [0, 1]) for (const v of [0, 1]) {
      c.place(0, u, v, u, p, 0);
      expect(dist(a, p[0], p[1])).toBeLessThan(0.02);
    }
  });
  it('fills the whole figure, raised hands included', () => {
    const c = new Carve(), a = dancer(0.9, 0), b = dancer(0.9, 1), p = [0, 0, 0], seen = new Set<string>();
    c.set(a, b);
    for (let i = 0; i < 4000; i++) {
      c.place(0, (i * 0.754877) % 1, (i * 0.569841) % 1, (i * 0.438579) % 1, p, 0);
      seen.add(`${Math.round(p[0] / 0.1)},${Math.round(((p[1] - c.bottom) / (c.top - c.bottom)) * 32)}`);
    }
    let cells = 0, hit = 0;
    for (let i = -20; i <= 20; i++) for (let j = 1; j < 32; j++) if (dist(a, i * 0.1, low(a) + (j / 32) * (top(a) - low(a))) < -0.07) {
      cells++;
      if (seen.has(`${i},${j}`)) hit++;
    }
    expect(cells).toBeGreaterThan(80);
    expect(hit / cells).toBeGreaterThan(0.93);
  });
});
