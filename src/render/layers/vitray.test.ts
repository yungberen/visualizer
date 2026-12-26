import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Vitray } from './vitray';

describe('Vitray', () => {
  it('breaks the window at the drop and puts another picture together afterwards', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Vitray();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, kickHit: i % 30 === 0, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(3, { state: 'calm' });
    expect(x.out).toBe(0);
    run(3, { state: 'build', buildup: 0.9 });
    expect(x.cam).toBe('WINDOW');
    expect(x.out).toBe(0);
    run(1 / 60, { state: 'drop', dropHit: true });
    expect([x.cam, x.out, x.figure]).toEqual(['NAVE', 1, 0]);
    run(20, { state: 'drop' });
    expect(x.out).toBe(1);
    expect(x.burst).toBeGreaterThan(19);
    run(3, { state: 'breakdown' });
    // half of it is still in the air
    expect(x.out).toBeGreaterThan(0.3);
    expect(x.figure).toBe(1);
    run(4, { state: 'breakdown' });
    expect(x.out).toBe(0);
    expect(x.night).toBeGreaterThan(0.95);
  });
});
