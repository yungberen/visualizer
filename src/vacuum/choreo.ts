import { clamp, lerp, rng, type Rng } from '../util/math';
import type { MusicState } from '../audio/drop';

export const ROOM = { half: 4.8, ceiling: 3.2 } as const;
export const MICE = 12;
/** wall-base mouse holes, world xz */
export const HOLES: readonly [number, number][] = [[-4.75, -2], [4.75, 1.5], [1, -4.75], [-2.5, 4.75]];

export type MouseState = 'flee' | 'sucked' | 'binned' | 'spawn';
/** `t` is the 0..1 progress of the current state (unused while fleeing); `sx,sz` origin of the suck path (capture point minus the spiral's start offset) */
export interface Mouse { x: number; y: number; z: number; heading: number; state: MouseState; t: number; stretch: number; sx: number; sz: number }
/** heading: forward = (sin, cos) on xz */
export interface CatPose { x: number; z: number; heading: number; stride: number }
export type V3 = [number, number, number];
export interface VacPose { grip: V3; bin: V3; nozzle: V3; right: V3 }
export interface ChoreoInput { dt: number; level: number; bass: number; kick: number; drop: number; state: MusicState; bpm: number }

const LEMNISCATE = 2.6;
const WALL = ROOM.half - 0.2;
const FLEE_R = 2.5;
const FLEE_V = 1.8;
const WANDER_V = 0.6;
const SUCK_TIME = 0.6;
const BIN_TIME = 4;
const SPAWN_TIME = 0.8;
const DROP_TIME = 1.5;
/** airflow drags mice toward the nozzle: PULL m/s at the nozzle, fading to 0 at REACH x suckRadius (mice outrun the nozzle without it) */
const PULL = 4;
const REACH = 4.5;
/** one shrinking turn around the suck path, starting at phase a0 */
const fin = (v: number) => (Number.isFinite(v) ? v : 0);
const spiral = (a0: number, t: number): [number, number] => {
  const a = a0 + t * Math.PI * 2, r = 0.15 * (1 - t);
  return [Math.cos(a) * r, Math.sin(a) * r];
};

/**
 * Pure choreography of the SUCTION scene: a cat walks a figure-eight pushing a stick vacuum that sweeps on the beat;
 * mice flee it, get sucked up the nozzle, spin in the bin, and come back out of a wall hole.
 */
export class Choreo {
  readonly mice: Mouse[] = [];
  cat: CatPose = { x: 0, z: 0, heading: 0, stride: 0 };
  vac: VacPose = { grip: [0, 0, 0], bin: [0, 0, 0], nozzle: [0, 0, 0], right: [1, 0, 0] };
  /** 0..1 suction strength */
  suck = 0.35;
  /** total mice sucked since start */
  caught = 0;
  /** seconds of drop boost left */
  dropT = 0;
  private r: Rng;
  private s: number; // lemniscate parameter
  private beats = 0;
  private time = 0;
  private dropHigh = false;
  /** per-mouse flee-angle deviation, re-rolled at each spawn */
  private bias: number[] = [];
  /** per-mouse steering direction; `Mouse.heading` is where it actually moves (airflow included) */
  private intent: number[] = [];
  /** per-mouse spiral start phase */
  private phase: number[] = [];

  constructor(seed = 1) {
    this.r = rng(seed);
    this.s = this.r() * Math.PI * 2;
    for (let i = 0; i < MICE; i++) {
      const x = (this.r() * 2 - 1) * WALL, z = (this.r() * 2 - 1) * WALL;
      this.bias.push((this.r() - 0.5) * 0.8);
      const heading = this.r() * Math.PI * 2;
      this.intent.push(heading);
      this.mice.push({ x, y: 0, z, heading, state: 'flee', t: 0, stretch: 1, sx: x, sz: z });
    }
    this.pose();
  }

  suckRadius() {
    return (0.5 + 0.6 * this.suck) * (this.dropT > 0 ? 3 : 1);
  }

  update(i: ChoreoInput) {
    const dt = Number.isFinite(i.dt) ? clamp(i.dt, 0, 0.05) : 0;
    const level = fin(i.level), drop = fin(i.drop);
    this.time += dt;
    this.beats += (dt * (fin(i.bpm) || 120)) / 60;
    this.suck = clamp(0.35 + fin(i.bass) * 0.5 + fin(i.kick) * 0.3);
    this.dropT = Math.max(0, this.dropT - dt);
    if (drop > 0.5 && !this.dropHigh) this.dropT = DROP_TIME;
    this.dropHigh = drop > 0.5;

    const v = (0.5 + 0.5 * level) * (i.state === 'drop' ? 1.6 : 1);
    this.s += (v * dt) / this.tangent()[2];
    this.cat.stride += v * dt * 4;
    this.pose();

    const R = this.suckRadius();
    this.mice.forEach((m, k) => this.mouse(m, k, dt, R));
  }

  /** lemniscate tangent at s: [dx/ds, dz/ds, |d/ds|] */
  private tangent(): [number, number, number] {
    const a = LEMNISCATE, sn = Math.sin(this.s), cs = Math.cos(this.s), D = 1 + sn * sn;
    return [(-a * sn * (D + 2 * cs * cs)) / (D * D), (a * (Math.cos(2 * this.s) * D - 2 * sn * sn * cs * cs)) / (D * D), a / Math.sqrt(D)];
  }

  private pose() {
    const a = LEMNISCATE, sn = Math.sin(this.s), cs = Math.cos(this.s), D = 1 + sn * sn;
    const [tx, tz] = this.tangent();
    const c = this.cat;
    c.x = (a * cs) / D;
    c.z = (a * sn * cs) / D;
    c.heading = Math.atan2(tx, tz);
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading), rx = fz, rz = -fx;
    const sweep = 0.45 * Math.sin((Math.PI * this.beats) / 2);
    const { grip, nozzle, bin, right } = this.vac;
    grip[0] = c.x + fx * 0.35;
    grip[1] = 1.05;
    grip[2] = c.z + fz * 0.35;
    nozzle[0] = c.x + fx + rx * sweep;
    nozzle[1] = 0.03;
    nozzle[2] = c.z + fz + rz * sweep;
    for (let j = 0; j < 3; j++) bin[j] = lerp(grip[j], nozzle[j], 0.3);
    right[0] = rx;
    right[1] = 0;
    right[2] = rz;
  }

  private mouse(m: Mouse, k: number, dt: number, R: number) {
    const n = this.vac.nozzle;
    if (m.state === 'flee') {
      const dx = m.x - n[0], dz = m.z - n[2], d = Math.hypot(dx, dz);
      if (d < R) {
        this.phase[k] = Math.atan2(dz, dx); // spiral starts pointing away from the nozzle, so its first quarter-turn closes in
        const [ox, oz] = spiral(this.phase[k], 0);
        m.state = 'sucked';
        m.t = 0;
        m.sx = m.x - ox; // so the spiral starts exactly where the mouse is
        m.sz = m.z - oz;
        return;
      }
      let speed = WANDER_V, h = this.intent[k];
      if (d < FLEE_R) {
        h = Math.atan2(dx, dz) + this.bias[k];
        speed = FLEE_V;
      } else h += (this.r() - 0.5) * 6 * dt;
      const pull = (PULL * Math.max(0, 1 - d / (REACH * R))) / d; // d >= R > 0 here
      let vx = Math.sin(h) * speed - dx * pull, vz = Math.cos(h) * speed - dz * pull;
      // walls reflect: an outward step past the limit is dropped (no jump for mice just out of a hole), velocity and intent mirrored
      if (Math.abs(m.x + vx * dt) > WALL && m.x * vx > 0) {
        vx = -vx;
        h = -h;
      } else m.x += vx * dt;
      if (Math.abs(m.z + vz * dt) > WALL && m.z * vz > 0) {
        vz = -vz;
        h = Math.PI - h;
      } else m.z += vz * dt;
      this.intent[k] = h;
      // face where it moves (dragged mice slide backwards otherwise); keep the old heading when the flee and the pull cancel out
      if (vx * vx + vz * vz > 1e-4) m.heading = Math.atan2(vx, vz);
      m.y = 0;
    } else if (m.state === 'sucked') {
      m.t = Math.min(1, m.t + dt / SUCK_TIME);
      const e = m.t * m.t, [ox, oz] = spiral(this.phase[k], m.t);
      m.x = lerp(m.sx, n[0], e) + ox;
      m.z = lerp(m.sz, n[2], e) + oz;
      m.y = 0.05 + 0.1 * m.t;
      m.stretch = 1 + 2.5 * m.t;
      if (m.t >= 1) {
        m.state = 'binned';
        m.t = 0;
        m.stretch = 1;
        this.caught++;
      }
    } else if (m.state === 'binned') {
      m.t += dt / BIN_TIME;
      const b = this.vac.bin, tau = this.time;
      m.x = b[0] + 0.06 * Math.cos(6 * tau + k);
      m.y = b[1] + 0.04 * Math.sin(3 * tau);
      m.z = b[2] + 0.06 * Math.sin(6 * tau + k);
      if (m.t >= 1) {
        const [hx, hz] = HOLES[Math.floor(this.r() * HOLES.length)];
        m.state = 'spawn';
        m.t = 0;
        m.x = hx;
        m.y = 0;
        m.z = hz;
        m.heading = this.intent[k] = Math.atan2(-hx, -hz); // face into the room
        this.bias[k] = (this.r() - 0.5) * 0.8;
      }
    } else {
      m.t += dt / SPAWN_TIME;
      if (m.t >= 1) {
        m.state = 'flee';
        m.t = 0;
      }
    }
  }
}
