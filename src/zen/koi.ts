import * as THREE from 'three';
import { clamp, lerp, rng } from '../util/math';

export const KOI = 9;
/** rocks of the garden: place, radius; the rake goes around them */
export const ROCKS = [[-4.6, -2.7, 1.0], [-3.55, -3.35, 0.55], [4.9, -3.4, 0.8], [5.3, 2.9, 1.15], [6.25, 2.05, 0.5]] as const;
export interface Koi { x: number; y: number; z: number; yaw: number; pitch: number; size: number; phase: number; leap: number; time: number; high: number }

/** Koi that swim in sand. Under it one sees only what they push up. */
export class School {
  readonly fish: Koi[] = Array.from({ length: KOI }, (_, i) => ({ x: Math.sin(i * 2.3) * 4, y: -0.3, z: Math.cos(i * 1.7) * 3, yaw: 0, pitch: 0, size: 1, phase: i, leap: -1, time: 1, high: 2 }));
  private t = 0;
  private turn = 0;
  private near = 0;
  private next = 1;

  /** `high` over the sand; it takes `time` seconds */
  jump(i: number, high: number, time: number, size = 1) {
    const f = this.fish[i];
    if (f.leap >= 0) return false;
    Object.assign(f, { leap: 0, high, time, size: Math.max(f.size, size) });
    return true;
  }
  /** the next one that is still in the sand */
  jumpNext(high: number, time: number, size = 1) {
    for (let k = 0; k < KOI; k++) {
      const i = (this.next = (this.next % (KOI - 1)) + 1);
      if (this.jump(i, high, time, size)) return;
    }
  }
  /** circle 0..1: how much they go round the middle together; speed 1 = calm; up: how far the backs come out */
  update(dt: number, circle: number, speed: number, up: number) {
    this.t += dt * speed;
    this.near = lerp(this.near, circle, 1 - Math.exp(-dt / 0.7));
    this.turn += dt * speed * 0.75;
    this.fish.forEach((f, i) => {
      const w = this.t * (0.21 + 0.017 * i), a = this.turn + (i / KOI) * 6.2832, r = 2.35 + 0.5 * (i % 3), k = this.near;
      const x = lerp(5.4 * Math.sin(w + i * 2.1), Math.cos(a) * r, k), z = lerp(3.9 * Math.sin(w * 1.31 + i * 1.3), Math.sin(a) * r, k), dx = x - f.x, dz = z - f.z, step = Math.hypot(dx, dz);
      f.phase += dt * (4 + 5 * speed) * (f.size > 1.5 ? 0.5 : 1);
      if (step > 1e-5) {
        const d = Math.atan2(dx, dz) - f.yaw;
        f.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt / 0.12));
      }
      f.x = x;
      f.z = z;
      if (f.leap >= 0) {
        f.leap += dt / f.time;
        const l = f.leap, low = -0.35 * f.size;
        f.y = low + (f.high - low) * 4 * l * (1 - l);
        f.pitch = Math.atan2((f.high - low) * 4 * (1 - 2 * l), 2.6 * f.time);
        if (l >= 1) f.leap = -1;
      } else {
        // a big one becomes small again where nobody sees it
        f.size = lerp(f.size, 1, 1 - Math.exp(-dt / 0.5));
        f.pitch *= Math.exp(-dt / 0.15);
        f.y = lerp(f.y, -0.27 + up * (0.12 + 0.08 * Math.sin(i * 2 + this.t)), 1 - Math.exp(-dt / 0.7));
      }
    });
  }
}

/** Grains that fly: written once, the shader does the falling. */
export class Spray {
  readonly from: Float32Array;
  readonly speed: Float32Array;
  private next = 0;
  private random = rng(3);
  /** what changed since the last frame */
  dirty = false;
  constructor(readonly n: number) {
    this.from = new Float32Array(n * 4).fill(-99);
    this.speed = new Float32Array(n * 3);
  }
  add(count: number, now: number, x: number, y: number, z: number, wide: number, up: number, vx = 0, vz = 0) {
    const r = this.random;
    for (let i = 0; i < count; i++) {
      const k = this.next, a = r() * 6.2832, d = Math.sqrt(r());
      this.from.set([x + Math.cos(a) * d * wide, y, z + Math.sin(a) * d * wide, now], k * 4);
      this.speed.set([vx + Math.cos(a) * d * up * 0.42, up * (0.35 + 0.75 * r()), vz + Math.sin(a) * d * up * 0.42], k * 3);
      this.next = (k + 1) % this.n;
    }
    this.dirty = count > 0 || this.dirty;
  }
}

/** Body along +z, 1.7 long, nose in front. aPart: 0 body, 1 fin; aT: 0 nose .. 1 tail. */
export function buildKoi() {
  const pos: number[] = [], t: number[] = [], part: number[] = [], index: number[] = [], RINGS = 44, SIDES = 20, L = 1.7;
  const vertex = (x: number, y: number, z: number, p: number) => {
    pos.push(x, y, z);
    t.push(clamp(0.5 - z / L, 0, 1.3));
    part.push(p);
    return pos.length / 3 - 1;
  };
  for (let i = 0; i <= RINGS; i++) {
    const u = i / RINGS, r = 0.235 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.62) * 0.985 + 0.012), 0.72) + 0.012;
    for (let j = 0; j <= SIDES; j++) {
      const a = (j / SIDES) * 6.2832;
      vertex(Math.cos(a) * r * 0.78, Math.sin(a) * r * (1 + 0.12 * Math.sin(a)), L * (0.5 - u), 0);
      if (i < RINGS && j < SIDES) {
        const v = i * (SIDES + 1) + j;
        index.push(v, v + 1, v + SIDES + 1, v + 1, v + SIDES + 2, v + SIDES + 1);
      }
    }
  }
  // fins: fans between a root line and an edge
  const fin = (root: [number, number, number][], edge: [number, number, number][]) => {
    const n = root.length, rows = 5, v0 = pos.length / 3;
    for (let i = 0; i < n; i++) for (let j = 0; j <= rows; j++) {
      const k = j / rows;
      vertex(lerp(root[i][0], edge[i][0], k), lerp(root[i][1], edge[i][1], k), lerp(root[i][2], edge[i][2], k), 0.2 + 0.8 * k);
      if (i < n - 1 && j < rows) {
        const v = v0 + i * (rows + 1) + j;
        index.push(v, v + 1, v + rows + 1, v + 1, v + rows + 2, v + rows + 1);
      }
    }
  };
  const steps = Array.from({ length: 9 }, (_, i) => i / 8);
  // tail, two lobes
  fin(steps.map((s) => [0, lerp(-0.06, 0.06, s), -0.8]), steps.map((s) => [0, lerp(-0.34, 0.36, s), -1.02 - 0.32 * Math.abs(s * 2 - 1) ** 1.3]));
  fin(steps.map((s) => [0, 0.21 - 0.09 * s, 0.22 - 0.62 * s]), steps.map((s) => [0, 0.21 - 0.09 * s + 0.21 * Math.sin(Math.PI * Math.min(1, s * 0.8 + 0.22)), 0.14 - 0.72 * s]));
  for (const m of [-1, 1]) {
    fin(steps.map((s) => [m * 0.14, -0.1, 0.42 - 0.13 * s]), steps.map((s) => [m * (0.2 + 0.36 * Math.sin(Math.PI * (0.25 + s * 0.6))), -0.17, 0.42 - 0.5 * s]));
    fin(steps.map((s) => [m * 0.1, -0.16, -0.16 - 0.08 * s]), steps.map((s) => [m * (0.13 + 0.17 * Math.sin(Math.PI * (0.25 + s * 0.6))), -0.24, -0.16 - 0.28 * s]));
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Rocks that lie in the sand, in one mesh. */
export function buildRocks() {
  const pos: number[] = [], d = new THREE.Vector3();
  ROCKS.forEach(([x, z, r], k) => {
    const g = new THREE.IcosahedronGeometry(1, 14), p = g.getAttribute('position');
    // planes that cut the ball, and a rough skin
    const cuts = Array.from({ length: 9 }, (_, i) => new THREE.Vector3(Math.sin(i * 2.4 + k), 0.15 + 0.8 * ((i * 0.37 + k * 0.21) % 1), Math.cos(i * 2.4 + k)).normalize());
    for (let i = 0; i < p.count; i++) {
      d.fromBufferAttribute(p, i).normalize();
      let s = 1;
      cuts.forEach((c, j) => (s = Math.min(s, (0.72 + 0.05 * (j % 4)) / Math.max(0.05, d.dot(c)))));
      s += 0.035 * Math.sin(d.x * 9 + k) * Math.sin(d.y * 8) * Math.sin(d.z * 10) + 0.015 * Math.sin(d.x * 27) * Math.sin(d.y * 31 + k) * Math.sin(d.z * 25);
      pos.push(x + d.x * s * r * 1.1, d.y * s * r * 0.95 - 0.05, z + d.z * s * r);
    }
    g.dispose();
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
