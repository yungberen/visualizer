import { describe, expect, it } from 'vitest';
import { rng } from '../util/math';
import { ABYSS, axisX, axisY, floorY, Swim, type SwimInput } from './swim';

const DT = 1 / 60;
const run = (sw: Swim, a: SwimInput, secs: number, each?: (sw: Swim) => void) => {
  for (let i = 0; i < Math.round(secs / DT); i++) {
    sw.update(a, DT);
    each?.(sw);
  }
};
const CALM: SwimInput = { level: 0.5, bass: 0.4, kick: 0, buildup: 0, drop: 0 };
const BUILD: SwimInput = { level: 0.5, bass: 0.8, kick: 0, buildup: 1, drop: 0 };

describe('canyon', () => {
  it('axis and floor are periodic', () => {
    const r = rng(7);
    const L = ABYSS.period;
    for (let i = 0; i < 200; i++) {
      const x = (r() - 0.5) * 30;
      const z = (r() - 0.5) * 400;
      expect(Math.abs(axisX(z + L) - axisX(z))).toBeLessThan(1e-9);
      expect(Math.abs(axisY(z + L) - axisY(z))).toBeLessThan(1e-9);
      expect(Math.abs(floorY(x, z + L) - floorY(x, z))).toBeLessThan(1e-9);
    }
  });

  it('floor rises into walls', () => {
    for (let i = 0; i < 20; i++) {
      const z = i * 2.13 - 7;
      expect(floorY(axisX(z) + 7.5, z)).toBeGreaterThan(5);
      expect(floorY(axisX(z) - 7.5, z)).toBeGreaterThan(5);
      expect(floorY(axisX(z), z)).toBeLessThan(0.6);
    }
  });
});

describe('Swim', () => {
  it('calm: slow net progress', () => {
    const sw = new Swim();
    run(sw, CALM, 60);
    expect(sw.s).toBeGreaterThan(10);
    expect(sw.s).toBeLessThan(30);
  });

  it('build-up: current wins', () => {
    const calm = new Swim();
    run(calm, CALM, 60);
    const sw = new Swim();
    let back = false;
    run(sw, BUILD, 60, (w) => (back ||= w.speed < 0));
    expect(sw.s).toBeLessThan(calm.s);
    expect(back).toBe(true);
  });

  it('drop: surge forward', () => {
    const sw = new Swim();
    run(sw, { ...CALM, drop: 1 }, 3);
    expect(sw.speed).toBeGreaterThan(2);
  });

  it('lap counts boundary crossings, weird never falls', () => {
    const sw = new Swim();
    sw.s = 39.9;
    run(sw, CALM, 5);
    expect(sw.lap).toBe(1);
    expect(sw.peakLap).toBe(1);
    const w = sw.weird;
    let minWeird = w;
    let t = 0;
    while (sw.lap > 0 && t++ < 6000) {
      sw.update(BUILD, DT);
      minWeird = Math.min(minWeird, sw.weird);
    }
    expect(sw.lap).toBe(0);
    expect(sw.peakLap).toBe(1);
    expect(minWeird).toBeGreaterThanOrEqual(w);
  });

  it('huge dt is clamped', () => {
    const sw = new Swim();
    const s0 = sw.s;
    sw.update({ ...CALM, drop: 1 }, 0.5);
    expect(Math.abs(sw.s - s0)).toBeLessThan(0.5 * 5);
    expect(Number.isFinite(sw.s)).toBe(true);
  });
});
