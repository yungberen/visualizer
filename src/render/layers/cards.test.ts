import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AudioEngine, type AudioFeatures } from '../../audio/audioEngine';
import { HIGH, HOUSE } from '../../cards/house';
import { Cards } from './cards';

describe('Cards', () => {
  it('builds the house until the drop, bursts it, changes formation every 8 beats and rests on the table', () => {
    const c = new THREE.Color(1, 0.2, 0.1), x = new Cards();
    const run = (s: number, o: (t: number) => Partial<AudioFeatures>) => {
      for (let i = 0; i < Math.round(s * 60); i++) x.update({ ...new AudioEngine().f, bpm: 120, dropHit: false, barHit: i % 120 === 0, ...o(i / 60 / s) }, 1 / 60, 16 / 9, c, c, c, 1, true);
      for (const p of x.pos) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
    };
    const top = () => Math.max(...x.pos.slice(0, HOUSE.length).map((p) => p.y));
    run(3, () => ({ state: 'calm' }));
    expect(x.standing).toBe(0);
    run(6, (t) => ({ state: 'build', buildup: t }));
    expect(x.standing).toBeGreaterThan(HOUSE.length - 1);
    expect(top()).toBeGreaterThan(HIGH - 1.6);
    run(1 / 60, () => ({ state: 'drop', dropHit: true }));
    const seen = new Set<string>();
    for (let k = 0; k < 16; k++) {
      run(1, () => ({ state: 'drop' }));
      seen.add(x.cam);
    }
    expect([...seen]).toEqual(['STORM', 'CASCADE', 'WALL', 'TUNNEL']);
    run(4, () => ({ state: 'breakdown' }));
    expect(x.pos.filter((p) => p.y < 0.1).length).toBeGreaterThan(400);
  });
});
