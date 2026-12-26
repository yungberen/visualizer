import * as THREE from 'three';
import { lerp, rng } from '../util/math';

/** the pan: flat floor at y = 0, a wall that leans out up to the rim */
export const FLOOR_R = 2, RIM_R = 2.3, RIM_Y = 0.8;
export const KERNEL_R = 0.12, POP_R = 0.25, COUNT = 384, KINDS = 4, CLOUDS = 9, COLUMNS = 24, RING_R = 3.7;
const GRAVITY = 7;

/** Corn in a pan. Everything is a ball; a popped one is a bigger ball. */
export class Pan {
  readonly pos = new Float32Array(COUNT * 3);
  readonly quat = new Float32Array(COUNT * 4);
  /** x: 0 kernel .. 1 popped, with a bounce; y: size, 0 while it is taken away */
  readonly form = new Float32Array(COUNT * 2);
  readonly popped = new Uint8Array(COUNT);
  private vel = new Float32Array(COUNT * 3);
  private spin = new Float32Array(COUNT * 3);
  private popVel = new Float32Array(COUNT);
  private fuse = new Float32Array(COUNT).fill(-1);
  private out = new Uint8Array(COUNT);
  private leaving = new Uint8Array(COUNT);
  private home = new Float32Array(COUNT * 3);
  private random = rng(7);
  /** angle of the ring */
  turn = 0;
  /** the camera is a ball too, so that no corn sits on the lens */
  eye = new THREE.Vector3(0, 99, 0);

  constructor() {
    const r = this.random;
    for (let i = 0; i < COUNT; i++) {
      this.pour(i, 0.2 + 1.2 * r());
      const c = i % CLOUDS, a = c * 2.4, d = 1 + 2.3 * Math.sqrt(c / CLOUDS), b = r() * 6.283, w = 0.95 * Math.sqrt(r());
      // clouds: flat below, round on top
      this.home.set([Math.cos(a) * d + Math.cos(b) * w, 1.7 + 0.33 * (c % 4) + 0.75 * r() * (1 - w * w * 0.8), Math.sin(a) * d + Math.sin(b) * w * 0.75], i * 3);
    }
  }
  /** a fresh kernel falls into the pan */
  private pour(i: number, y: number) {
    const r = this.random, a = r() * 6.283, d = 1.7 * Math.sqrt(r()), q = new THREE.Quaternion(r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    this.pos.set([Math.cos(a) * d, y, Math.sin(a) * d], i * 3);
    this.vel.fill(0, i * 3, i * 3 + 3);
    this.spin.fill(0, i * 3, i * 3 + 3);
    this.quat.set([q.x, q.y, q.z, q.w], i * 4);
    this.form.set([0, 1], i * 2);
    this.popVel[i] = this.popped[i] = this.out[i] = this.leaving[i] = 0;
    this.fuse[i] = -1;
  }
  radius(i: number) {
    return lerp(KERNEL_R, POP_R, Math.min(1, this.form[i * 2])) * this.form[i * 2 + 1];
  }
  get done() {
    let n = 0;
    for (const p of this.popped) n += p;
    return n;
  }
  pop(i: number, power: number) {
    if (this.popped[i]) return;
    const r = this.random, k = i * 3;
    this.popped[i] = 1;
    this.fuse[i] = -1;
    this.popVel[i] = 16;
    this.vel[k] += (r() - 0.5) * power * 0.55;
    this.vel[k + 1] = power * (0.65 + 0.5 * r());
    this.vel[k + 2] += (r() - 0.5) * power * 0.55;
    for (let j = 0; j < 3; j++) this.spin[k + j] = (r() - 0.5) * 16;
  }
  /** some kernels, anywhere in the pan */
  popSome(n: number, power: number, high = 0.6) {
    for (let t = 0; n > 0 && t < COUNT; t++) {
      const i = Math.floor(this.random() * COUNT);
      if (this.popped[i] || this.pos[i * 3 + 1] > high) continue;
      this.pop(i, power);
      n--;
    }
  }
  /** everything goes, from the middle to the wall */
  burst() {
    for (let i = 0; i < COUNT; i++) if (!this.popped[i]) this.fuse[i] = Math.hypot(this.pos[i * 3], this.pos[i * 3 + 2]) * 0.16 + 0.12 * this.random();
  }
  /** the pan gives a push from below */
  kick(power: number, middle = 0) {
    for (let i = 0, k = 0; i < COUNT; i++, k += 3) {
      if (this.out[i] || this.pos[k + 1] > 1.6) continue;
      const near = Math.max(0, 1 - Math.hypot(this.pos[k], this.pos[k + 2]) / 1.5), up = power * (0.35 + 0.65 * this.random()) + middle * near * (0.6 + 0.5 * this.random());
      if (up < 0.05) continue;
      this.vel[k + 1] = Math.max(this.vel[k + 1], up);
      this.vel[k] += this.pos[k] * middle * 0.13 * this.random();
      this.vel[k + 2] += this.pos[k + 2] * middle * 0.13 * this.random();
      for (let j = 0; j < 3; j++) this.spin[k + j] += (this.random() - 0.5) * up * 3;
    }
  }
  /** calm: only a few popped ones may stay, the others make room for new kernels */
  tidy(keep: number) {
    let n = this.done;
    for (let i = 0; i < COUNT && n > keep; i++) if (this.popped[i]) {
      n--;
      if (!this.leaving[i] && this.random() < 0.02) this.leaving[i] = 1;
    }
  }

  /** float 0..1 takes the weight away: then the corn makes clouds, or with `ring` columns around the pan, as high as `bands` */
  step(dt: number, shake: number, float: number, lift: Float32Array, ring = 0, bands?: Float32Array) {
    const { pos: p, vel: v, spin: w, quat: q, form: f, home: h } = this, r = this.random, free = Math.max(float, ring), air = Math.exp(-dt * (0.25 + 2 * float + 9 * ring));
    for (let i = 0, k = 0; i < COUNT; i++, k += 3) {
      if (this.fuse[i] >= 0 && (this.fuse[i] -= dt) < 0) this.pop(i, 6.2);
      // the shell bursts: a spring that overshoots
      this.popVel[i] += ((this.popped[i] - f[i * 2]) * 320 - this.popVel[i] * 17) * dt;
      f[i * 2] += this.popVel[i] * dt;
      if (this.leaving[i] && (f[i * 2 + 1] -= dt * 2.5) <= 0.02) this.pour(i, 2.5 + 2 * r());
      v[k + 1] -= GRAVITY * (1 - free) * dt;
      if (ring > 0 && bands) {
        const c = i % COLUMNS, a = (c / COLUMNS) * 6.2832 + this.turn, pull = 60 * ring * dt;
        v[k] += (Math.cos(a) * RING_R - p[k]) * pull;
        v[k + 1] += (-0.35 + Math.floor(i / COLUMNS) * (0.03 + 0.29 * bands[Math.min(c, COLUMNS - 1 - c) * 2]) - p[k + 1]) * pull;
        v[k + 2] += (Math.sin(a) * RING_R - p[k + 2]) * pull;
      }
      if (float > 0) {
        const y = h[k + 1] + 0.7 * lift[i % CLOUDS];
        v[k] += (h[k] - p[k]) * 2.2 * float * dt;
        v[k + 1] += (y - p[k + 1]) * 2.6 * float * dt;
        v[k + 2] += (h[k + 2] - p[k + 2]) * 2.2 * float * dt;
      }
      for (let j = 0; j < 3; j++) {
        v[k + j] *= air;
        w[k + j] *= Math.exp(-dt * (0.5 + float));
        p[k + j] += v[k + j] * dt;
      }
      if (p[k + 1] < -3.5 && !ring) this.pour(i, 2.5 + 2 * r());
    }
    // in the columns they may overlap, otherwise the ring becomes one heap
    if (ring < 0.5) this.touch();
    for (let i = 0, k = 0; i < COUNT; i++, k += 3) {
      const R = this.radius(i), d = Math.hypot(p[k], p[k + 2]) || 1e-6, nx = p[k] / d, nz = p[k + 2] / d;
      if (d > RIM_R && p[k + 1] < RIM_Y) this.out[i] = 1;
      else if (p[k + 1] > RIM_Y && d < RIM_R) this.out[i] = 0;
      // nobody stays behind in the pan while the ring turns
      if (ring > 0.5) this.out[i] = 1;
      else if (!this.out[i]) {
        const wall = lerp(FLOOR_R, RIM_R, Math.max(0, p[k + 1]) / RIM_Y) - R;
        if (p[k + 1] < RIM_Y && d > wall) {
          p[k] = nx * wall;
          p[k + 2] = nz * wall;
          const s = v[k] * nx + v[k + 2] * nz;
          if (s > 0) {
            v[k] -= 1.35 * s * nx;
            v[k + 2] -= 1.35 * s * nz;
          }
        }
        if (p[k + 1] < R) {
          p[k + 1] = R;
          if (v[k + 1] < 0) v[k + 1] *= -0.32;
          const slow = Math.exp(-dt * 5);
          v[k] = v[k] * slow + (r() - 0.5) * shake;
          v[k + 2] = v[k + 2] * slow + (r() - 0.5) * shake;
          // it rolls
          w[k] = v[k + 2] / R;
          w[k + 2] = -v[k] / R;
          w[k + 1] *= slow;
        }
      } else if (p[k + 1] < RIM_Y && d < RIM_R + 0.05 + R && p[k + 1] > -0.1) {
        p[k] = nx * (RIM_R + 0.05 + R);
        p[k + 2] = nz * (RIM_R + 0.05 + R);
      }
      const j = i * 4, x = q[j], y = q[j + 1], z = q[j + 2], o = q[j + 3], a = w[k] * dt * 0.5, b = w[k + 1] * dt * 0.5, c = w[k + 2] * dt * 0.5;
      const X = x + a * o + b * z - c * y, Y = y + b * o + c * x - a * z, Z = z + c * o + a * y - b * x, O = o - a * x - b * y - c * z, m = 1 / Math.hypot(X, Y, Z, O);
      q[j] = X * m;
      q[j + 1] = Y * m;
      q[j + 2] = Z * m;
      q[j + 3] = O * m;
    }
  }
  /** balls push each other apart; sorted along x so that far ones are never compared */
  private order = Uint16Array.from({ length: COUNT }, (_, i) => i);
  private touch() {
    const { pos: p, vel: v, order: o } = this;
    for (let a = 1; a < COUNT; a++) {
      const id = o[a], x = p[id * 3];
      let b = a - 1;
      for (; b >= 0 && p[o[b] * 3] > x; b--) o[b + 1] = o[b];
      o[b + 1] = id;
    }
    for (let a = 0; a < COUNT; a++) {
      const i = o[a] * 3, ri = this.radius(o[a]);
      for (let b = a + 1; b < COUNT; b++) {
        const j = o[b] * 3, dx = p[j] - p[i];
        if (dx > ri + POP_R) break;
        const s = ri + this.radius(o[b]), dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= s * s || d2 < 1e-9) continue;
        const d = Math.sqrt(d2), push = (0.4 * (s - d)) / d, near = (dx * (v[j] - v[i]) + dy * (v[j + 1] - v[i + 1]) + dz * (v[j + 2] - v[i + 2])) / d2, e = near < 0 ? 0.62 * near : 0;
        for (const [n, c] of [[0, dx], [1, dy], [2, dz]]) {
          p[i + n] -= c * push;
          p[j + n] += c * push;
          v[i + n] += c * e;
          v[j + n] -= c * e;
        }
      }
      const ex = p[i] - this.eye.x, ey = p[i + 1] - this.eye.y, ez = p[i + 2] - this.eye.z, e = Math.hypot(ex, ey, ez), s = 0.42 + ri;
      if (e < s && e > 1e-6) {
        p[i] += (ex / e) * (s - e) * 0.3;
        p[i + 1] += (ey / e) * (s - e) * 0.3;
        p[i + 2] += (ez / e) * (s - e) * 0.3;
      }
    }
  }
}

/** One mesh that is a kernel and, with other places for the same vertices, a popped corn. */
export function buildCorn(seed: number, detail = 13) {
  const g = new THREE.IcosahedronGeometry(1, detail), dir = g.getAttribute('position'), n = dir.count, r = rng(seed + 31), d = new THREE.Vector3();
  // a few big wings, and small curls between them: never a regular bunch
  const lobes = Array.from({ length: 24 }, (_, i) => {
    const big = i < 5, y = 1 - 2 * ((i * 0.618 + 0.13 + 0.12 * r()) % 1), a = i * 2.4 + r() * 1.3, s = Math.sqrt(1 - y * y), far = big ? 0.42 + 0.24 * r() : 0.52 + 0.26 * r();
    return { c: new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s).multiplyScalar(far), r: big ? 0.34 + 0.12 * r() : 0.13 + 0.13 * r() };
  });
  const kernel = new Float32Array(n * 3), blown = new Float32Array(n * 3), crease = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    d.fromBufferAttribute(dir, i).normalize();
    // a drop with a flat side and a pale tip below
    const tip = Math.max(0, -d.y), w = 0.86 - 0.42 * tip * tip;
    kernel.set([d.x * w * 1.05, d.y * (1 + 0.22 * tip ** 3), d.z * w * 0.78], i * 3);
    let one = 0.3, two = 0.3;
    for (const { c, r: q } of lobes) {
      const b = d.dot(c), k = q * q - c.lengthSq() + b * b, t = k > 0 ? b + Math.sqrt(k) : 0;
      if (t > one) [one, two] = [t, one];
      else if (t > two) two = t;
    }
    const bump = 0.05 * Math.sin(d.x * 9 + seed) * Math.sin(d.y * 11 + seed) * Math.sin(d.z * 10 + 2) + 0.02 * Math.sin(d.x * 23) * Math.sin(d.y * 21 + seed) * Math.sin(d.z * 25);
    crease[i] = Math.min(1, (one - two) / 0.16) * Math.min(1, Math.max(0, (one - 0.42) / 0.35));
    d.multiplyScalar((one + bump) * 1.12).toArray(blown, i * 3);
  }
  const normals = (p: Float32Array) => {
    // the mesh has no shared vertices: add up the faces by place
    const sum = new Map<string, THREE.Vector3>(), key = (i: number) => `${Math.round(dir.getX(i) * 1e4)},${Math.round(dir.getY(i) * 1e4)},${Math.round(dir.getZ(i) * 1e4)}`, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      a.fromArray(p, i * 3);
      b.fromArray(p, i * 3 + 3).sub(a);
      c.fromArray(p, i * 3 + 6).sub(a);
      b.cross(c);
      for (let j = 0; j < 3; j++) {
        const at = key(i + j);
        sum.set(at, (sum.get(at) ?? new THREE.Vector3()).add(b));
      }
    }
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.copy(sum.get(key(i))!).normalize().toArray(out, i * 3);
    return out;
  };
  const out = new THREE.InstancedBufferGeometry();
  for (const [name, a, s] of [['position', kernel, 3], ['normal', normals(kernel), 3], ['aBlown', blown, 3], ['aBlownN', normals(blown), 3], ['aCrease', crease, 1]] as const) out.setAttribute(name, new THREE.BufferAttribute(a, s));
  g.dispose();
  return out;
}
