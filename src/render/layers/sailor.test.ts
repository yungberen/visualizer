import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Sailor } from './sailor';

describe('Sailor', () => {
  it('pumps his biceps in turns with the kick, both in the drop, and rests at night', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Sailor(), seen: string[] = [], turn: number[] = [];
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < Math.round(s * 60); i++) {
        x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 120 === 0, kick: Math.exp(-(i % 30) / 8), ...o }, 1 / 60, 16 / 9, c, c, c, 1, false);
        if (seen[seen.length - 1] !== x.cam) seen.push(x.cam);
        turn.push(Math.sign(x.pump[0] - x.pump[1]));
      }
    };
    run(4, { state: 'calm' });
    expect(new Set(turn)).toEqual(new Set([1, -1]));
    run(1 / 60, { state: 'drop', dropHit: true });
    run(15.9, { state: 'drop' });
    expect(Math.min(...x.pump)).toBeGreaterThan(0.6);
    run(3, { state: 'breakdown' });
    expect(Math.max(...x.pump)).toBeLessThan(0.1);
    expect(seen).toEqual(['POSE', 'PUMP', 'KRAKEN', 'FIST', 'LOVE', 'NIGHT']);
  });
});
