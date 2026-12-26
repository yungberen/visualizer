import { describe, expect, it } from 'vitest';
import { rng } from '../util/math';
import { HALF, LONG, Table } from './table';

describe('pinball table', () => {
  it('keeps 12 balls inside for a minute, they hit things all the time, and flippers bring them back up', () => {
    const t = new Table(rng(5));
    for (let i = 0; i < 12; i++) t.launch(i * 0.2);
    let out = 0, lost = 0, seen = 0;
    for (let i = 0; i < 3600; i++) {
      t.paw = { x: 4 * Math.sin(i / 9), y: 11, r: i % 1200 < 300 ? 1.1 : 0 };
      const was = t.balls.map((b) => b.live);
      t.step(1 / 60, 0.7);
      t.balls.forEach((b, k) => {
        expect(Number.isFinite(b.x + b.y + b.vx + b.vy)).toBe(true);
        if (!b.live) { if (was[k]) lost++; return; }
        seen++;
        if (Math.abs(b.x) > HALF + 0.1 || b.y > LONG + 0.1) out++;
      });
    }
    expect(out).toBe(0);
    expect(t.hits).toBeGreaterThan(300);
    // a ball stays in play for several seconds
    expect(seen / 60 / Math.max(1, lost)).toBeGreaterThan(4);
  });
});
