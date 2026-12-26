import * as THREE from 'three';
import { lerp } from '../util/math';

/** what a part is made of; the scanner paints these orange, green and blue */
export const MAT = { soft: 0, hard: 1, metal: 2 } as const;
/** how a part moves: not at all, turns, swells with its band, jumps with its band, gets denser with its band */
export const MOVE = { none: 0, turn: 1, swell: 2, jump: 3, ring: 4 } as const;
interface Opt { den?: number; move?: number; band?: number; amp?: number; pivot?: THREE.Vector3 }
type Ring = { c: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3 };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** a closed skin over rings; both ends are pulled together to a point */
export function loft(rings: Ring[], n = 12) {
  const pos: number[] = [], index: number[] = [], p = V(), all = [{ ...rings[0], u: V(), v: V() }, ...rings, { ...rings[rings.length - 1], u: V(), v: V() }];
  for (const { c, u, v } of all) for (let j = 0; j < n; j++) {
    const a = (j / n) * Math.PI * 2;
    p.copy(c).addScaledVector(u, Math.cos(a)).addScaledVector(v, Math.sin(a));
    pos.push(p.x, p.y, p.z);
  }
  for (let i = 0; i < all.length - 1; i++) for (let j = 0; j < n; j++) {
    const a = i * n + j, b = i * n + ((j + 1) % n);
    index.push(a, b, a + n, b, b + n, a + n);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}
/** a pipe through some points, r(t) thick */
export function pipe(points: number[][], r: number | ((t: number) => number), segs = 24, n = 8, closed = false) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => V(p[0], p[1], p[2] ?? 0)), closed), f = c.computeFrenetFrames(segs, closed);
  return loft(Array.from({ length: segs + 1 }, (_, i) => {
    const k = typeof r === 'number' ? r : r(i / segs);
    return { c: c.getPointAt(i / segs), u: f.normals[i].clone().multiplyScalar(k), v: f.binormals[i].clone().multiplyScalar(k) };
  }), n);
}
const turned = (p: number[][], n = 18) => new THREE.LatheGeometry([[0, p[0][1]], ...p, [0, p[p.length - 1][1]]].map(([x, y]) => new THREE.Vector2(x, y)), n);
const rod = (r: number, h: number, n = 12) => turned([[r, -h / 2], [r, h / 2]], n);
const ball = (r: number, sx = 1, sy = 1, sz = 1) => turned(Array.from({ length: 9 }, (_, i) => [Math.sin(((i + 1) / 10) * Math.PI) * r, -Math.cos(((i + 1) / 10) * Math.PI) * r])).scale(sx, sy, sz);
export function slab(w: number, h: number, d: number, r = 0.08, bevel = 0) {
  const s = new THREE.Shape(), x = w / 2 - bevel, y = h / 2 - bevel;
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y).lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return new THREE.ExtrudeGeometry(s, { depth: d - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 4 }).translate(0, 0, -d / 2 + bevel);
}
function cog(r: number, teeth: number, d: number) {
  const s = new THREE.Shape(Array.from({ length: teeth * 4 }, (_, i) => new THREE.Vector2(Math.cos((i / teeth / 4) * Math.PI * 2), Math.sin((i / teeth / 4) * Math.PI * 2)).multiplyScalar(i % 4 < 2 ? r : r * 0.8)));
  for (let i = 0; i < 5; i++) s.holes.push(new THREE.Path().absarc(Math.cos(i * 1.2566) * r * 0.48, Math.sin(i * 1.2566) * r * 0.48, r * 0.16, 0, Math.PI * 2, true));
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -d / 2);
}

/** Collects closed parts into one mesh. aMat: r, g, b density of the three materials. aMove: kind, band, amount. */
export class Kit {
  private pos: number[] = [];
  private mat: number[] = [];
  private move: number[] = [];
  private pivot: number[] = [];
  private index: number[] = [];
  private m = new THREE.Matrix4();

  /** the parts that follow stand here */
  at(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    this.m.compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(s, s, s));
    return this;
  }
  add(g: THREE.BufferGeometry, mat: number, o: Opt = {}) {
    const base = this.pos.length / 3, p = g.getAttribute('position'), v = V(), d = [0, 0, 0], piv = (o.pivot ?? V()).clone().applyMatrix4(this.m);
    d[mat] = o.den ?? 1;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(this.m);
      this.pos.push(v.x, v.y, v.z);
      this.mat.push(...d);
      this.move.push(o.move ?? 0, o.band ?? 0, o.amp ?? 1);
      this.pivot.push(piv.x, piv.y, piv.z);
    }
    // every part has to face outwards, whichever way its rings ran
    const ix = g.index?.array ?? Array.from({ length: p.count }, (_, k) => k), q = [V(), V(), V()];
    let volume = 0;
    for (let i = 0; i < ix.length; i += 3) {
      q.forEach((c, j) => c.fromBufferAttribute(p, ix[i + j]));
      volume += q[0].dot(q[1].cross(q[2]));
    }
    for (let i = 0; i < ix.length; i += 3) this.index.push(base + ix[i], base + ix[i + (volume < 0 ? 2 : 1)], base + ix[i + (volume < 0 ? 1 : 2)]);
    g.dispose();
    return this;
  }
  /** a hollow case: the inside is taken away again */
  shell(w: number, h: number, d: number, wall: number, mat: number, den = 1) {
    return this.add(slab(w, h, d, 0.16, 0.1), mat, { den }).add(slab(w - 2 * wall, h - 2 * wall, d - 2 * wall, 0.14, 0.08), mat, { den: -den });
  }
  build() {
    const g = new THREE.BufferGeometry(), put = (n: string, a: number[]) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
    put('position', this.pos);
    put('aMat', this.mat);
    put('aMove', this.move);
    put('aPivot', this.pivot);
    g.setIndex(this.index);
    return g;
  }
}

// ---------- things people pack (each about one unit) ----------
type Place = [number, number, number, number?, number?, number?, number?];
function duck(k: Kit, band: number, ...p: Place) {
  const o = { move: MOVE.jump, band, amp: 0.3 };
  k.at(...p).add(ball(0.4, 1.25, 0.8, 0.95), MAT.hard, { ...o, den: 1.3 }).add(ball(0.33, 1.2, 0.72, 0.9), MAT.hard, { ...o, den: -1.1 });
  k.add(ball(0.26).translate(0.3, 0.42, 0), MAT.hard, { ...o, den: 1.3 }).add(ball(0.2).translate(0.3, 0.42, 0), MAT.hard, { ...o, den: -1.1 });
  k.add(pipe([[0.5, 0.4], [0.62, 0.38], [0.74, 0.39]], (t) => 0.1 * (1 - t) + 0.02, 6), MAT.soft, { ...o, den: 3 }).add(rod(0.07, 0.05).translate(0, -0.3, 0), MAT.metal, { ...o, den: 3 });
}
function speaker(k: Kit, r: number, band: number, ...p: Place) {
  k.at(...p).add(turned([[r * 0.3, -0.34], [r * 0.52, -0.34], [r * 0.52, -0.16], [r * 0.3, -0.16]]).rotateX(Math.PI / 2), MAT.metal, { den: 2.4 });
  // the cone goes in and out with its part of the music
  const o = { move: MOVE.swell, band, amp: 0.34 };
  k.add(turned([[r * 0.22, -0.14], [r * 0.9, 0.1], [r, 0.1], [r * 0.3, -0.19]]).rotateX(Math.PI / 2), MAT.soft, { ...o, den: 5 }).add(ball(r * 0.27, 1, 1, 0.6), MAT.metal, { ...o, den: 1.1 });
  k.add(pipe(ringOf(r * 1.02), 0.035, 40, 6, true), MAT.metal, { den: 2 });
}
const ringOf = (r: number, n = 10) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r, 0]);
function tape(k: Kit, ...p: Place) {
  k.at(...p).add(slab(1, 0.62, 0.1, 0.05), MAT.hard, { den: 2.2 });
  for (const s of [-1, 1]) k.add(cog(0.17, 6, 0.14).translate(s * 0.24, 0.03, 0), MAT.metal, { den: 2.4, move: MOVE.turn, amp: 1.5, pivot: V(s * 0.24, 0.03, 0) }).add(rod(s < 0 ? 0.24 : 0.19, 0.05).rotateX(Math.PI / 2).translate(s * 0.24, 0.03, 0), MAT.soft, { den: 6 });
}
function trumpet(k: Kit, band: number, ...p: Place) {
  const o = { move: MOVE.ring, band, amp: 1.6, den: 1.5 };
  k.at(...p).add(pipe([[-1.1, 0.16], [-0.5, 0.16], [0.35, 0.16], [0.62, 0], [0.35, -0.16], [-0.35, -0.16], [-0.6, 0], [-0.35, 0.12, 0.05], [0.2, 0.0, 0.05], [0.8, 0, 0], [1.0, 0], [1.2, 0]], (t) => 0.036 + 0.34 * Math.max(0, (t - 0.86) / 0.14) ** 2.4, 90, 10), MAT.metal, o);
  for (let i = 0; i < 3; i++) k.add(rod(0.055, 0.42, 10).translate(-0.12 + i * 0.15, 0.02, 0), MAT.metal, { den: 3 }).add(rod(0.05, 0.05, 10).translate(-0.12 + i * 0.15, 0.32, 0), MAT.hard, { den: 5, move: MOVE.jump, band: 3 + i * 2, amp: -0.14 });
}
function fishBones(k: Kit, band: number, ...p: Place) {
  k.at(...p).add(loft(Array.from({ length: 12 }, (_, i) => ({ c: V(-0.95 + i * 0.16, 0, 0), u: V(0, 0.34 * Math.sin(((i + 0.7) / 12.4) * Math.PI) ** 0.8, 0), v: V(0, 0, 0.12 * Math.sin(((i + 0.7) / 12.4) * Math.PI)) })), 14), MAT.soft, { den: 2 });
  k.add(pipe([[-0.9, 0], [0, 0.03], [0.7, 0]], 0.022), MAT.hard, { den: 7 }).add(slab(0.3, 0.55, 0.03, 0.1).rotateZ(0.0).translate(0.98, 0, 0), MAT.soft, { den: 6 }).add(ball(0.05).translate(-0.72, 0.08, 0), MAT.metal, { den: 4 });
  for (let i = 0; i < 11; i++) for (const s of [-1, 1]) k.add(pipe([[-0.55 + i * 0.11, 0, 0], [-0.5 + i * 0.11, s * 0.13 * Math.sin((i + 3) / 4.4), 0.03], [-0.43 + i * 0.11, s * 0.25 * Math.sin((i + 3) / 4.4), 0]], 0.012, 5, 5), MAT.hard, { den: 9, move: MOVE.ring, band: band + (i >> 1), amp: 2 });
}
function bars(k: Kit, ...p: Place) {
  // a glockenspiel: one bar for every part of the spectrum
  k.at(...p).add(slab(2.5, 0.07, 0.2, 0.03).translate(0, -0.28, 0), MAT.soft, { den: 3 });
  for (let i = 0; i < 14; i++) k.add(slab(0.125, 0.78 - i * 0.03, 0.05, 0.03).translate(-1.14 + i * 0.175, 0, 0.05), MAT.metal, { den: 2.4, move: MOVE.ring, band: i * 2, amp: 2.6 }).add(ball(0.035).translate(-1.14 + i * 0.175, 0.28 - i * 0.015, 0.1), MAT.hard, { den: 6 });
}
const spring = (turns: number, r: number, h: number) => pipe(Array.from({ length: turns * 8 }, (_, i) => [Math.cos(i * 0.7854) * r, (i / turns / 8 - 0.5) * h, Math.sin(i * 0.7854) * r]), 0.022, turns * 14, 6);

const HALF = { w: 3.3, h: 2.2, d: 0.95 };
function luggage(k: Kit, wheels: boolean) {
  const { w, h, d } = HALF;
  k.at().shell(w, h, d, 0.045, MAT.soft, 0.8);
  // a zip all the way round
  const n = 96, pt = (t: number) => {
    const a = t * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = Math.pow(Math.abs(c) ** 8 + Math.abs(s) ** 8, -1 / 8);
    return V(c * q * w * 0.497, s * q * h * 0.497, 0.1);
  };
  for (let i = 0; i < n; i++) k.at(...(pt(i / n).toArray() as [number, number, number])).add(slab(0.032, 0.032, 0.05, 0.005), MAT.metal, { den: 5 });
  k.at(0, h / 2).add(pipe([[-0.45, 0], [-0.42, 0.2], [0, 0.26], [0.42, 0.2], [0.45, 0]], 0.045), MAT.hard, { den: 4 });
  if (wheels) for (const s of [-1, 1]) k.at(s * 1.3, -h / 2 - 0.1).add(rod(0.13, 0.12).rotateX(Math.PI / 2), MAT.hard, { den: 3, move: MOVE.turn, amp: 3 }).add(rod(0.035, 0.24).rotateX(Math.PI / 2), MAT.metal, { den: 4 });
}

export function buildBags() {
  const out: THREE.BufferGeometry[] = [];
  const bag = (wheels: boolean, f: (k: Kit) => void) => {
    const k = new Kit();
    luggage(k, wheels);
    f(k);
    out.push(k.build());
  };
  bag(false, (k) => {
    // a boom box
    k.at(0, -0.1).shell(2.9, 1.5, 0.6, 0.05, MAT.hard, 1.1);
    speaker(k, 0.5, 1, -0.92, -0.22, 0.05);
    speaker(k, 0.5, 2, 0.92, -0.22, 0.05);
    tape(k, 0, -0.3, 0.1, 0, 0, 0, 0.72);
    for (let i = 0; i < 6; i++) k.at(-0.6 + i * 0.24, 0.42, 0.1).add(rod(0.075, 0.16).rotateX(Math.PI / 2), MAT.metal, { den: 2.2, move: MOVE.swell, band: 4 + i * 3, amp: 0.8 });
    for (let i = 0; i < 4; i++) k.at(-0.42 + i * 0.28, 0.12, -0.12, 0, 0, Math.PI / 2).add(rod(0.09, 0.25), MAT.metal, { den: 2.6 });
    k.at(0, 0.65).add(pipe([[-1.2, 0], [-1.15, 0.22], [0, 0.26], [1.15, 0.22], [1.2, 0]], 0.04), MAT.metal, { den: 2 });
  });
  bag(true, (k) => {
    const spots: [number, number, number, number, number, number][] = [[-1.1, -0.55, 0, 0, 0, 0], [-0.25, -0.6, 0.1, 0, 0.6, 0], [0.75, -0.55, 0, 0, Math.PI, 0], [-0.75, 0.25, 0, 0, 2.6, 0.2], [0.3, 0.3, -0.1, 0, 0.3, -0.15], [1.1, 0.3, 0.05, 0, 2.9, 0.1]];
    spots.forEach((p, i) => duck(k, 1 + i * 3, ...p, 0.95));
  });
  bag(false, (k) => {
    trumpet(k, 9, -0.25, 0.55, 0, 0, 0, 0.06);
    bars(k, 0, -0.45, 0);
    k.at(1.15, 0.45, 0, 0, 0, 0.5).add(ball(0.24), MAT.soft, { den: 1.6 }).add(rod(0.05, 0.7).translate(0, -0.5, 0), MAT.soft, { den: 4 });
    for (let i = 0; i < 9; i++) k.add(ball(0.035).translate(Math.sin(i * 2.4) * 0.13, Math.cos(i * 2.4) * 0.12 - 0.02, Math.sin(i * 1.3) * 0.1), MAT.hard, { den: 9, move: MOVE.jump, band: 20, amp: 0.2 });
  });
  bag(true, (k) => {
    // somebody's clockwork
    const gears: number[][] = [[-0.95, 0.1, 0.62, 18], [0.02, 0.38, 0.46, 13], [0.72, -0.16, 0.5, 14], [-0.18, -0.55, 0.4, 11], [1.25, 0.5, 0.28, 8], [-1.32, -0.72, 0.24, 7]];
    gears.forEach(([x, y, r, n], i) => k.at(x, y, (i % 3) * 0.16 - 0.16).add(cog(r, n, 0.1), MAT.metal, { den: 2.2, move: MOVE.turn, amp: ((i % 2 ? -1 : 1) * 9) / n }).add(rod(0.05, 0.7).rotateX(Math.PI / 2), MAT.metal, { den: 1.3 }));
    k.at(1.15, -0.62, 0.1, 0, 0, Math.PI / 2).add(spring(6, 0.17, 0.8), MAT.metal, { den: 5, move: MOVE.swell, band: 1, amp: 0.4 });
    k.at(-0.4, 0.75, 0.2, 0, 0, 0.25).add(pipe([[-0.35, 0], [0.35, 0]], 0.05), MAT.soft, { den: 4 }).add(ball(0.12).translate(0.4, 0, 0), MAT.hard, { den: 3 });
  });
  bag(false, (k) => {
    fishBones(k, 6, -0.35, 0.45, 0, 0, 0, 0.08, 1.05);
    fishBones(k, 14, 0.3, -0.42, 0.1, 0, Math.PI, 0.05, 1.05);
    k.at(1.2, 0.5, 0, 0, 0, 0.7).add(pipe([[-0.35, 0.16], [-0.1, -0.05], [0.18, -0.03], [0.4, 0.2]], (t) => 0.11 * Math.sin(Math.PI * Math.min(0.94, Math.max(0.06, t))) ** 0.5), MAT.soft, { den: 2.6 });
  });
  return out;
}

export const RIBS = 15;
/** Fourteen units of whale, nose at -x, with everything it has ever swallowed */
export function buildWhale() {
  const k = new Kit(), S = [[-7, 0.1, 0.12, 0.1], [-6.7, 0.55, 0.5, 0.05], [-5.8, 1.15, 1.0, -0.05], [-4.4, 1.62, 1.35, -0.1], [-2.8, 1.82, 1.5, -0.1], [-1, 1.72, 1.42, -0.05], [0.8, 1.38, 1.15, 0.05], [2.6, 0.92, 0.78, 0.16], [4.2, 0.5, 0.42, 0.24], [5.4, 0.26, 0.2, 0.28], [6.1, 0.16, 0.12, 0.3]];
  const size = (x: number) => {
    let i = 1;
    while (i < S.length - 1 && S[i][0] < x) i++;
    const t = Math.min(1, Math.max(0, (x - S[i - 1][0]) / (S[i][0] - S[i - 1][0])));
    return [1, 2, 3].map((c) => lerp(S[i - 1][c], S[i][c], t));
  };
  const skin = (f: number) => loft(Array.from({ length: 60 }, (_, i) => {
    const x = -6.98 + (i / 59) * 13.05, [h, w, y] = size(x);
    return { c: V(x, y, 0), u: V(0, h * f, 0), v: V(0, 0, w * f) };
  }), 26);
  k.at().add(skin(1), MAT.soft, { den: 0.34 }).add(skin(0.93), MAT.soft, { den: -0.12 });
  // pleats of the throat
  for (let i = 0; i < 9; i++) k.add(pipe(Array.from({ length: 9 }, (_, j) => {
    const x = -6.2 + j * 0.52, [h, w, y] = size(x), a = -Math.PI / 2 + (i - 4) * 0.2;
    return [x, y + Math.sin(a) * h, Math.cos(a) * w];
  }), 0.022, 24, 5), MAT.soft, { den: 5 });
  // skull and jaws
  k.add(pipe([[-6.7, 0.32], [-5.6, 0.72], [-4.5, 0.82], [-3.8, 0.72]], (t) => 0.1 + 0.36 * t * t, 24, 12), MAT.hard, { den: 1.3 });
  for (const s of [-1, 1]) {
    k.add(pipe([[-6.75, 0.0, 0.05 * s], [-6.0, -0.55, 0.72 * s], [-5.0, -0.62, 1.05 * s], [-4.0, 0.1, 0.8 * s], [-3.75, 0.55, 0.45 * s]], (t) => 0.07 + 0.08 * Math.sin(t * Math.PI), 30), MAT.hard, { den: 2.6, move: MOVE.jump, band: 3, amp: -0.18 });
    // a hand in the flipper, as in every whale
    const f = (g: THREE.BufferGeometry, den: number, mat: number = MAT.hard) => k.add(g, mat, { den, move: MOVE.jump, band: 0, amp: 0.25 });
    f(loft(Array.from({ length: 12 }, (_, i) => ({ c: V(-3.2 + i * 0.17, -1.15 - i * 0.13, s * (1.15 + i * 0.13)), u: V(0.42 * Math.sin(((i + 1.6) / 14) * Math.PI), 0, 0), v: V(0, 0.09, 0) })), 12), 1.6, MAT.soft);
    f(pipe([[-3.25, -0.95, s * 1.0], [-2.9, -1.3, s * 1.32]], 0.13, 6), 2.4);
    for (let i = 0; i < 4; i++) f(pipe([[-2.95 + i * 0.09, -1.35, s * 1.36], [-2.35 + i * 0.12, -1.85 + i * 0.05, s * 1.8], [-1.6 + i * 0.05, -2.35 + i * 0.12, s * 2.25]], (t) => 0.05 - 0.02 * t, 10, 6), 4);
  }
  // spine
  for (let i = 0; i < 46; i++) {
    const t = i / 45, x = -3.6 + 9.5 * t, [h, , y] = size(x), r = 0.2 * (1 - t) ** 0.7 + 0.045, py = y + h * 0.42 * (1 - t * 0.9);
    k.add(rod(r, 0.15, 12).rotateZ(Math.PI / 2).translate(x, py, 0), MAT.hard, { den: 1.7, move: MOVE.ring, band: i % 24, amp: 0.8 }).add(slab(0.09, r * 2.6, 0.06, 0.02).translate(x + 0.04, py + r * 1.7, 0), MAT.hard, { den: 4 });
  }
  // the ribs are the equaliser: low notes at the head
  for (let i = 0; i < RIBS; i++) for (const s of [-1, 1]) {
    const x = -3.4 + i * 0.36, [h, w, y] = size(x), reach = 0.35 + 0.65 * Math.sin(((i + 3) / (RIBS + 3)) * Math.PI);
    k.add(pipe(Array.from({ length: 7 }, (_, j) => {
      const a = 1.05 - (j / 6) * (0.9 + 1.35 * reach);
      return [x + 0.055 * j, y + Math.sin(a) * h * 0.82 - 0.06, s * Math.cos(a) * w * 0.84];
    }), (t) => 0.075 - 0.035 * t, 18, 8), MAT.hard, { den: 1.6, move: MOVE.ring, band: i * 2, amp: 4.5 });
  }
  // the biggest heart there is
  const beat = { move: MOVE.swell, band: 0, amp: 0.42, pivot: V(-2.75, -0.62, 0) };
  k.add(ball(0.42, 1.1, 1.15, 0.9).translate(-2.62, -0.7, 0.06), MAT.soft, { ...beat, den: 1.7 }).add(ball(0.32).translate(-3.0, -0.48, -0.05), MAT.soft, { ...beat, den: 1.7 }).add(pipe([[-2.7, -0.4, 0], [-2.6, 0.05, 0], [-2.2, 0.15, 0], [-1.2, 0.2, 0], [1.6, 0.35, 0]], (t) => 0.13 - 0.07 * t), MAT.soft, { ...beat, amp: 0.12, den: 2.2 });
  k.add(ball(0.09).translate(-4.75, -0.12, 1.2), MAT.metal, { den: 3 }).add(ball(0.09).translate(-4.75, -0.12, -1.2), MAT.metal, { den: 3 });
  // tail: a flat fluke
  for (const s of [-1, 1]) k.add(loft(Array.from({ length: 12 }, (_, i) => ({ c: V(5.9 + 0.95 * Math.sqrt(i / 11) + 0.25 * (i / 11) ** 3, 0.3, s * (i / 11) * 2.1), u: V(0.52 * Math.cos((i / 11.5) * Math.PI * 0.5) + 0.02, 0, 0), v: V(0, 0.07 - 0.004 * i, 0) })), 12), MAT.soft, { den: 2 });
  k.add(slab(0.7, 0.42, 0.08, 0.15).rotateZ(-0.5).translate(3.6, 0.95, 0), MAT.soft, { den: 3 });
  // supper
  speaker(k, 0.42, 1, -0.9, -0.55, 0.1, 0.1, 0.3, 0.2);
  duck(k, 6, -0.15, -0.35, 0.35, 0, 0.4, 0.3, 0.85);
  trumpet(k, 9, 0.1, -0.85, -0.1, 0, 0.1, -0.2, 0.62);
  tape(k, 0.75, -0.25, -0.2, 0, 0.3, -0.35, 0.65);
  fishBones(k, 12, 1.35, -0.45, 0.15, 0, 0, 0.25, 0.5);
  k.at(0.55, 0.12, 0.1).add(cog(0.24, 9, 0.08), MAT.metal, { den: 2.4, move: MOVE.turn, amp: 1.2 });
  return k.build();
}
