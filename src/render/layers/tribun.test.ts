import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Tribun } from './tribun';

describe('Tribun', () => {
  it('changes the picture every 16 beats, counts down, shouts GOL at the drop, and lights phones at night', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Tribun(), seen = new Set<string>();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 30; i++) {
        x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 60 === 0, ...o }, 1 / 30, 16 / 9, c, c, c, 1, true);
        seen.add(x.show);
      }
    };
    run(26, { state: 'calm' });
    expect([...seen]).toEqual(['stripes', 'eyes', 'bars', 'pong']);
    run(1, { state: 'build', buildup: 0.8 });
    expect(x.show).toBe('count');
    run(1 / 30, { state: 'drop', dropHit: true });
    run(3, { state: 'drop' });
    expect(x.show).toBe('gol');
    expect(x.flare).toBeGreaterThan(0.9);
    run(4, { state: 'breakdown' });
    expect(x.show).toBe('night');
    expect(x.cam).toBe('LIGHTS');
    expect(x.flare).toBeLessThan(0.1);
  });
});
