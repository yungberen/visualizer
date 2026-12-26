import { describe, expect, it } from 'vitest';
import { PART, buildBird, sampleBird } from './bird';
import { BAR, GAP, Score, WAITING } from './score';

describe('score', () => {
  const play = (s: Score, sec: number, bands: (i: number) => number[], dense = false) => {
    for (let i = 0; i < sec * 60; i++) s.step(1 / 60, 120, bands(i), i % 120 === 0, dense);
  };
  it('writes the loud band on its own wire and leaves rests in silence', () => {
    const s = new Score();
    play(s, 4, () => [0, 0, 0, 0, 0]);
    expect(s.birds.length).toBe(0);
    play(s, 4, (i) => [0, 0, 0, i % 60 < 30 ? 0.9 : 0, 0]);
    expect(s.birds.length).toBeGreaterThan(4);
    expect(s.birds.every((b) => b.line === 3)).toBe(true);
    expect(s.waiting.length).toBe(WAITING);
  });
  it('keeps the poles on the bar lines', () => {
    const s = new Score();
    s.x = 2.2;
    play(s, 20, () => [0, 0, 0, 0, 0]);
    const off = s.x / BAR - Math.round(s.x / BAR);
    expect(Math.abs(off)).toBeLessThan(0.02);
  });
  it('wires hang from the poles and come to rest', () => {
    const s = new Score();
    s.pluck(2, 1);
    play(s, 0.1, () => [0, 0, 0, 0, 0]);
    expect(Math.abs(s.wireY(2, BAR / 2) - s.wireY(1, BAR / 2) - GAP)).toBeGreaterThan(0.02);
    expect(s.wireY(2, BAR)).toBeCloseTo(2 * GAP, 5);
    play(s, 12, () => [0, 0, 0, 0, 0]);
    expect(s.wireY(2, BAR / 2) - s.wireY(1, BAR / 2)).toBeCloseTo(GAP, 3);
  });
});

describe('bird', () => {
  it('closes its wings against its body', () => {
    const g = buildBird(), p = g.getAttribute('position'), f = g.getAttribute('aFold'), r = g.getAttribute('aRig');
    let open = 0, shut = 0;
    for (let i = 0; i < p.count; i++) if (r.getX(i) === PART.wing) {
      open = Math.max(open, Math.abs(p.getX(i)));
      shut = Math.max(shut, Math.abs(f.getX(i)));
    }
    expect(open).toBeGreaterThan(1);
    expect(shut).toBeLessThan(0.23);
  });
  it('samples both wings alike', () => {
    const s = sampleBird(4000);
    let l = 0, r = 0;
    for (let i = 0; i < 4000; i++) if (s[i * 4 + 3] > 0) s[i * 4] < 0 ? l++ : r++;
    expect(l).toBeGreaterThan(700);
    expect(Math.abs(l - r)).toBeLessThan(80);
    expect(s.every(Number.isFinite)).toBe(true);
  });
});
