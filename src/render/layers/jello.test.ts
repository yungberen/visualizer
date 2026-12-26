import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Jello } from './jello';

describe('Jello', () => {
  it('crouches in a build-up, flies at the drop, glows at night', () => {
    const c = new THREE.Color(1, 0.2, 0.1), j = new Jello();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) j.update({ ...new AudioEngine().f, bpm: 120, bass: 0.6, dropHit: false, kickHit: i % 30 === 0, snareHit: i % 60 === 30, kick: Math.exp(-((i / 30) % 1) * 4), ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    const top = () => j.tower.feet()[5];
    run(3, { state: 'calm' });
    const rest = top();
    run(3, { state: 'build', buildup: 0.95 });
    expect(top()).toBeLessThan(rest * 0.85);
    run(1 / 60, { state: 'drop', dropHit: true });
    expect(j.cam).toBe('LOW');
    run(0.4, { state: 'drop' });
    expect(j.tower.flying).toBe(true);
    expect(top()).toBeGreaterThan(rest * 1.3);
    run(6, { state: 'breakdown' });
    expect(j.tower.flying).toBe(false);
    expect(j.night).toBeGreaterThan(0.9);
  });
});
