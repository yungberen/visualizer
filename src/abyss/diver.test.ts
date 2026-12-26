import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DiverRig } from './diver';
import { createWaterUniforms } from './shaders';

/** left fin bone angle sampled at 60 fps */
function finAngles(effort: number, seconds: number) {
  const rig = new DiverRig(createWaterUniforms());
  const fin = rig.mesh.getObjectByName('finL')!;
  const out: number[] = [];
  for (let i = 0; i <= seconds * 60; i++) {
    rig.update(i / 60, effort, 0);
    out.push(fin.rotation.x);
  }
  return out;
}
const p2p = (a: number[]) => Math.max(...a) - Math.min(...a);
function hz(a: number[], seconds: number) {
  const mid = (Math.max(...a) + Math.min(...a)) / 2;
  let n = 0;
  for (let i = 1; i < a.length; i++) if ((a[i - 1] - mid) * (a[i] - mid) < 0) n++;
  return n / 2 / seconds;
}
const meshes = (r: DiverRig) => {
  const out: THREE.Mesh[] = [];
  r.mesh.traverse((o) => o instanceof THREE.Mesh && out.push(o));
  return out;
};

describe('DiverRig', () => {
  it('fins flutter with effort', () => {
    expect(p2p(finAngles(1, 2))).toBeGreaterThan(p2p(finAngles(0.3, 2)) * 1.2);
    for (const e of [1, 0.5]) {
      const f = hz(finAngles(e, 4), 4);
      expect(f).toBeGreaterThan(1.1 * e * 0.8);
      expect(f).toBeLessThan(1.1 * e * 1.2);
    }
  });

  it('ghost shares GPU resources', () => {
    const w = createWaterUniforms();
    const a = new DiverRig(w), b = new DiverRig(w, a);
    const ma = meshes(a), mb = meshes(b);
    expect(ma.length).toBeGreaterThan(0);
    expect(mb.length).toBe(ma.length);
    ma.forEach((m, i) => {
      expect(mb[i].geometry).toBe(m.geometry);
      expect(mb[i].material).toBe(m.material);
      // every part is lit by the shared water model
      expect((m.material as THREE.ShaderMaterial).uniforms.uLampPos).toBe(w.uLampPos);
    });
  });

  it('each rig draws ≤ 8 meshes', () => {
    const w = createWaterUniforms();
    const a = new DiverRig(w);
    expect(meshes(a).length).toBeLessThanOrEqual(8);
    // the merge kept every part
    expect(meshes(a).reduce((n, m) => n + m.geometry.attributes.position.count, 0)).toBeGreaterThan(5000);
    expect(meshes(new DiverRig(w, a)).length).toBeLessThanOrEqual(8);
  });

  it('lamp sits on the head, pointing forward', () => {
    const { lampLocal } = new DiverRig(createWaterUniforms());
    expect(lampLocal.dir.z).toBeGreaterThan(0.95);
    expect(lampLocal.pos.y).toBeGreaterThan(0.15);
  });

  it('mask ahead of POV near plane', () => {
    const { maskLocal } = new DiverRig(createWaterUniforms());
    expect(maskLocal.z + 0.05).toBeLessThan(0.35);
  });
});
