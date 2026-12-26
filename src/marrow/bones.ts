import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type BoneKind = 'long' | 'vertebra' | 'rib' | 'skull' | 'jaw' | 'pelvis' | 'plate' | 'heart' | 'flesh';

const clean = (g: THREE.BufferGeometry) => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
  return n;
};
const merge = (list: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(list.map(clean));
  list.forEach((x) => x.dispose());
  return g;
};
const ball = (x: number, y: number, z: number, rx: number, ry = rx, rz = rx, seg = 16) => new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)).scale(rx, ry, rz).translate(x, y, z);
const ring = (x: number, y: number, z: number, r: number, tube: number, sy = 1, ry = 0) => new THREE.TorusGeometry(r, tube, 8, 24).scale(1, sy, 1).rotateY(ry).translate(x, y, z);
const tube = (pts: number[][], r: number, seg = 20) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 7);

/** unit-length bone along -y, knuckles at both ends */
function long() {
  const p: [number, number][] = [[0, 0.03], [0.09, 0.02], [0.125, -0.03], [0.1, -0.09], [0.055, -0.18], [0.045, -0.5], [0.055, -0.82], [0.095, -0.91], [0.12, -0.97], [0.08, -1.02], [0, -1.03]];
  return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 12);
}

function vertebra() {
  return merge([
    new THREE.CylinderGeometry(0.5, 0.5, 0.62, 14, 1).scale(1, 1, 0.8),
    ring(0, 0, -0.55, 0.26, 0.09, 1).rotateX(0),
    new THREE.ConeGeometry(0.14, 0.75, 6).rotateX(-2.0).translate(0, -0.12, -1.05),
    new THREE.ConeGeometry(0.12, 0.6, 6).rotateZ(-Math.PI / 2).translate(0.72, 0, -0.4),
    new THREE.ConeGeometry(0.12, 0.6, 6).rotateZ(Math.PI / 2).translate(-0.72, 0, -0.4),
  ]);
}

/** right rib of a unit cage: leaves the spine, sweeps round the side, dips to the sternum */
function rib() {
  const pts: number[][] = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 0.93;
    pts.push([Math.sin(a) * 1, -0.62 * Math.pow(i / 10, 1.2), -Math.cos(a) * 0.72 - 0.05]);
  }
  return tube(pts, 0.055, 28);
}

function skull() {
  const teeth = Array.from({ length: 8 }, (_, i) => {
    const a = (i - 3.5) * 0.2;
    return ball(Math.sin(a) * 0.3, -0.47, 0.32 + Math.cos(a) * 0.3, 0.035, 0.06, 0.03, 6);
  });
  return merge([
    ball(0, 0.2, -0.05, 0.62, 0.6, 0.74, 28),
    ball(0, -0.08, 0.32, 0.4, 0.34, 0.32, 16),
    ring(0.22, 0.02, 0.56, 0.165, 0.045, 0.95, 0.25),
    ring(-0.22, 0.02, 0.56, 0.165, 0.045, 0.95, -0.25),
    ring(0, -0.2, 0.62, 0.075, 0.025, 1.35),
    tube([[0.4, -0.08, 0.5], [0.56, -0.12, 0.25], [0.55, -0.08, -0.05]], 0.045),
    tube([[-0.4, -0.08, 0.5], [-0.56, -0.12, 0.25], [-0.55, -0.08, -0.05]], 0.045),
    tube([[-0.38, 0.2, 0.5], [0, 0.17, 0.66], [0.38, 0.2, 0.5]], 0.05),
    tube([[-0.28, -0.4, 0.4], [0, -0.38, 0.62], [0.28, -0.4, 0.4]], 0.06),
    ...teeth,
  ]);
}

/** hinge at the origin, chin forward */
function jaw() {
  const teeth = Array.from({ length: 8 }, (_, i) => {
    const a = (i - 3.5) * 0.2;
    return ball(Math.sin(a) * 0.28, -0.3, 0.36 + Math.cos(a) * 0.28, 0.033, 0.055, 0.03, 6);
  });
  return merge([
    tube([[0.48, 0, 0], [0.45, -0.32, 0.06], [0.3, -0.42, 0.46], [0, -0.45, 0.66], [-0.3, -0.42, 0.46], [-0.45, -0.32, 0.06], [-0.48, 0, 0]], 0.062, 40),
    ball(0, -0.47, 0.64, 0.12, 0.08, 0.06, 10),
    ...teeth,
  ]);
}

function pelvis() {
  const half = (s: number) => [
    tube([[0.12 * s, 0.1, -0.35], [0.55 * s, 0.42, -0.3], [0.85 * s, 0.35, 0.02], [0.72 * s, -0.02, 0.22], [0.5 * s, -0.25, 0.05]], 0.085, 26),
    ball(0.5 * s, 0.14, -0.14, 0.34, 0.3, 0.05, 14),
    ring(0.52 * s, -0.27, 0.05, 0.15, 0.05),
    tube([[0.5 * s, -0.2, 0.12], [0.25 * s, -0.32, 0.3], [0, -0.34, 0.33]], 0.065),
    tube([[0.5 * s, -0.32, 0.0], [0.38 * s, -0.6, 0.04], [0.16 * s, -0.55, 0.2], [0, -0.38, 0.33]], 0.06),
  ];
  return merge([...half(1), ...half(-1), new THREE.ConeGeometry(0.24, 0.62, 10).rotateX(Math.PI).scale(1, 1, 0.5).translate(0, -0.02, -0.4)]);
}

export const buildBone: Record<BoneKind, () => THREE.BufferGeometry> = {
  long: () => clean(long()),
  vertebra,
  rib: () => clean(rib()),
  skull,
  jaw,
  pelvis,
  plate: () => clean(new THREE.SphereGeometry(1, 14, 10)),
  heart: () => clean(new THREE.SphereGeometry(1, 32, 22)),
  flesh: () => clean(new THREE.CapsuleGeometry(1, 1, 6, 14)),
};
