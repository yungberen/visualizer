import * as THREE from 'three';
import { lerp, smoothstep } from '../util/math';

/** what a vertex belongs to */
export const PART = { body: 0, wing: 1, tail: 2, leg: 3, beak: 4, eye: 5 } as const;

// along the body: z, radius, height of the middle
const RINGS = [[-0.47, 0.012, 0.02], [-0.38, 0.075, 0.01], [-0.2, 0.158, -0.01], [0, 0.2, -0.02], [0.15, 0.19, -0.01], [0.27, 0.142, 0.015], [0.36, 0.122, 0.035], [0.45, 0.128, 0.045], [0.53, 0.108, 0.04], [0.59, 0.062, 0.028], [0.62, 0.012, 0.022]];
const curve = new THREE.CatmullRomCurve3(RINGS.map(([z, r, y]) => new THREE.Vector3(r, y, z)));
export const radius = (z: number) => {
  for (let i = 1; i < RINGS.length; i++) if (z <= RINGS[i][0]) return lerp(RINGS[i - 1][1], RINGS[i][1], Math.max(0, (z - RINGS[i - 1][0]) / (RINGS[i][0] - RINGS[i - 1][0])));
  return 0;
};

/**
 * One bird, nose along +z, wings spread. `fold` is the same vertex with the wings closed,
 * `rig` = part, weight (head for the body, span for the wings), side or half of the beak, feather row.
 */
export function buildBird() {
  const pos: number[] = [], fold: number[] = [], rig: number[] = [], index: number[] = [];
  const grid = (nu: number, nv: number, f: (u: number, v: number) => { p: number[]; q?: number[]; r: number[] }) => {
    const base = pos.length / 3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const { p, q, r } = f(i / nu, j / nv);
      pos.push(...p);
      fold.push(...(q ?? p));
      rig.push(...r);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = base + i * (nv + 1) + j, b = a + nv + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  };
  grid(30, 22, (u, v) => {
    const c = curve.getPoint(u), a = v * Math.PI * 2;
    return { p: [Math.cos(a) * c.x, Math.sin(a) * c.x * 0.96 + c.y, c.z], r: [PART.body, smoothstep(0.2, 0.42, c.z), 0, u] };
  });
  for (const side of [-1, 1]) {
    grid(16, 8, (s, v) => {
      // long and pointed, with the ends of the feathers showing along the back edge
      const front = 0.2 + 0.09 * Math.sin(Math.min(1, s * 1.7) * Math.PI) - 0.34 * s * s, chord = 0.42 * Math.pow(1 - s, 0.55) * (1 - 0.25 * s) + 0.015;
      const x = 0.1 + 1.02 * s, notch = v > 0.99 ? 0.03 * (Math.round(s * 16) % 2) : 0;
      const z = 0.2 - 0.86 * s, a = lerp(1.15, -0.55, v) * (1 - 0.55 * s * s) + 0.12 * s, r = Math.max(radius(z), 0.075 * (1 - s) + 0.018) + 0.016;
      return { p: [side * x, 0.06 + 0.03 * Math.sin(v * Math.PI) * (1 - s), front - chord * v + notch], q: [side * Math.cos(a) * r, Math.sin(a) * r * 0.96 + 0.01, z], r: [PART.wing, s, side, v] };
    });
    grid(6, 6, (u, v) => {
      const a = u * Math.PI, b = v * Math.PI * 2, r = 0.027;
      return { p: [side * 0.1 + r * Math.sin(a) * Math.cos(b), 0.068 + r * Math.cos(a), 0.5 + r * Math.sin(a) * Math.sin(b)], r: [PART.eye, 1, side, 0] };
    });
    grid(9, 6, (u, v) => {
      // the leg stays upright whatever the body does: y = 0 is the wire
      const a = v * Math.PI * 2, r = u < 0.23 ? 0.03 : 0.013, y = lerp(-0.035, 0.26, u);
      return { p: [side * 0.065 + Math.cos(a) * r, y, Math.sin(a) * r * (u < 0.23 ? 2 : 1)], r: [PART.leg, 0, side, u] };
    });
    // the two halves of the beak
    grid(8, 10, (u, v) => {
      const a = v * Math.PI, r = 0.05 * Math.pow(1 - u, 0.8);
      return { p: [Math.cos(a) * r, 0.026 + side * Math.sin(a) * r * 0.7 - 0.02 * u * u, 0.58 + 0.27 * u], r: [PART.beak, 1, side, u] };
    });
  }
  grid(6, 6, (u, v) => {
    const w = lerp(0.06, 0.12, u);
    return { p: [(v * 2 - 1) * w, 0.02 + 0.012 * Math.cos((v - 0.5) * 3), -0.34 - 0.44 * u + 0.04 * u * (1 - Math.abs(v * 2 - 1))], r: [PART.tail, u, 0, v] };
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFold', new THREE.Float32BufferAttribute(fold, 3));
  g.setAttribute('aRig', new THREE.Float32BufferAttribute(rig, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A treble clef as a path, one unit = the gap between two lines, y = 0 on the line of G */
const CLEF = [[0.02, -0.3], [-0.32, -0.12], [-0.22, 0.32], [0.3, 0.42], [0.68, -0.05], [0.5, -0.68], [-0.1, -0.92], [-0.8, -0.6], [-1.02, 0.15], [-0.62, 0.95], [0, 1.55], [0.46, 2.2], [0.46, 2.95], [0.16, 3.3], [-0.16, 2.8], [-0.12, 1.8], [0.1, 0.4], [0.32, -1.1], [0.36, -1.75], [0.05, -2.15], [-0.4, -2.02], [-0.42, -1.72]];

export function sampleClef(count: number) {
  const path = new THREE.CatmullRomCurve3(CLEF.map(([x, y]) => new THREE.Vector3(x, y, 0))), out = new Float32Array(count * 4), p = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count, a = i * 2.39996, r = Math.sqrt((i * 0.7548776) % 1);
    path.getPointAt(u, p);
    path.getTangentAt(u, t);
    // thick on the left belly, thin at the crossings, a dot at the end
    const fat = u > 0.965 ? 0.3 : 0.075 + 0.13 * Math.exp(-(((u - 0.4) / 0.09) ** 2)) + 0.09 * Math.exp(-(((u - 0.66) / 0.06) ** 2));
    const c = Math.cos(a) * r * fat;
    out.set([p.x - t.y * c, p.y + t.x * c, Math.sin(a) * r * 0.16, 0], i * 4);
  }
  return out;
}

/** Points spread evenly over the spread bird: x, y, z and span (0 = not a wing) */
export function sampleBird(count: number) {
  const g = buildBird(), p = g.getAttribute('position'), r = g.getAttribute('aRig'), ix = g.getIndex()!.array, out = new Float32Array(count * 4);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), sum: number[] = [];
  let total = 0;
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(p, ix[i]);
    b.fromBufferAttribute(p, ix[i + 1]).sub(a);
    c.fromBufferAttribute(p, ix[i + 2]).sub(a);
    // wings are one sheet but are seen from both sides; legs stay away
    total += r.getX(ix[i]) === PART.leg ? 0 : b.cross(c).length() * (r.getX(ix[i]) === PART.wing || r.getX(ix[i]) === PART.tail ? 2.6 : 0.8);
    sum.push(total);
  }
  let t = 0;
  for (let i = 0; i < count; i++) {
    while (sum[t] < ((i + 0.5) / count) * total) t++;
    let u = (i * 0.7548776) % 1, v = (i * 0.5698402) % 1;
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const k = [1 - u - v, u, v];
    for (let j = 0; j < 3; j++) {
      const q = ix[t * 3 + j];
      out[i * 4] += k[j] * p.getX(q);
      out[i * 4 + 1] += k[j] * p.getY(q);
      out[i * 4 + 2] += k[j] * p.getZ(q);
      if (r.getX(q) === PART.wing) out[i * 4 + 3] += k[j] * Math.max(r.getY(q), 0.001);
    }
  }
  g.dispose();
  return out;
}
