import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Crash } from './crash';

describe('Crash', () => {
  it('collects errors in the build-up and lets them out at the drop', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Crash();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, kickHit: i % 30 === 0, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(3, { state: 'calm' });
    expect(x.desk.errors).toHaveLength(0);
    run(4, { state: 'build', buildup: 0.4 });
    const some = x.desk.errors.length;
    run(4, { state: 'build', buildup: 0.95 });
    expect(x.desk.errors.length - some).toBeGreaterThan(some);
    expect(x.cam).toBe('SCREEN');
    run(1 / 60, { state: 'drop', dropHit: true });
    expect(x.cam).toBe('OUT');
    run(5, { state: 'drop' });
    expect(x.out).toBeGreaterThan(0.99);
    expect(x.desk.errors).toHaveLength(0);
    // messages that bounce never sink through the floor
    for (const b of x.desk.bodies) expect(b.y).toBeLessThanOrEqual(300 - 58 + 8);
    const first = x.desk.program;
    run(5, { state: 'drop' });
    expect(x.desk.program).not.toBe(first);
    run(5, { state: 'breakdown' });
    expect(x.desk.program).toBe('sleep');
    expect(x.out).toBe(0);
    expect(x.night).toBeGreaterThan(0.95);
    run(1, { state: 'calm' });
    expect(x.desk.program).toBe('desk');
  });
});
