import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Museum } from './museum';

describe('Museum', () => {
  it('hangs a new painting every 8 beats of the drop and lets the strokes move over', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Museum(), seen: string[] = [];
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < Math.round(s * 60); i++) {
        x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
        if (seen[seen.length - 1] !== x.cam) {
          seen.push(x.cam);
          expect(x.turn).toBeLessThan(0.1 + (seen.length === 1 ? 1 : 0));
        }
      }
    };
    run(2, { state: 'calm' });
    run(2, { state: 'build', buildup: 0.9 });
    run(1 / 60, { state: 'drop', dropHit: true });
    run(15.9, { state: 'drop' });
    run(3, { state: 'breakdown' });
    expect(seen).toEqual(['STARRY', 'SCREAM', 'WAVE', 'SUNFLOWERS', 'VORTEX', 'LILIES']);
    expect(x.turn).toBe(1);
  });
});
