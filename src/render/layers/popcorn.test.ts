import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { COUNT } from '../../popcorn/pan';
import { Popcorn } from './popcorn';

describe('Popcorn', () => {
  it('holds back in the build, pops at the drop, makes a ring, and is clouds at night', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Popcorn(), seen = new Set<string>();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) {
        x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, kickHit: i % 30 === 0, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
        seen.add(x.cam);
      }
    };
    run(4, { state: 'build', buildup: 0.9 });
    expect(x.pan.done).toBeLessThan(COUNT * 0.1);
    run(1 / 60, { state: 'drop', dropHit: true });
    run(1.5, { state: 'drop' });
    expect(x.pan.done).toBeGreaterThan(COUNT * 0.8);
    run(7, { state: 'drop' });
    expect([...seen]).toEqual(expect.arrayContaining(['BURST', 'RING']));
    run(8, { state: 'breakdown' });
    expect(x.cam).toBe('CLOUDS');
    expect(x.pan.done).toBe(COUNT);
  });
});
