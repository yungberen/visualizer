import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Ricochet } from './ricochet';

describe('Ricochet', () => {
  it('climbs in a build-up, plays in canon at the drop, goes dark in the breakdown', () => {
    const c = new THREE.Color(1, 0.2, 0.1), r = new Ricochet();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) r.update({ ...new AudioEngine().f, bpm: 120, bass: 0.6, dropHit: false, kickHit: i % 60 === 0, snareHit: i % 60 === 30, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
    };
    run(3, { state: 'calm' });
    const ball = () => r.path.at(0)!.p[1], town = r.path.town, count = r.path.pads.length;
    expect(count).toBeGreaterThan(50);
    run(3, { state: 'build', buildup: 0.95 });
    expect(r.path.pads.length).toBe(count);
    expect(ball()).toBeGreaterThan(town + 4);
    expect(r.followers).toBeLessThan(1.1);
    run(1 / 60, { state: 'drop', dropHit: true });
    expect(r.cam).toBe('TOWN');
    run(3, { state: 'drop' });
    expect(r.followers).toBeGreaterThan(50);
    run(6, { state: 'breakdown' });
    expect(r.night).toBeGreaterThan(0.9);
  });
});
