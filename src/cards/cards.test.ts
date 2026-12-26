import { describe, expect, it } from 'vitest';
import { HIGH, HOUSE, LEVELS, TALL, hop } from './house';

describe('cards', () => {
  it('the house stands: every level is on the one below, tents touch at the top', () => {
    expect(HOUSE.length).toBe(LEVELS * (LEVELS + 1) + (LEVELS * (LEVELS - 1)) / 2);
    const end = (s: (typeof HOUSE)[number], k: number) => [s.x - (k * TALL * Math.sin(s.tilt)) / 2, s.y + (k * TALL * Math.cos(s.tilt)) / 2];
    for (const s of HOUSE) expect(Math.min(end(s, 1)[1], end(s, -1)[1])).toBeGreaterThan(-1e-6);
    const [a, b] = HOUSE;
    expect(end(a, 1)[0]).toBeCloseTo(end(b, 1)[0]);
    expect(end(a, -1)[0]).toBeLessThan(end(b, -1)[0]);
    expect(Math.max(...HOUSE.map((s) => end(s, 1)[1]))).toBeLessThan(HIGH + 0.01);
    HOUSE.slice(1).forEach((s, i) => expect(s.level).toBeGreaterThanOrEqual(HOUSE[i].level));
  });
  it('a won card jumps lower every time and never goes under the table', () => {
    const tops: number[] = [];
    let last = hop(0.8, 0, 0, 5, 2).y, up = false;
    for (let t = 0.01; t < 5; t += 0.01) {
      const y = hop(0.8, t, 0, 5, 2).y;
      expect(y).toBeGreaterThanOrEqual(0);
      if (up && y < last) tops.push(last);
      up = y > last;
      last = y;
    }
    expect(tops.length).toBeGreaterThan(2);
    tops.slice(1).forEach((t, i) => expect(t).toBeLessThan(tops[i]));
  });
});
