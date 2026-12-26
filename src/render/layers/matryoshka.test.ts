import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { ROW } from '../../matryoshka/nest';
import { Matryoshka } from './matryoshka';

describe('Matryoshka', () => {
  it('packs the row in the build-up, opens a doll every 2 beats, then calls the crowd, and sleeps', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Matryoshka();
    const run = (s: number, o: (t: number) => Partial<AudioFeatures>) => {
      for (let i = 0; i < Math.round(s * 60); i++) x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 120 === 0, ...o(i / 60 / s) }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(2, () => ({ state: 'calm' }));
    expect(x.count).toBe(ROW);
    run(8, (t) => ({ state: 'build', buildup: t }));
    expect(x.packed).toBeGreaterThan(0.99);
    expect(x.count).toBeLessThan(ROW);
    run(1 / 60, () => ({ state: 'drop', dropHit: true }));
    run(6, () => ({ state: 'drop' }));
    expect(x.cam).toBe('DIVE');
    expect(x.depth).toBeGreaterThan(5);
    expect(x.count).toBeLessThan(6);
    run(4, () => ({ state: 'drop' }));
    expect(x.cam).toBe('CROWD');
    expect(x.count).toBeGreaterThan(100);
    run(1, () => ({ state: 'breakdown' }));
    expect(x.cam).toBe('SLEEP');
    expect(x.count).toBe(ROW);
  });
});
