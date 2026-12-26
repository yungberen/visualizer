import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Pinball } from './pinball';

describe('Pinball', () => {
  it('plays one ball, twelve in the drop with a paw among them, and loses all of them after the tilt', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Pinball(), seen: string[] = [];
    let paw = 0;
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < Math.round(s * 60); i++) {
        x.update({ ...new AudioEngine().f, bpm: 120, level: 0.6, dropHit: false, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
        paw = Math.max(paw, x.table.paw.r);
        if (seen[seen.length - 1] !== x.cam) seen.push(x.cam);
      }
    };
    run(3, { state: 'calm' });
    expect(x.table.balls.length).toBe(1);
    expect(paw).toBe(0);
    run(1 / 60, { state: 'drop', dropHit: true });
    run(15.9, { state: 'drop' });
    expect(x.table.balls.length).toBe(12);
    expect(paw).toBeGreaterThan(1);
    run(40, { state: 'breakdown' });
    expect(x.table.balls.length).toBe(0);
    expect(seen).toEqual(['PLAYER', 'BALL', 'TOP', 'MATRIX', 'PLAYER', 'TILT']);
  });
});
