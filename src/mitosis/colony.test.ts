import { describe, expect, it } from 'vitest';
import { rng } from '../util/math';
import { Colony, MAX } from './colony';

describe('colony', () => {
  it('doubles on every beat up to 512, and the cells do not lie on top of each other', () => {
    const c = new Colony(rng(3)), o = { space: 0.94, pull: 0.5, split: 0.4, time: 0 };
    c.seed(1, 0);
    for (let k = 1; k <= 10; k++) {
      c.divideAll();
      expect(c.cells.length).toBe(Math.min(MAX, 2 ** k));
      for (let i = 0; i < 30; i++) c.step(1 / 60, o);
    }
    for (let i = 0; i < 240; i++) c.step(1 / 60, o);
    let near = 0;
    for (const a of c.cells) {
      expect(Number.isFinite(a.x + a.y)).toBe(true);
      expect(a.mate).toBeNull();
      near += Math.min(...c.cells.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
    }
    expect(near / c.cells.length).toBeGreaterThan(1.2);
    c.cull(12);
    for (let i = 0; i < 90; i++) c.step(1 / 60, o);
    expect(c.cells.length).toBe(12);
  });
});
