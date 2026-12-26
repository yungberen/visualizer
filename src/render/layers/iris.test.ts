import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { Iris, irisPerScreen, lidLower, lidUpper } from './iris';

const c = new THREE.Color(1, 1, 1);
const audio = (o: Partial<AudioFeatures> = {}): AudioFeatures => ({ ...new AudioEngine().f, bpm: 120, ...o });
const run = (e: Iris, s: number, o: Partial<AudioFeatures>) => {
  for (let i = 0; i < s * 60; i++) e.update(audio({ ...o, beatPhase: (i / 30) % 1 }), 1 / 60, 16 / 9, c, c, c, 1, true);
};

describe('Iris', () => {
  it('shuts on a build-up, then falls through one eye after another on the drop', () => {
    const e = new Iris();
    run(e, 2, { state: 'calm' });
    expect(e.open).toBeGreaterThan(0.7);
    run(e, 3, { state: 'build', buildup: 1 });
    expect(e.open).toBeLessThan(0.1);
    expect(e.cam).toBe('EYE');
    e.update(audio({ state: 'drop', dropHit: true }), 1 / 60, 16 / 9, c, c, c, 1, true);
    run(e, 8, { state: 'drop', kick: 0.3 });
    expect(e.cam).toBe('DIVE');
    expect(e.open).toBeGreaterThan(0.95);
    expect(e.level).toBeGreaterThanOrEqual(3);
    run(e, 1, { state: 'breakdown' });
    expect(e.cam).toBe('EYE');
  });

  it('keeps the upper lid above the lower one at any opening', () => {
    for (let o = 0.1; o <= 1.04; o += 0.1) for (let x = -1; x <= 1; x += 0.1) expect(lidUpper(x, o)).toBeGreaterThanOrEqual(lidLower(x, o) - 1e-6);
  });

  it('knows how much the cornea magnifies: without it the dive would jump at the handover', () => {
    // straight through the air a ray would land at tan * distance
    const bare = Math.tan((26 * Math.PI) / 360) * (5.2 - 0.75);
    expect(irisPerScreen()).toBeLessThan(bare);
    expect(irisPerScreen()).toBeGreaterThan(bare * 0.75);
  });
});
