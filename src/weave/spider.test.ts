import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BODY, LEG, SpiderRig } from './spider';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 0, 1);

/** walk a circle of radius 2 at ~3 m/s in the z = 0 plane, calling check every frame */
function walkCircle(frames: number, check: (rig: SpiderRig, pos: THREE.Vector3) => void, dt = 1 / 60) {
  const rig = new SpiderRig();
  const pos = V(2, 0, 0), fwd = V(0, 1, 0);
  rig.place(pos, fwd, UP);
  for (let i = 0; i < frames; i++) {
    const a = (i * dt * 3) / 2;
    pos.set(Math.cos(a) * 2, Math.sin(a) * 2, 0);
    fwd.set(-Math.sin(a), Math.cos(a), 0);
    rig.update(pos, fwd, UP, dt);
    check(rig, pos);
  }
  return rig;
}

describe('SpiderRig', () => {
  it('feet land on rest targets after place()', () => {
    const rig = new SpiderRig();
    rig.place(V(0, 0, 0), V(1, 0, 0), UP);
    for (let i = 0; i < 8; i++) {
      expect(Math.abs(rig.feet[i].z)).toBeLessThan(1e-6); // on the web plane
      const k = i % 4;
      expect(rig.feet[i].distanceTo(rig.hips[i])).toBeLessThan(LEG.femur[k] + LEG.tibia[k]);
      expect(rig.gait.feet[i].distanceTo(rig.feet[i])).toBeLessThan(1e-4);
    }
    // left legs on the left (+y when facing +x with z up)
    for (let i = 0; i < 4; i++) expect(rig.feet[i].y).toBeGreaterThan(0);
    for (let i = 4; i < 8; i++) expect(rig.feet[i].y).toBeLessThan(0);
  });

  it('preserves femur and tibia lengths while walking a circle for 300 frames', () => {
    walkCircle(300, (rig) => {
      for (let i = 0; i < 8; i++) {
        const k = i % 4;
        expect(rig.knees[i].distanceTo(rig.hips[i])).toBeCloseTo(LEG.femur[k], 4);
        expect(rig.feet[i].distanceTo(rig.knees[i])).toBeCloseTo(LEG.tibia[k], 4);
      }
    });
  });

  it('knees stay above the web plane', () => {
    walkCircle(300, (rig, pos) => {
      for (let i = 0; i < 8; i++) expect(rig.knees[i].clone().sub(pos).dot(UP)).toBeGreaterThan(0);
    });
  });

  it('spinneret is behind the thorax, head in front', () => {
    walkCircle(120, (rig, pos) => {
      const f = rig.body.fwd;
      expect(rig.body.head.clone().sub(pos).dot(f)).toBeGreaterThan(0);
      expect(rig.body.spinneret.clone().sub(pos).dot(f)).toBeLessThan(-BODY.abdL);
    });
  });

  it('abdomen lags behind a 90° turn, then catches up', () => {
    const rig = new SpiderRig();
    const pos = V(0, 0, 0);
    rig.place(pos, V(1, 0, 0), UP);
    const fwd = V(0, 1, 0);
    rig.update(pos, fwd, UP, 1 / 60);
    expect(rig.body.abdFwd.dot(fwd)).toBeLessThan(0.9);
    for (let i = 0; i < 60; i++) rig.update(pos, fwd, UP, 1 / 60);
    expect(rig.body.abdFwd.dot(fwd)).toBeGreaterThan(0.99);
  });

  it('rear lifts the thorax toward up and the front legs off the web', () => {
    const rig = new SpiderRig();
    const pos = V(0, 0, 0), fwd = V(1, 0, 0);
    rig.place(pos, fwd, UP);
    for (let i = 0; i < 60; i++) rig.update(pos, fwd, UP, 1 / 60, { rear: 1 });
    expect(rig.body.fwd.dot(UP)).toBeGreaterThan(0.5);
    expect(rig.feet[0].z).toBeGreaterThan(0.3);
    expect(rig.feet[4].z).toBeGreaterThan(0.3);
  });

  it('reach stretches the front legs forward and up', () => {
    const rig = new SpiderRig();
    const pos = V(0, 0, 0), fwd = V(1, 0, 0);
    rig.place(pos, fwd, UP);
    const before = rig.feet[0].x;
    rig.update(pos, fwd, UP, 1 / 60, { reach: 1 });
    expect(rig.feet[0].x).toBeGreaterThan(before);
    expect(rig.feet[0].z).toBeGreaterThan(0.3);
  });

  it('no NaN with dt = 0 and with dt = 0.05', () => {
    const ok = (rig: SpiderRig) => {
      for (const arr of [rig.hips, rig.knees, rig.ankles, rig.feet]) for (const p of arr) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
      for (const p of rig.palps) expect(Number.isFinite(p.tip.x + p.tip.y + p.tip.z)).toBe(true);
    };
    walkCircle(5, ok, 0);
    walkCircle(100, ok, 0.05);
  });
});
