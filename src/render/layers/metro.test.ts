import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Metro } from './metro';

describe('Metro', () => {
  it('lies flat, lifts at the drop, and passes a station on every beat', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Metro();
    let n = 0;
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++, n++) x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, beatPhase: (n % 30) / 30, barHit: n % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(3, { state: 'calm' });
    expect(x.lift).toBeLessThan(0.01);
    run(3, { state: 'build', buildup: 0.8 });
    expect(x.cam).toBe('ARRIVE');
    run(1 / 60, { state: 'drop', dropHit: true });
    expect(x.cam).toBe('RIDE');
    run(8, { state: 'drop' });
    expect(x.lift).toBeGreaterThan(0.99);
    const from = x.ride;
    run(4, { state: 'drop' });
    expect(x.ride - from).toBeCloseTo(8, 1);
    // on the beat the ride is at a half, where the stations are
    while (n % 30 !== 1) run(1 / 60, { state: 'drop' });
    expect(Math.abs((x.ride % 1) - 0.5)).toBeLessThan(0.08);
    run(6, { state: 'breakdown' });
    expect(x.lift).toBeLessThan(0.5);
  });
});
