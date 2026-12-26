import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Mitosis } from './mitosis';

describe('Mitosis', () => {
  it('starts the drop from one cell, doubles it on every beat, starts over after 32 beats and calms down to a few', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Mitosis(), seen: string[] = [], n: number[] = [];
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < Math.round(s * 60); i++) {
        x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
        if (seen[seen.length - 1] !== x.cam) seen.push(x.cam);
        if (n[n.length - 1] !== x.colony.cells.length) n.push(x.colony.cells.length);
      }
    };
    run(2, { state: 'build', buildup: 0.8 });
    n.length = 0;
    run(1 / 60, { state: 'drop', dropHit: true });
    run(16.2, { state: 'drop' });
    expect(n).toEqual([2, 4, 8, 16, 32, 64, 128, 256, 512, 2]);
    run(3, { state: 'breakdown' });
    expect(x.colony.alive).toBeLessThanOrEqual(13);
    expect(seen).toEqual(['SPINDLE', 'SPLIT', 'TISSUE', 'HUNT', 'FACE', 'SPLIT', 'SLEEP']);
  });
});
