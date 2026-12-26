import { describe, expect, it } from 'vitest';
import { DOODLES, FORMULAS, Pen, cat, drummer, guitarist, singer, type Ears } from './draw';

const e: Ears = { beat: 1.3, kick: 0.5, snare: 0.9, hat: 0.4, voice: 0.6, bass: 0.5, wave: new Float32Array(1024), bands: new Float32Array(24) };
describe('chalk', () => {
  it('draws everybody inside a small box, without broken numbers', () => {
    for (const f of [drummer, guitarist, cat, (p: Pen, x: Ears) => cat(p, x, true), (p: Pen, x: Ears) => singer(p, x, 0.5, 0.5), ...DOODLES]) {
      const p = new Pen();
      f(p, e);
      expect(p.strokes.length).toBeGreaterThan(0);
      for (const s of p.strokes) for (const q of s.p) for (const v of q) expect(Math.abs(v ?? 0)).toBeLessThan(5);
    }
  });
  it('knows every letter it has to write', () => {
    for (const t of [...FORMULAS, 'DROP', '321']) for (const c of t.replace(/[ :]/g, '')) {
      const p = new Pen().text(c, 0, 0, 1);
      expect(p.strokes.length, c).toBeGreaterThan(0);
      for (const s of p.strokes) for (const [x, y] of s.p) expect(x >= 0 && x <= 0.7 && y >= 0 && y <= 1.01, c).toBe(true);
    }
  });
  it('a half finished drawing has half the length', () => {
    const p = new Pen().line([[0, 0], [2, 0]]).line([[0, 1], [2, 1]]);
    p.cut(0, 0.75);
    expect(p.strokes.map((s) => s.p[s.p.length - 1][0])).toEqual([2, 1]);
  });
});
