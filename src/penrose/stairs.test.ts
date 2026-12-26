import { describe, expect, it } from 'vitest';
import { MAGIC, RISE, TURN, tile, walk } from './stairs';

const flat = (p: number[]) => {
  const d = p[0] * MAGIC[0] + p[1] * MAGIC[1] + p[2] * MAGIC[2];
  return p.map((v, i) => v - d * MAGIC[i]);
};

describe('impossible stairs', () => {
  it('always go up, one tile at a time', () => {
    for (let k = -40; k < 40; k++) {
      const a = tile(k), b = tile(k + 1);
      expect(b[1] - a[1]).toBeCloseTo(RISE, 9);
      expect(Math.abs(b[0] - a[0]) + Math.abs(b[2] - a[2])).toBeCloseTo(1, 9);
    }
  });
  it('but from one direction they come back to where they were', () => {
    for (let k = 0; k < TURN; k++) for (const turn of [-2, 1, 3]) flat(tile(k + turn * TURN)).forEach((v, i) => expect(v).toBeCloseTo(flat(tile(k))[i], 9));
  });
  it('walking is continuous', () => {
    for (let p = -20; p < 20; p += 0.25) {
      const a = walk(p).p, b = walk(p + 1e-6).p;
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(1e-5);
    }
  });
});
