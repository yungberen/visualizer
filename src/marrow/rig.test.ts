import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FOLD, MOVES, OPEN, Rig, mirror } from './rig';
import { buildBone } from './bones';

const lowest = (r: Rig) => Math.min(...r.bones.map((b) => new THREE.Vector3().setFromMatrixPosition(b.node.matrixWorld).y));

describe('Rig', () => {
  it('keeps a foot on the floor and stays finite through every move', () => {
    const r = new Rig();
    for (const m of [...MOVES, ...MOVES.map(mirror), FOLD, OPEN])
      for (let i = 0; i < 30; i++) {
        r.update(m, 1 / 60);
        const y = lowest(r);
        expect(y).toBeGreaterThan(-0.12);
        expect(y).toBeLessThan(0.25);
      }
  });

  it('settles on a pose at any frame rate', () => {
    const a = new Rig(), b = new Rig();
    for (let i = 0; i < 240; i++) a.update(MOVES[0], 1 / 120);
    for (let i = 0; i < 40; i++) b.update(MOVES[0], 1 / 20);
    const at = (r: Rig) => new THREE.Vector3().setFromMatrixPosition(r.head.matrixWorld);
    expect(at(a).distanceTo(at(b))).toBeLessThan(0.02);
  });

  it('mirroring twice gives the same pose', () => {
    for (const m of MOVES) expect(mirror(mirror(m))).toEqual(m);
  });

  it('builds a geometry for every kind of bone in the body', () => {
    for (const k of new Set(new Rig().bones.map((b) => b.kind))) expect(buildBone[k]().getAttribute('normal').count).toBeGreaterThan(0);
  });
});
