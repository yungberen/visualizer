import { describe, expect, it } from 'vitest';
import { COLS, Spit, profile } from './spit';

describe('spit', () => {
  it('writes the sound where the grill is, bass below on top of the wide end, and carries it round', () => {
    const s = new Spit(), loud = new Array(24).fill(0).map((_, i) => (i < 4 ? 1 : 0));
    for (let i = 0; i < 300; i++) s.roast(0.05, 0, loud);
    expect(s.radius(1, 0.9)).toBeGreaterThan(profile(0.9) + 0.8);
    expect(s.radius(1, 0.3)).toBeCloseTo(profile(0.3), 1);
    // silence now: only what passes the grill gets flat
    for (let i = 0; i < 20; i++) s.roast(0.05, 0, new Array(24).fill(0));
    expect(s.radius(0.5, 0.9)).toBeLessThan(profile(0.9) + 0.5);
    expect(s.radius(-1, 0.9)).toBeGreaterThan(profile(0.9) + 0.8);
  });
  it('the knife leaves a flat raw strip only where it was', () => {
    const s = new Spit();
    s.data.fill(255);
    const before = s.radius(2, 0.5);
    expect(s.cut(2, 0.4, 0.6)).toBe(before);
    expect(s.radius(2, 0.5)).toBeLessThan(before - 0.9);
    expect(s.radius(2, 0.8)).toBe(profile(0.8) + 1.25);
    expect(s.radius(2 + (20 / COLS) * 6.283, 0.5)).toBe(before);
  });
});
