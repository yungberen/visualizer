import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Globe } from './globe';

describe('Globe', () => {
  it('dives at the drop, and every head finds a body again', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Globe();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, kickHit: i % 30 === 0, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(3, { state: 'calm' });
    expect(x.toss + 0).toBe(0);
    const calm = x.depth;
    run(1 / 60, { state: 'drop', dropHit: true });
    expect(x.cam).toBe('DIVE');
    run(12.3, { state: 'drop' });
    // about one ball every seven beats
    expect(x.depth - calm).toBeGreaterThan(2);
    expect(x.depth - calm).toBeLessThan(6);
    run(2, { state: 'breakdown' });
    expect(x.toss).toBeGreaterThan(5);
    expect(Math.abs(x.toss - Math.round(x.toss))).toBeLessThan(1e-6);
    const deep = x.depth;
    x.cam = 'FRONT';
    run(1, { state: 'breakdown' });
    expect(x.depth).toBeLessThan(deep);
  });
});
