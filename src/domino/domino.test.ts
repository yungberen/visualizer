import { describe, expect, it } from 'vitest';
import { GAP, TAIL, TALL, THICK, tilt } from './chain';
import { COLS, PICTURES, ROWS, paint } from './pictures';

describe('domino chain', () => {
  it('never pushes a top edge through the domino it falls on', () => {
    for (let d = 0.02; d < TAIL - 1; d += 0.07) {
      const a = tilt(d), n = tilt(d - 1);
      // top front corner of this one, measured from the back face of the next one
      const z = TALL * Math.sin(a) - GAP + THICK * Math.cos(n), y = TALL * Math.cos(a) - THICK * Math.sin(n);
      expect(z * Math.cos(n) - y * Math.sin(n)).toBeLessThan(1e-6);
    }
  });
  it('is smooth and ends at rest', () => {
    for (let d = 0; d < TAIL; d += 0.01) expect(tilt(d + 0.01) - tilt(d)).toBeGreaterThan(-1e-9);
    expect(tilt(TAIL)).toBeCloseTo(Math.acos(THICK / GAP), 3);
  });
  it('paints every picture with several inks', () => {
    const p = new Uint8Array(COLS * ROWS);
    PICTURES.forEach((_, i) => {
      paint(i, p);
      expect(new Set(p).size).toBeGreaterThanOrEqual(4);
      expect(Math.max(...p)).toBeLessThan(5);
    });
  });
});
