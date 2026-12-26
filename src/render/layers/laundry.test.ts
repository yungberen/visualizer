import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Laundry } from './laundry';

describe('Laundry', () => {
  it('machines stay on the wall, dance in foam at the drop, the ride starts after 16 beats, and all goes back at night', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Laundry(), at = () => x.machines.map((m) => new THREE.Vector3().setFromMatrixPosition(m.m));
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(3, { state: 'calm' });
    expect(Math.max(...at().map((p) => p.z))).toBeLessThan(-0.5);
    run(1 / 60, { state: 'drop', dropHit: true });
    run(4, { state: 'drop' });
    expect(x.cam).toBe('PARTY');
    expect(x.foam).toBeGreaterThan(0);
    expect(Math.min(...at().map((p) => p.z))).toBeGreaterThan(0);
    // nobody stands in somebody else
    const p = at();
    for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(p[i].x - p[j].x, p[i].z - p[j].z)).toBeGreaterThan(2.9);
    run(4.5, { state: 'drop' });
    expect(x.cam).toBe('DRUM');
    run(8, { state: 'breakdown' });
    expect(x.cam).toBe('FISH');
    expect(x.out).toBe(0);
    expect(x.foam).toBeLessThan(-2.2);
  });
});
