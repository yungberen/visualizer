import { describe, expect, it } from 'vitest';
import { KINDS, LIMBS, bend, person } from './figures';
import { SHERDS, WIDE, smash, warp } from './sherds';

describe('amphora', () => {
  it('people keep their limbs and stay in their field', () => {
    for (const k of KINDS) for (let b = 0; b < 16; b += 0.37) {
      const p = person(k, b, 1, 1);
      expect(p.limbs.length).toBeLessThanOrEqual(LIMBS);
      for (const l of p.limbs) {
        for (const v of l) expect(Number.isFinite(v)).toBe(true);
        expect(Math.max(Math.abs(l[0]), Math.abs(l[2]))).toBeLessThan(0.55);
        expect(Math.min(l[1], l[3])).toBeGreaterThan(-0.03);
      }
    }
    const j = bend([0, 0], [0.3, 0], 0.2, 0.2, 1);
    expect(Math.hypot(...j)).toBeCloseTo(0.2);
    expect(j[1]).toBeGreaterThan(0);
  });
  it('every patch knows its sherd, and its rivals are enough to cut it', () => {
    const s = smash(60, 40), seen = new Set<number>();
    for (let q = 0; q < s.pos.length / 4; q += 4) {
      const id = s.own[q * 3 + 2];
      seen.add(id);
      const x = (s.pos[q * 4] + s.pos[(q + 1) * 4]) / 2, y = (s.pos[q * 4 + 3] + s.pos[(q + 2) * 4 + 3]) / 2, [a, b] = warp(x, y);
      const mine = Math.hypot(a - s.own[q * 3], b - s.own[q * 3 + 1]), theirs = Math.min(...s.rival.flatMap((r) => [0, 2].map((k) => Math.hypot(a - r[q * 4 + k], b - r[q * 4 + k + 1]))));
      expect(mine < theirs).toBe(s.owner(x, y) === id);
    }
    expect(seen.size).toBe(SHERDS);
    expect(s.owner(0.0001, 5)).toBe(s.owner(WIDE - 0.0001, 5));
  });
});
