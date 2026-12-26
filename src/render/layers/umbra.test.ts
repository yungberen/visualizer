import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Umbra } from './umbra';

describe('Umbra', () => {
  it('holds the junk in the air, lets it fall before the drop, picks it up again', () => {
    const c = new THREE.Color(1, 0.2, 0.1), u = new Umbra();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 30; i++) u.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, kickHit: i % 15 === 0, beatHit: i % 15 === 0, barHit: i % 60 === 0, ...o }, 1 / 30, 16 / 9, c, c, c, 1, true);
    };
    const height = () => u.pos.reduce((s, v, i) => (i % 4 === 1 ? s + v : s), 0) / (u.pos.length / 4), far = () => u.pos.reduce((s, v, i) => (i % 4 === 0 ? Math.max(s, Math.abs(v)) : s), 0);
    run(1.5, { state: 'calm' });
    expect(height()).toBeGreaterThan(1.1);
    // nobody stands about in the light
    expect(far()).toBeLessThan(1.9);
    run(1.6, { state: 'build', buildup: 0.95 });
    expect(u.held).toBe(0);
    expect(height()).toBeLessThan(0.4);
    run(1 / 30, { state: 'drop', dropHit: true });
    run(1.2, { state: 'drop' });
    expect(u.cam).toBe('CORNER');
    expect(height()).toBeGreaterThan(1.2);
    run(4, { state: 'breakdown' });
    expect(u.night).toBeGreaterThan(0.9);
  });
});
