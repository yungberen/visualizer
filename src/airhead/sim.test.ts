import { describe, expect, it } from 'vitest';
import { BODY, NODES, SEG, TubeMan } from './sim';

describe('TubeMan', () => {
  const run = (m: TubeMan, s: number, blow: (t: number) => number, wild = 0.4) => {
    let peak = 0;
    for (let i = 0; i < s * 60; i++) {
      m.update(blow(i / 60), wild, 1 / 60);
      peak = Math.max(peak, m.top);
    }
    return peak;
  };
  const full = (BODY - 1) * SEG;

  it('stands when blown up, collapses when the fan stops, and gets up again', () => {
    const m = new TubeMan(1);
    run(m, 3, () => 1);
    expect(m.top).toBeGreaterThan(full * 0.85);
    run(m, 4, () => 0);
    expect(m.top).toBeLessThan(full * 0.35);
    expect(run(m, 1.5, () => 1)).toBeGreaterThan(full * 0.85);
  });

  it('stays in one piece on wild pressure and uneven frames', () => {
    const m = new TubeMan(2);
    for (let i = 0; i < 1800; i++) m.update(Math.random(), 1.5, 0.004 + Math.random() * 0.06);
    for (let i = 1; i < BODY; i++) expect(Math.hypot(...[0, 1, 2].map((c) => m.p[i * 3 + c] - m.p[i * 3 - 3 + c]))).toBeLessThan(SEG * 1.6);
    for (let i = 0; i < NODES * 3; i++) expect(Number.isFinite(m.p[i])).toBe(true);
    for (let i = 0; i < NODES; i++) expect(Math.hypot(m.front[i * 3], m.front[i * 3 + 1], m.front[i * 3 + 2])).toBeCloseTo(1, 3);
  });
});
