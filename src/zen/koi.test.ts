import { describe, expect, it } from 'vitest';
import { KOI, School, Spray, buildKoi, buildRocks } from './koi';

const run = (s: School, t: number, circle = 0, speed = 1) => {
  let top = -9;
  for (let i = 0; i < t * 60; i++) {
    s.update(1 / 60, circle, speed, 0.5);
    for (const f of s.fish) top = Math.max(top, f.y);
  }
  return top;
};
describe('zen garden', () => {
  it('koi stay in the sand until they are told to jump, and come back', () => {
    const s = new School();
    expect(run(s, 5)).toBeLessThan(0);
    s.jump(0, 4, 2, 3);
    s.jumpNext(2, 1);
    expect(run(s, 1.2)).toBeGreaterThan(3.5);
    expect(run(s, 4) > 0).toBe(true);
    expect(s.fish.every((f) => f.y < 0 && f.size < 1.05)).toBe(true);
  });
  it('in the build they make a ring', () => {
    const s = new School();
    run(s, 6, 1, 3);
    for (const f of s.fish) expect(Math.abs(Math.hypot(f.x, f.z) - 2.85)).toBeLessThan(0.7);
    expect(new Set(s.fish.map((f) => Math.round(Math.atan2(f.z, f.x) * 5))).size).toBe(KOI);
  });
  it('sand and meshes have no broken numbers', () => {
    const p = new Spray(10);
    p.add(25, 1, 0, 0, 0, 1, 3);
    expect([...p.from, ...p.speed].every(Number.isFinite)).toBe(true);
    expect(p.from[3]).toBe(1);
    for (const g of [buildKoi(), buildRocks()]) for (const k in g.attributes) expect((g.getAttribute(k).array as Float32Array).every(Number.isFinite)).toBe(true);
  });
});
