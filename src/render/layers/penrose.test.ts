import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Penrose } from './penrose';

describe('Penrose', () => {
  it('holds the trick while calm, gives it away at the drop, and finds it again', () => {
    const c = new THREE.Color(1, 0.2, 0.1), p = new Penrose();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) p.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, kickHit: i % 30 === 0, barHit: i % 120 === 0, beatPhase: (i / 30) % 1, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(3, { state: 'calm' });
    expect(p.cam).toBe('RING');
    expect(p.trick).toBeGreaterThan(0.9);
    expect(p.climb).toBeCloseTo(6, 0);
    run(1 / 60, { state: 'drop', dropHit: true });
    run(2, { state: 'drop' });
    expect(p.cam).toBe('TUNNEL');
    expect(p.trick).toBe(0);
    run(2, { state: 'build', buildup: 0.1 });
    expect(p.cam).toBe('RING');
    expect(p.trick).toBeGreaterThan(0.9);
    run(5, { state: 'breakdown' });
    expect(p.night).toBeGreaterThan(0.9);
  });
});
