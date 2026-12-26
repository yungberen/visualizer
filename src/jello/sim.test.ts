import { describe, expect, it } from 'vitest';
import { TIERS, Tower } from './sim';

describe('jelly tower', () => {
  const run = (t: Tower, s: number, crouch = 0) => {
    let landed = 0;
    for (let i = 0; i < s * 60; i++) {
      t.update(1 / 60, crouch);
      landed += t.landed;
    }
    return landed;
  };
  const rest = TIERS.reduce((s, t) => s + t.h, 0);

  it('crouches, jumps apart, lands tier by tier and settles', () => {
    const t = new Tower();
    run(t, 2, 1);
    expect(t.feet()[5]).toBeLessThan(rest * 0.7);
    t.jump();
    run(t, 0.45);
    const f = t.feet();
    for (let i = 1; i < 5; i++) expect(t.tiers[i].lift).toBeGreaterThan(t.tiers[i - 1].lift);
    expect(f[5]).toBeGreaterThan(rest * 1.3);
    expect(run(t, 3)).toBe(5);
    run(t, 6);
    expect(t.flying).toBe(false);
    expect(t.feet()[5]).toBeCloseTo(rest, 1);
  });

  it('stays bounded under constant abuse', () => {
    const t = new Tower();
    for (let i = 0; i < 1200; i++) {
      if (i % 9 === 0) t.kick(1.2);
      if (i % 14 === 0) t.slap(i % 28 ? 1.5 : -1.5, 0.7, 2);
      if (i % 200 === 0) t.jump();
      t.update(0.01 + (i % 5) * 0.01, 0);
      for (const k of t.tiers) {
        expect(Math.abs(k.x)).toBeLessThan(3);
        expect(Math.abs(k.twist)).toBeLessThan(6);
      }
    }
  });
});
