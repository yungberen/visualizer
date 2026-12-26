import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Bricks } from './bricks';

describe('Bricks', () => {
  it('builds on the beat, is finished at the drop, changes the model, and the sock steps at night', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Bricks();
    let step = 0;
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) {
        x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
        step = Math.max(step, x.step);
      }
    };
    run(4, { state: 'calm' });
    expect(x.built).toBeGreaterThan(0.2);
    expect(x.built).toBeLessThan(0.5);
    run(1 / 60, { state: 'drop', dropHit: true });
    expect(x.built).toBe(1);
    expect(x.cam).toBe('HERO');
    run(9, { state: 'drop' });
    expect(x.model).toBe(1);
    expect(step).toBe(0);
    run(5, { state: 'breakdown' });
    expect(step).toBeGreaterThan(0.98);
    run(1, { state: 'calm' });
    expect(x.model).toBe(2);
    expect(x.built).toBeLessThan(0.3);
  });
});
