import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/**
 * The world is a ball of radius 1. The big snowman in it holds a ball with the same world inside:
 * a point x in there is GRIP + SMALL * turned(x) out here.
 */
export const SMALL = 0.15, TURN = 0.9, GRIP = V(0, -0.045, 0.4);
const AXIS = V(0, 1, 0);
/** the one place that every ball has in common; the dive goes there */
export const HEART = (() => {
  // solve x = GRIP + SMALL * turned(x) by repeating it
  const x = V();
  for (let i = 0; i < 30; i++) x.applyAxisAngle(AXIS, TURN).multiplyScalar(SMALL).add(GRIP);
  return x;
})();
export interface Pose { at: THREE.Vector3; turn: THREE.Quaternion }
/** moves a camera n balls inwards; n may be any number, also a negative one */
export function dive({ at, turn }: Pose, n: number): Pose {
  const q = new THREE.Quaternion().setFromAxisAngle(AXIS, TURN * n);
  return { at: at.clone().sub(HEART).applyQuaternion(q).multiplyScalar(SMALL ** n).add(HEART), turn: q.multiply(turn) };
}

/** height of the snow; a hill in the middle for the big one */
export const ground = (x: number, z: number) => {
  const r = Math.hypot(x, z);
  return -0.5 + 0.10 * Math.exp(-((r / 0.33) ** 2)) + 0.018 * Math.sin(x * 9 + 1) * Math.cos(z * 8) - 0.05 * r * r;
};

/** Snow in a ball full of water: it is thrown up by every drum and takes its time to come down. */
export class Snow {
  readonly pos: Float32Array;
  private vel: Float32Array;
  private t = 0;
  constructor(readonly n: number) {
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const p = V(Math.random() * 2 - 1, Math.random() * 1.4 - 0.4, Math.random() * 2 - 1);
      if (p.length() > 0.96) p.setLength(0.96 * Math.random());
      p.y = Math.max(p.y, ground(p.x, p.z));
      p.toArray(this.pos, i * 3);
    }
  }
  /** kick throws, swirl turns the water (both 0..1 and more) */
  update(dt: number, kick: number, swirl: number) {
    const { pos: p, vel: v } = this, t = (this.t += dt), drag = Math.exp(-dt * 1.7);
    for (let k = 0; k < p.length; k += 3) {
      const x = p[k], y = p[k + 1], z = p[k + 2], light = 0.35 + 1.35 * ((k * 0.61803) % 1), floor = ground(x, z);
      if (kick > 0 && Math.sin(k * 12.9) > 0.2 - kick) {
        const up = kick * light * (y < floor + 0.05 ? 1.25 : 0.35);
        v[k] += x * up * 0.5 + 0.25 * kick * Math.sin(k * 7.7);
        v[k + 1] += up;
        v[k + 2] += z * up * 0.5 + 0.25 * kick * Math.cos(k * 5.3);
      }
      // every flake has its own idea of the current, otherwise they gather in sheets
      const own = (k * 0.7549) % 6.2832, gx = 0.09 * Math.sin(y * 7 + t * 0.9 + z * 3 + own), gz = 0.09 * Math.cos(x * 6 - t * 0.8 + y * 4 + own);
      v[k] = v[k] * drag + (gx - z * swirl * 1.7) * (1 - drag);
      v[k + 1] = v[k + 1] * drag + (-0.13 * light + 0.2 * swirl * Math.sin(x * 5 + t + own)) * (1 - drag);
      v[k + 2] = v[k + 2] * drag + (gz + x * swirl * 1.7) * (1 - drag);
      let nx = x + v[k] * dt, ny = y + v[k + 1] * dt, nz = z + v[k + 2] * dt;
      const r = Math.hypot(nx, ny, nz);
      if (r > 0.965) {
        // along the glass
        nx *= 0.965 / r;
        ny *= 0.965 / r;
        nz *= 0.965 / r;
        const out = (v[k] * nx + v[k + 1] * ny + v[k + 2] * nz) / 0.93;
        v[k] -= out * nx;
        v[k + 1] -= out * ny;
        v[k + 2] -= out * nz;
      }
      const f = ground(nx, nz);
      if (ny < f) {
        ny = f;
        v[k] *= 0.6;
        v[k + 1] = 0;
        v[k + 2] *= 0.6;
      }
      p[k] = nx;
      p[k + 1] = ny;
      p[k + 2] = nz;
    }
  }
}

export const MAT = { snow: 0, coal: 1, carrot: 2, scarf: 3, hat: 4, wood: 5, pine: 6, bulb: 7, gold: 8, coat: 9 } as const;
/** how a vertex moves: not at all, with the body, with the head, the mouth of the head */
export const JOINT = { still: 0, body: 1, head: 2, mouth: 3 } as const;
/** place, size and way of looking of everybody; the first one is the big one */
export const FOLK = [
  { x: 0, z: 0.02, s: 0.36, a: 0 },
  ...[0, 1, 2, 3, 4, 5].map((i) => {
    const a = -0.95 + (i < 3 ? i * 0.36 : 1.17 + (i - 3) * 0.36), r = 0.62 + 0.07 * (i % 2);
    return { x: Math.sin(a) * r, z: Math.cos(a) * r - 0.05, s: 0.105 + 0.02 * ((i * 5) % 3), a: a + Math.PI * (i % 2 ? 0.85 : 1.1) };
  }),
];
export const HEAD_UP = 1.47;

class Kit {
  private pos: number[] = [];
  private nor: number[] = [];
  private mat: number[] = [];
  private joint: number[] = [];
  /** mat = what it is made of and which band lights it; joint = how it moves and whose it is */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, mat: number, band = 0, joint = 0, who = 0) {
    const q = g.index ? g.toNonIndexed() : g;
    q.applyMatrix4(m);
    this.pos.push(...q.getAttribute('position').array);
    this.nor.push(...q.getAttribute('normal').array);
    for (let i = 0; i < q.getAttribute('position').count; i++) {
      this.mat.push(mat, band);
      this.joint.push(joint, who);
    }
    g.dispose();
  }
  build() {
    const g = new THREE.BufferGeometry(), put = (n: string, a: number[], k: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    put('position', this.pos, 3);
    put('normal', this.nor, 3);
    put('aMat', this.mat, 2);
    put('aJoint', this.joint, 2);
    return g;
  }
}

/** Everybody in one mesh. Bodies stand at their own origin; the shader puts them where they belong. */
export function buildWorld() {
  const k = new Kit(), one = new THREE.Matrix4(), at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(s, s, s));
  // snow up to the glass, below it only the foot of the ball
  const land = new THREE.PlaneGeometry(1, 1, 64, 24), lp = land.getAttribute('position');
  for (let i = 0; i < lp.count; i++) {
    const a = (lp.getX(i) + 0.5) * Math.PI * 2, r = (0.5 - lp.getY(i)) * 0.875, x = Math.sin(a) * r, z = Math.cos(a) * r;
    lp.setXYZ(i, x, ground(x, z), z);
  }
  land.computeVertexNormals();
  k.add(land, one, MAT.snow);
  k.add(new THREE.SphereGeometry(0.985, 48, 16, 0, Math.PI * 2, 2.13, Math.PI - 2.13), one, MAT.snow);
  k.add(new THREE.LatheGeometry([[0.70, -0.70], [0.80, -0.68], [0.83, -0.74], [0.80, -0.80], [0.86, -0.86], [0.94, -1.06], [0.97, -1.08], [0.97, -1.14], [0, -1.14]].map(([x, y]) => new THREE.Vector2(x, y)), 48), one, MAT.wood);
  k.add(new THREE.TorusGeometry(0.815, 0.028, 8, 64), at(0, -0.74, 0, Math.PI / 2), MAT.gold);
  FOLK.forEach((_, who) => {
    const big = who === 0, B = JOINT.body, H = JOINT.head, ball = (r: number, y: number, j: number) => k.add(new THREE.SphereGeometry(r, big ? 40 : 22, big ? 28 : 14), at(0, y, 0), MAT.snow, 0, j, who);
    ball(0.52, 0.42, B);
    ball(0.38, 1.03, B);
    ball(0.285, HEAD_UP, H);
    for (let i = 0; i < 3; i++) k.add(new THREE.SphereGeometry(0.034, 8, 6), at(0, 0.86 + i * 0.14, 0.365 - 0.02 * Math.abs(i - 1)), MAT.coal, 0, B, who);
    for (const s of [-1, 1]) k.add(new THREE.SphereGeometry(0.036, 10, 8), at(s * 0.1, HEAD_UP + 0.07, 0.262), MAT.coal, 0, H, who);
    k.add(new THREE.ConeGeometry(0.04, 0.26, 10), at(0, HEAD_UP - 0.005, 0.38, Math.PI / 2), MAT.carrot, 0, H, who);
    k.add(new THREE.SphereGeometry(0.075, 14, 10), at(0, HEAD_UP - 0.125, 0.232, 0, 0, 0), MAT.coal, 0, JOINT.mouth, who);
    // scarf with an end that hangs down
    k.add(new THREE.TorusGeometry(0.25, 0.062, 10, 28), at(0, 1.27, 0, Math.PI / 2), MAT.scarf, who, B, who);
    k.add(new THREE.BoxGeometry(0.11, 0.36, 0.045), at(0.15, 1.08, 0.33, -0.12, 0.3, 0.14), MAT.scarf, who, B, who);
    if (who % 3 === 0) {
      k.add(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 24), at(0, HEAD_UP + 0.21, -0.02, -0.12), MAT.hat, 0, H, who);
      k.add(new THREE.CylinderGeometry(0.19, 0.175, 0.29, 24), at(0, HEAD_UP + 0.36, -0.04, -0.12), MAT.hat, 0, H, who);
      k.add(new THREE.CylinderGeometry(0.184, 0.184, 0.06, 24), at(0, HEAD_UP + 0.26, -0.026, -0.12), MAT.scarf, who, H, who);
    } else {
      // a knitted hat with a ball on top
      k.add(new THREE.SphereGeometry(0.295, 20, 10, 0, Math.PI * 2, 0, 1.25), at(0, HEAD_UP + 0.02, -0.01, -0.15), MAT.scarf, who + 3, H, who);
      k.add(new THREE.SphereGeometry(0.075, 10, 8), at(0, HEAD_UP + 0.35, -0.06), MAT.snow, 0, H, who);
    }
    const twig = (p: THREE.Vector3[], r: number) => k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 12, r, 6), one, MAT.wood, 0, B, who);
    if (big) {
      // two arms that hold the little ball from below
      const g = GRIP.clone().sub(V(FOLK[0].x, ground(0, 0.02), FOLK[0].z)).divideScalar(FOLK[0].s), r = SMALL / FOLK[0].s;
      for (const s of [-1, 1]) {
        twig([V(s * 0.33, 1.1, 0.08), V(s * 0.72, 0.9, 0.45), V(s * (r + 0.09), g.y - r * 0.75, g.z - 0.1), V(s * r * 0.55, g.y - r * 1.13, g.z + 0.06)], 0.036);
        for (const d of [-0.22, 0.05, 0.3]) twig([V(s * (r + 0.09), g.y - r * 0.75, g.z - 0.1), V(s * r * 1.05, g.y - r * 0.35, g.z + d * 0.6), V(s * r * 1.02, g.y + r * 0.1, g.z + d)], 0.017);
      }
    } else for (const s of [-1, 1]) {
      twig([V(s * 0.34, 1.08, 0.02), V(s * 0.62, 1.2, 0.1), V(s * 0.82, 1.5, 0.12)], 0.028);
      for (const d of [-0.12, 0.12]) twig([V(s * 0.72, 1.33, 0.11), V(s * 0.82 + d * 0.3, 1.42, 0.11 + d * 0.5), V(s * 0.86 + d, 1.5, 0.12 + d)], 0.016);
    }
  });
  // pines with lamps: every tree is a column of the equaliser
  for (let i = 0; i < 17; i++) {
    const a = 1.35 + (i / 16) * 3.6, r = 0.52 + 0.22 * ((i * 0.618) % 1), x = Math.sin(a) * r, z = Math.cos(a) * r, h = 0.3 + 0.22 * ((i * 0.37) % 1), y = ground(x, z);
    k.add(new THREE.CylinderGeometry(0.014, 0.018, 0.08, 7), at(x, y + 0.03, z), MAT.wood);
    for (let j = 0; j < 4; j++) k.add(new THREE.ConeGeometry(h * (0.36 - j * 0.07), h * 0.42, 14, 3), at(x, y + h * (0.27 + j * 0.2), z, 0, j), MAT.pine);
    for (let j = 0; j < 22; j++) {
      const t = j / 22, b = j * 2.4, q = h * (0.33 * (1 - t) + 0.03);
      k.add(new THREE.SphereGeometry(0.0095, 6, 5), at(x + Math.sin(b) * q, y + h * (0.17 + t * 0.85), z + Math.cos(b) * q), MAT.bulb, i + t);
    }
    k.add(new THREE.OctahedronGeometry(0.022), at(x, y + h * 1.12, z), MAT.bulb, i + 0.99);
  }
  return k.build();
}
