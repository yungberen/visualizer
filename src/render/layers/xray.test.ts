import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Xray } from './xray';

describe('Xray', () => {
  it('moves one bag a bar, races in the build-up, clears the belt for the whale', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Xray();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, kickHit: i % 30 === 0, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(4, { state: 'calm' });
    const calm = x.belt;
    expect(calm).toBeCloseTo(2 * 3.9, 0);
    run(4, { state: 'build', buildup: 0.95 });
    expect(x.cam).toBe('BELT');
    expect(x.belt - calm).toBeGreaterThan(calm * 3);
    run(1 / 60, { state: 'drop', dropHit: true });
    expect(x.cam).toBe('WHALE');
    run(3, { state: 'drop' });
    expect(x.whale).toBeGreaterThan(0.99);
    run(4, { state: 'breakdown' });
    expect(x.night).toBeGreaterThan(0.9);
    run(4, { state: 'calm' });
    expect(x.whale).toBeLessThan(0.01);
    expect(['BELT', 'TURN', 'CLOSE']).toContain(x.cam);
  });
});
