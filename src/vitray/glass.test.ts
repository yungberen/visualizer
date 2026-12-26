import { describe, expect, it } from 'vitest';
import { FIGURES, arch, cutGlass, glassGeometry, type P2 } from './glass';

const area = (p: P2[]) => Math.abs(p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0)) / 2;

describe('stained glass', () => {
  it('fills the window without gaps and without overlap', () => {
    FIGURES.forEach((_, i) => {
      const s = cutGlass(i);
      expect(s.length).toBeGreaterThan(450);
      expect(s.length).toBeLessThan(1400);
      expect(s.reduce((q, c) => q + area(c.poly), 0)).toBeCloseTo(area(arch()), 1);
      expect(new Set(s.map((c) => c.color)).size).toBeGreaterThan(5);
      // nothing is so small that it is only lead
      expect(s.filter((c) => area(c.poly) < 0.004).length).toBeLessThan(s.length * 0.03);
      const p = glassGeometry(s).getAttribute('position').array;
      expect(p.every(Number.isFinite)).toBe(true);
    });
  });
});
