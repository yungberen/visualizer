import { describe, expect, it } from 'vitest';
import { BALL, Path } from './path';

describe('ricochet path', () => {
  it('builds every pad where the ball is, as a mirror for its flight', () => {
    const p = new Path(0.5);
    for (let i = 0; i < 80; i++) {
      p.advance(i % 7 === 3 ? 0.31 : 0.5);
      const before = p.at(0)!, pad = p.hit(i % 4 === 1, 0.5), after = p.at(0)!;
      const d = before.p.map((v, k) => v - pad.p[k]);
      expect(Math.hypot(...d)).toBeCloseTo(BALL, 5);
      // the change of speed is along the normal
      const dv = after.v.map((v, k) => v - before.v[k]), l = Math.hypot(...dv);
      dv.forEach((v, k) => expect(v / l).toBeCloseTo(pad.n[k], 5));
      after.p.forEach((v, k) => expect(v).toBeCloseTo(before.p[k], 6));
    }
    const y = p.at(0)!.p[1];
    expect(y).toBeGreaterThan(3);
    expect(y).toBeLessThan(20);
  });

  it('a follower one beat behind meets the same pads', () => {
    const p = new Path(0.5);
    for (let i = 0; i < 20; i++) {
      p.advance(0.5);
      p.hit(false, 0.5);
    }
    const pads = p.pads.slice(-4);
    [3, 2, 1, 0].forEach((k, i) => {
      const b = p.at(k * 0.5 - 1e-6 * 0)!;
      expect(Math.hypot(...b.p.map((v, c) => v - pads[i].p[c]))).toBeCloseTo(BALL, 4);
    });
  });

  it('spreads out instead of piling up', () => {
    const p = new Path(0.5);
    for (let i = 0; i < 120; i++) {
      p.advance(0.5);
      p.hit(false, 0.5);
    }
    let close = 0;
    p.pads.forEach((a, i) => p.pads.slice(i + 1).forEach((b) => (close += Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) < 1.6 ? 1 : 0)));
    expect(close).toBeLessThan(20);
    expect(Math.max(...p.pads.map((q) => Math.hypot(q.p[0], q.p[2])))).toBeLessThan(45);
  });
});
