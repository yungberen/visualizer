import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { ROWS } from '../../domino/pictures';
import { Domino } from './domino';

describe('Domino', () => {
  const c = new THREE.Color(1, 0.2, 0.1);
  const run = (d: Domino, s: number, o: Partial<AudioFeatures>, each = () => {}) => {
    for (let i = 0; i < s * 60; i++) {
      const p = (i / 30) % 1;
      d.update({ ...new AudioEngine().f, bpm: 120, level: 0.6, dropHit: false, kick: Math.exp(-p * 4), ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
      each();
    }
  };

  it('only moves forward, keeps standing dominoes between the two fronts, and turns when a picture is done', () => {
    const d = new Domino();
    let last = d.fall.slice(), pass = d.passes;
    run(d, 40, { state: 'calm' }, () => {
      if (d.passes === pass) expect(d.fall.every((v, i) => v >= last[i])).toBe(true);
      expect(d.fall.every((v, i) => d.rise[i] > v)).toBe(true);
      last = d.fall.slice();
      pass = d.passes;
    });
    expect(d.passes).toBeGreaterThanOrEqual(2);
  });

  it('stands them all up in a build-up and lets the giant start the drop', () => {
    const d = new Domino();
    run(d, 12, { state: 'calm' });
    run(d, 4, { state: 'build', buildup: 0.1 });
    run(d, 2, { state: 'build', buildup: 0.95 });
    expect(Math.min(...d.rise)).toBeGreaterThan(ROWS);
    expect(Math.max(...d.fall)).toBeLessThan(0);
    expect(d.giant).toBeLessThan(0.2);
    expect(d.cam).toBe('GIANT');
    run(d, 1 / 60, { state: 'drop', dropHit: true });
    run(d, 0.2, { state: 'drop' });
    expect(Math.max(...d.fall)).toBeLessThan(0);
    run(d, 1.5, { state: 'drop' });
    expect(d.giant).toBeGreaterThan(1.5);
    expect(d.fall[72]).toBeGreaterThan(40);
    expect(d.fall[72]).toBeGreaterThan(d.fall[0] + 20);
  });
});
