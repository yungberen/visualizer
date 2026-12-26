import { describe, expect, it } from 'vitest';
import type { Ears } from '../chalk/draw';
import { rng } from '../util/math';
import { C, H, Picture, SHOWS, Tifo, W, count } from './tifo';

const e: Ears = { beat: 1.3, kick: 0.5, snare: 0.9, hat: 0.4, voice: 0.6, bass: 0.5, wave: new Float32Array(1024), bands: new Float32Array(24).fill(0.5) };
describe('tifo', () => {
  it('every picture has more than one colour, in the middle where all can see it', () => {
    for (const [k, f] of Object.entries(SHOWS)) for (const t of [0.5, 3.7, 9.2]) {
      const p = new Picture();
      f(p, e, t);
      expect(new Set(p.px.filter((_, i) => Math.abs((i % W) - W / 2) < 80)).size, k).toBeGreaterThan(1);
    }
    expect(count(new Picture(), 3, 0).px.includes(C.white)).toBe(true);
  });
  it('people turn their cards one after another and end with the right picture', () => {
    const t = new Tifo(rng(1)), p = new Picture().fill(C.red);
    const busy = t.step(1 / 60, p.px);
    expect(busy).toBe(W * H);
    for (let i = 0; i < 6; i++) t.step(1 / 60, p.px);
    const half = t.data.filter((_, j) => j % 4 === 2);
    expect(new Set(half).size).toBeGreaterThan(20);
    for (let i = 0; i < 40; i++) t.step(1 / 60, p.px);
    expect(t.step(1 / 60, p.px)).toBe(0);
    expect(t.data[1]).toBe(C.red);
  });
});
