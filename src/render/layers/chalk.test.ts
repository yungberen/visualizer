import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Chalk } from './chalk';

describe('Chalk', () => {
  it('stays on the board, dives at the drop, and the sponge clears it at night', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Chalk();
    const cam = (x as unknown as { camera: THREE.PerspectiveCamera }).camera;
    let most = 0;
    const run = (s: number, o: Partial<AudioFeatures>) => {
      for (let i = 0; i < s * 60; i++) {
        x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 120 === 0, ...o }, 1 / 60, 16 / 9, c, c, c, 1, true);
        most = Math.max(most, x.strokes);
        expect(Number.isFinite(cam.matrixWorld.determinant())).toBe(true);
      }
    };
    run(9, { state: 'calm' });
    expect(cam.position.z).toBeGreaterThan(5);
    expect(x.wipe).toBe(-1);
    run(4, { state: 'build', buildup: 0.9 });
    run(1 / 60, { state: 'drop', dropHit: true });
    expect(x.cam).toBe('DIVE');
    run(18, { state: 'drop' });
    expect(cam.position.z).toBeLessThan(-100);
    run(2, { state: 'breakdown' });
    expect(x.wipe).toBeGreaterThan(0.5);
    expect(cam.position.z).toBeGreaterThan(5);
    run(8, { state: 'breakdown' });
    expect(x.wipe).toBe(1);
    // the buffer of segments never runs over
    expect(most).toBeLessThan(9000);
  });
});
