import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { clay } from './clay';
import { bird, fish, hand, horse } from './figures';
import { sculpt } from './sculpture';
import { AudioEngine, type AudioFeatures } from '../audio/audioEngine';
import { Zoetrope } from '../render/layers/zoetrope';

describe('clay', () => {
  it('skins a ball: closed, right size, facing outward', () => {
    const g = clay([[0, 0, 0, 0, 0, 0, 0.5, 0.5]], 0.01, 0.06);
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      expect(Math.abs(v.length() - 0.5)).toBeLessThan(0.03);
      expect(v.normalize().dot(w.fromBufferAttribute(n, i))).toBeGreaterThan(0.95);
    }
    // closed surface: every edge is walked once in each direction; the winding must agree with the normals
    const idx = [...g.index!.array], seen = new Set<string>();
    for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) seen.add(`${idx[i + e]}>${idx[i + ((e + 1) % 3)]}`);
    for (const s of seen) expect(seen.has(s.split('>').reverse().join('>'))).toBe(true);
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, idx[k]));
    expect(b.sub(a).cross(c.sub(a)).dot(a)).toBeGreaterThan(0);
  });

  it('keeps the horse off the floor and builds all five tiers', () => {
    for (let i = 0; i < 12; i++) for (const l of horse(i / 12)) expect(Math.min(l[1] - l[6], l[4] - l[7])).toBeGreaterThan(-0.12);
    expect(fish(0.9)).toHaveLength(0);
    expect(hand(0.5).length + bird(0.5).length).toBeGreaterThan(20);
    const work = sculpt();
    let r = work.next();
    while (!r.done) r = work.next();
    const tiers = r.value;
    expect(tiers).toHaveLength(5);
  });
});

describe('Zoetrope strobe', () => {
  const c = new THREE.Color(1, 1, 1);
  const audio = (o: Partial<AudioFeatures> = {}): AudioFeatures => ({ ...new AudioEngine().f, bpm: 120, ...o });
  const run = (z: Zoetrope, s: number, o: Partial<AudioFeatures>, t0 = 0) => {
    for (let i = 0; i < s * 60; i++) z.update(audio({ ...o, beatPhase: ((t0 + i / 60) * 2) % 1 }), 1 / 60, 16 / 9, c, c, c, 1, true);
  };

  it('loses the lock on a build-up, snaps back on the drop, and stops the motor in a breakdown', () => {
    const z = new Zoetrope();
    run(z, 2, { state: 'calm' });
    expect(z.lock).toBeGreaterThan(0.99);
    run(z, 3, { state: 'build', buildup: 1 });
    expect(z.lock).toBeLessThan(0.05);
    expect(z.motor).toBeGreaterThan(1.5);
    z.update(audio({ state: 'drop', dropHit: true }), 1 / 60, 16 / 9, c, c, c, 1, true);
    expect([z.lock, z.motor, z.cam]).toEqual([1, 1, 'TOWER']);
    run(z, 6, { state: 'breakdown' });
    expect(z.motor).toBeLessThan(0.05);
    expect(z.cam).not.toBe('TOWER');
  });
});
