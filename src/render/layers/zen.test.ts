import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Zen } from './zen';

describe('Zen', () => {
  it('keeps the koi in the sand until the drop, then a giant one jumps first', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Zen();
    let top = 0, size = 0;
    const run = (s: number, o: Partial<AudioFeatures>) => {
      top = size = 0;
      for (let i = 0; i < s * 60; i++) {
        x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, kickHit: i % 30 === 0, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
        for (const f of x.school.fish) if (f.y > top) [top, size] = [f.y, f.size];
      }
    };
    run(5, { state: 'calm' });
    expect(top).toBe(0);
    run(1 / 60, { state: 'drop', dropHit: true, kickHit: true });
    expect(x.cam).toBe('LEAP');
    run(2, { state: 'drop' });
    expect(top).toBeGreaterThan(3.5);
    expect(size).toBeGreaterThan(3);
    run(3, { state: 'breakdown', kickHit: false });
    run(4, { state: 'breakdown', kickHit: false });
    expect(x.cam).toBe('MOON');
    expect(top).toBeGreaterThan(1.5);
  });
});
