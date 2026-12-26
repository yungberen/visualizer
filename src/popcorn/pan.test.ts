import { describe, expect, it } from 'vitest';
import { CLOUDS, COLUMNS, COUNT, KERNEL_R, Pan, RIM_R, buildCorn } from './pan';

const flat = new Float32Array(CLOUDS), run = (p: Pan, s: number, float = 0) => {
  for (let i = 0; i < s * 120; i++) p.step(1 / 120, 0, float, flat);
};
describe('popcorn', () => {
  it('kernels come to rest inside the pan', () => {
    const p = new Pan();
    run(p, 4);
    for (let i = 0; i < COUNT; i++) {
      expect(Math.hypot(p.pos[i * 3], p.pos[i * 3 + 2])).toBeLessThan(RIM_R);
      expect(p.pos[i * 3 + 1]).toBeGreaterThan(KERNEL_R * 0.9);
      expect(p.pos[i * 3 + 1]).toBeLessThan(1);
    }
  });
  it('the burst pops every kernel, tidy brings kernels back', () => {
    const p = new Pan();
    run(p, 2);
    p.burst();
    run(p, 1);
    expect(p.done).toBeGreaterThan(COUNT * 0.95);
    expect(Math.max(...p.pos)).toBeGreaterThan(1.5);
    for (let i = 0; i < 1200; i++) {
      p.tidy(20);
      p.step(1 / 120, 0, 0, flat);
    }
    expect(p.done).toBeLessThan(120);
    expect(p.pos.every(Number.isFinite) && p.quat.every(Number.isFinite)).toBe(true);
  });
  it('floats as clouds above the pan', () => {
    const p = new Pan();
    run(p, 6, 1);
    let low = 0;
    for (let i = 0; i < COUNT; i++) low += p.pos[i * 3 + 1] < 1 ? 1 : 0;
    expect(low).toBeLessThan(COUNT * 0.05);
  });
  it('makes columns as high as the bands', () => {
    const p = new Pan(), bands = Float32Array.from({ length: COLUMNS }, (_, b) => (b > 12 ? 1 : 0.1)), top = [0, 0];
    p.popSome(COUNT, 3, 99);
    for (let i = 0; i < 360; i++) p.step(1 / 120, 0, 0, flat, 1, bands);
    for (let i = 0; i < COUNT; i += COLUMNS) for (const s of [0, 1]) top[s] = Math.max(top[s], p.pos[(i + s * 11) * 3 + 1]);
    expect(top[1]).toBeGreaterThan(top[0] + 2);
  });
  it('has a mesh without broken numbers', () => {
    const g = buildCorn(1);
    for (const k in g.attributes) expect((g.getAttribute(k).array as Float32Array).every(Number.isFinite)).toBe(true);
  });
});
