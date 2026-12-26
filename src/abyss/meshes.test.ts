import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildReef } from './reef';
import { buildBubbles, buildFishMesh, buildReefMeshes, buildSnow } from './meshes';
import { Schools } from './school';
import { createWaterUniforms } from './shaders';
import { ABYSS } from './swim';

const reef = buildReef(7);
const built = buildReefMeshes(reef, createWaterUniforms());
// first item of each mesh: [x, y, z, expected aInst[0..1]]
const firsts = [0, 1, 2, 3].map((kind) => {
  const c = reef.corals.find((k) => k.kind === kind)!;
  return { x: c.x, y: c.y, z: c.z, a: [c.hue, c.seed] };
});
const r = reef.rocks[0], k = reef.kelp[0];
firsts.push({ x: r.x, y: r.y - r.r * 0.3, z: r.z, a: [0, r.seed] }, { x: k.x, y: k.y, z: k.z, a: [0, 0] });

describe('reef meshes', () => {
  it('one instanced mesh per kind', () => {
    expect(built.meshes.length).toBeLessThanOrEqual(6);
    expect(built.meshes.reduce((n, m) => n + m.count, 0)).toBe((90 + 40 + 24) * 4);
  });
  it('instances match the layout, with 4 period copies and attributes', () => {
    built.meshes.forEach((m, i) => {
      const f = firsts[i];
      [0, -1, 1, 2].forEach((kk, ki) => {
        const p = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(m.instanceMatrix.array, ki * 16));
        expect(p.x).toBeCloseTo(f.x, 4);
        expect(p.y).toBeCloseTo(f.y, 4);
        expect(p.z).toBeCloseTo(f.z + kk * ABYSS.period, 4);
      });
      const a = m.geometry.getAttribute('aInst').array;
      expect(a[0]).toBeCloseTo(f.a[0], 4);
      expect(a[1]).toBeCloseTo(f.a[1], 4);
    });
  });
});

describe('life meshes', () => {
  const w = createWaterUniforms();
  it('fish instances follow the school', () => {
    const s = new Schools(3);
    s.update(1, 1 / 60, { x: 0, y: 1, z: 0 }, 0.5);
    const f = buildFishMesh(w);
    f.sync(s, 1);
    expect(f.mesh.count).toBe(s.active);
    const m = new THREE.Matrix4().fromArray(f.mesh.instanceMatrix.array, 0);
    const p = new THREE.Vector3().setFromMatrixPosition(m);
    const fi = s.fish[0];
    expect(p.distanceTo(new THREE.Vector3(fi.x, fi.y, fi.z))).toBeLessThan(1e-4);
    const z = new THREE.Vector3(0, 0, 1).transformDirection(m);
    expect(z.dot(new THREE.Vector3(fi.dx, fi.dy, fi.dz))).toBeGreaterThan(0.99);
    f.dispose();
  });
  it('fish keep the belly down for any heading', () => {
    const s = new Schools(3);
    s.update(1, 1 / 60, { x: 0, y: 1, z: 0 }, 0);
    const f = buildFishMesh(w);
    for (const d of [[0, 0.05, -1], [0.05, 0, -1], [0, 0, 1], [1, 0.1, 0]]) {
      const n = Math.hypot(...d);
      Object.assign(s.fish[0], { dx: d[0] / n, dy: d[1] / n, dz: d[2] / n });
      f.sync(s, 1);
      const m = new THREE.Matrix4().fromArray(f.mesh.instanceMatrix.array, 0);
      expect(new THREE.Vector3(0, 1, 0).transformDirection(m).y).toBeGreaterThan(0);
    }
    f.dispose();
  });
  it('snow wraps around the camera', () => {
    const sn = buildSnow(w, 500);
    const c = new THREE.Vector3(3, 2, 0);
    sn.update(1, c, 0.2);
    c.z = 100;
    sn.update(2, c, 0.2);
    const a = sn.points.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) {
      expect(Math.abs(a[i] - c.x)).toBeLessThanOrEqual(6.001);
      expect(Math.abs(a[i + 1] - c.y)).toBeLessThanOrEqual(6.001);
      expect(Math.abs(a[i + 2] - c.z)).toBeLessThanOrEqual(6.001);
    }
    sn.dispose();
  });
  it('bubbles rise and recycle', () => {
    const b = buildBubbles(w);
    const at = new THREE.Vector3(0, 5, 0);
    b.emit(at, 10);
    const age = b.points.geometry.getAttribute('aAge').array as Float32Array;
    const pos = b.points.geometry.getAttribute('position').array as Float32Array;
    const live = () => [...age.keys()].filter((i) => age[i] < 1);
    expect(live().length).toBe(10);
    for (let i = 0; i < 300; i++) b.update(1 / 60);
    expect(live().length).toBe(10);
    for (const i of live()) expect(pos[i * 3 + 1]).toBeGreaterThan(5.5);
    for (let i = 0; i < 1800; i++) b.update(1 / 60);
    expect(live().length).toBe(0);
    b.dispose();
  });
});
