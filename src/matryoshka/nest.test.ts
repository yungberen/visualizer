import { describe, expect, it } from 'vitest';
import { HOME, ROW, THICK, pack, radius, size } from './nest';

describe('nest', () => {
  it('a smaller doll fits in the bigger one', () => {
    const q = size(1) / size(0);
    for (let y = 0.1; y < 2.11 * q; y += 0.02) expect(q * radius(y / q)).toBeLessThan(radius(y) - THICK * 0.9);
  });
  it('all go into the biggest, one after the other, and nobody jumps into a closed doll', () => {
    expect(pack(0).every((p, k) => p.x === HOME[k] && p.y === 0 && !p.inside && p.open === 0)).toBe(true);
    let packed = 0;
    for (let b = 0; b <= 1; b += 0.01) {
      const p = pack(b), n = p.filter((d) => d.inside).length;
      expect(n).toBeGreaterThanOrEqual(packed);
      packed = n;
      p.forEach((d, k) => { if (d.y > 0.5 && !d.inside) expect(p[k - 1].open).toBeGreaterThan(0.1); });
    }
    const end = pack(1);
    expect(end.filter((d) => d.inside).length).toBe(ROW - 1);
    for (const d of end) expect(Math.abs(d.x) + d.y + d.open).toBeLessThan(1e-3);
  });
});
