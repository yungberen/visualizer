import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { COURSES } from '../../yarn/knit';
import { Yarn } from './yarn';

describe('Yarn', () => {
  it('unravels at the drop, knits itself again, and hands gather in a build-up', () => {
    const c = new THREE.Color(1, 0.2, 0.1), y = new Yarn();
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 30; i++) y.update({ ...new AudioEngine().f, bpm: 120, level: 0.6, dropHit: false, beatHit: i % 15 === 0, kick: Math.exp(-((i / 15) % 1) * 4), ...o }, 1 / 30, 16 / 9, c, c, c, 1, true);
    };
    const hands = () => y.crowd.slice(1).filter((h) => h.push > 0.3).length;
    const before = y.knitter.n;
    run(4, { state: 'calm' });
    expect(y.knitter.n - before).toBeGreaterThan(15);
    expect(hands()).toBeLessThanOrEqual(2);
    run(2, { state: 'build', buildup: 0.9 });
    expect(hands()).toBe(4);
    run(1 / 30, { state: 'drop', dropHit: true });
    expect(y.rip).toBeGreaterThan(0);
    run(1.6, { state: 'drop' });
    expect(y.rip).toBe(0);
    expect(y.length).toBeLessThan(20);
    expect(hands()).toBe(0);
    run(16, { state: 'calm' });
    expect(y.length).toBe(COURSES);
  });
});
