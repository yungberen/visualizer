import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Doner } from './doner';

describe('Doner', () => {
  it('is cut thin in the build, peeled in the drop, a disco ball after 16 beats, and closed at night', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Doner();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(4, { state: 'calm' });
    expect(x.cuts).toBeGreaterThan(5);
    expect(x.long).toBe(0);
    run(3, { state: 'build', buildup: 1 });
    expect(x.size).toBeLessThan(0.5);
    run(1 / 60, { state: 'drop', dropHit: true });
    run(4, { state: 'drop' });
    expect(x.cam).toBe('RIBBON');
    expect(x.long).toBeGreaterThan(5);
    expect(x.disco).toBe(0);
    run(5, { state: 'drop' });
    expect(x.disco).toBe(1);
    run(3, { state: 'breakdown' });
    expect(x.cam).toBe('CAT');
    expect(x.long).toBe(0);
    expect(x.disco).toBe(0);
  });
});
