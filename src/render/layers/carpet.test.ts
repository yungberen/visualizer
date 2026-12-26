import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Carpet } from './carpet';

describe('Carpet', () => {
  it('is woven to the end by the drop, flies, meets the others, and slows down at night', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Carpet();
    const run = (s: number, o: (t: number) => Partial<AudioFeatures>) => {
      for (let i = 0; i < Math.round(s * 60); i++) x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 120 === 0, ...o(i / 60 / s) }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(2, () => ({ state: 'calm' }));
    expect(x.woven).toBeLessThan(0.4);
    expect(x.dist).toBe(0);
    run(6, (t) => ({ state: 'build', buildup: t }));
    expect(x.woven).toBe(1);
    run(1 / 60, () => ({ state: 'drop', dropHit: true }));
    run(3, () => ({ state: 'drop' }));
    expect(x.cam).toBe('CHASE');
    expect(x.dist).toBeGreaterThan(60);
    expect(x.fleet).toBe(1);
    run(6, () => ({ state: 'drop' }));
    expect(x.fleet).toBeGreaterThan(1);
    run(6, () => ({ state: 'breakdown' }));
    expect(x.cam).toBe('NIGHT');
    expect(x.speed).toBeLessThan(6);
    run(0.1, () => ({ state: 'calm' }));
    expect(x.woven).toBeLessThan(0.4);
  });
});
