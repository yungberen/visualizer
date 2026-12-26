import * as THREE from 'three';
import { solveTwoBone } from './ik';
import { Gait } from './gait';

/** per leg pair (1 front .. 4 back); angles in degrees from forward. Front legs longest, like an orb weaver. */
export const LEG = {
  hipAngle: [35, 70, 110, 150],
  femur: [0.75, 0.65, 0.45, 0.6],
  tibia: [0.95, 0.8, 0.55, 0.75],
  /** rest foot distance from the hip, as a share of the leg length */
  reach: 0.75,
  /** the ankle splits the lower bone here and kinks toward the pole: three visible segments from a two-bone solve */
  ankleAt: 0.62,
  ankleBend: 0.08,
};

export const BODY = { thoraxL: 0.34, thoraxW: 0.28, thoraxH: 0.14, abdL: 0.55, abdW: 0.42, abdH: 0.36, height: 0.12, abdLag: 0.12 };

/** rear: threat posture 0..1; reach: front legs stretched at the lens 0..1; lift: per-leg twitch passed to the gait */
export interface RigPose {
  rear?: number;
  reach?: number;
  lift?: number[];
}

const REAR_ANGLE = (50 * Math.PI) / 180;
const v = () => new THREE.Vector3();
const many = (n: number) => Array.from({ length: n }, v);

/** Joint positions of the spider from a body pose on the web plane; feet are planted by the gait and solved by IK. */
export class SpiderRig {
  readonly gait = new Gait(8);
  readonly hips = many(8);
  readonly knees = many(8);
  readonly ankles = many(8);
  readonly feet = many(8);
  readonly palps = [0, 1].map(() => ({ base: v(), mid: v(), tip: v() }));
  readonly body = { thorax: v(), head: v(), abdomen: v(), spinneret: v(), fwd: v(), up: v(), side: v(), abdFwd: v() };

  private targets = many(8);
  private out = many(8);
  private lastPos = v();
  private vel = v();
  private lift = new Array(8).fill(0);
  private time = 0;
  private f = v();
  private u = v();
  private t = v();
  private pole = v();

  place(pos: THREE.Vector3, fwd: THREE.Vector3, up: THREE.Vector3) {
    this.frame(pos, fwd, up, 0);
    this.body.abdFwd.copy(this.f);
    this.restTargets(pos, 0);
    this.gait.reset(this.targets);
    this.lastPos.copy(pos);
    this.finish(0, 0);
  }

  update(pos: THREE.Vector3, fwd: THREE.Vector3, up: THREE.Vector3, dt: number, pose: RigPose = {}) {
    const rear = pose.rear ?? 0, reach = pose.reach ?? 0;
    this.time += dt;
    this.frame(pos, fwd, up, rear);
    if (dt > 0) {
      this.vel.subVectors(pos, this.lastPos).divideScalar(dt);
      this.body.abdFwd.lerp(this.f, 1 - Math.exp(-dt / BODY.abdLag)).normalize();
    }
    this.lastPos.copy(pos);
    this.restTargets(pos, rear);
    for (let i = 0; i < 8; i++) this.lift[i] = Math.max(pose.lift?.[i] ?? 0, i % 4 === 0 ? rear : 0);
    this.gait.update(this.targets, this.vel, this.u, dt, this.lift);
    this.finish(reach, rear);
  }

  /** orthonormal walking frame (f, u, side) and the reared body frame */
  private frame(pos: THREE.Vector3, fwd: THREE.Vector3, up: THREE.Vector3, rear: number) {
    const b = this.body;
    this.u.copy(up).normalize();
    this.f.copy(fwd).addScaledVector(this.u, -fwd.dot(this.u));
    if (this.f.lengthSq() < 1e-12) this.f.set(1, 0, 0).addScaledVector(this.u, -this.u.x);
    this.f.normalize();
    b.side.crossVectors(this.u, this.f);
    const a = rear * REAR_ANGLE;
    b.fwd.copy(this.f).multiplyScalar(Math.cos(a)).addScaledVector(this.u, Math.sin(a));
    b.up.copy(this.u).multiplyScalar(Math.cos(a)).addScaledVector(this.f, -Math.sin(a));
    b.thorax.copy(pos).addScaledVector(this.u, BODY.height + rear * 0.1);
    b.head.copy(b.thorax).addScaledVector(b.fwd, BODY.thoraxL * 0.5);
    for (let i = 0; i < 8; i++) this.hips[i].copy(b.thorax).addScaledVector(this.outDir(i, this.t), BODY.thoraxW * 0.5);
  }

  /** horizontal direction a leg points out of the body */
  private outDir(i: number, out: THREE.Vector3) {
    const k = i % 4, s = i < 4 ? 1 : -1;
    const a = (LEG.hipAngle[k] * Math.PI) / 180;
    return out.copy(this.f).multiplyScalar(Math.cos(a)).addScaledVector(this.body.side, Math.sin(a) * s);
  }

  /** rest feet on the plane through pos; reared front legs reach forward instead */
  private restTargets(pos: THREE.Vector3, rear: number) {
    for (let i = 0; i < 8; i++) {
      const k = i % 4, len = LEG.femur[k] + LEG.tibia[k];
      const t = this.targets[i].copy(this.hips[i]).addScaledVector(this.outDir(i, this.t), LEG.reach * len);
      t.addScaledVector(this.u, pos.dot(this.u) - t.dot(this.u));
      if (k === 0 && rear > 0) t.addScaledVector(this.f, rear * 0.35 * len);
    }
  }

  private finish(reach: number, rear: number) {
    const b = this.body;
    for (let i = 0; i < 8; i++) {
      const k = i % 4;
      const goal = this.out[i].copy(this.gait.feet[i]);
      if (k === 0 && reach > 0) {
        // lunge: front legs thrown forward and up toward the lens
        const len = LEG.femur[k] + LEG.tibia[k];
        this.t.copy(b.fwd).multiplyScalar(0.8).addScaledVector(this.u, 0.6).addScaledVector(this.outDir(i, this.pole), 0.3).normalize();
        this.t.multiplyScalar(len * 0.95).add(this.hips[i]);
        goal.lerp(this.t, reach);
      }
      this.pole.copy(this.u).addScaledVector(this.outDir(i, this.t), 0.3);
      solveTwoBone(this.hips[i], goal, LEG.femur[k], LEG.tibia[k], this.pole, this.knees[i], this.feet[i]);
      // ankle: on knee→foot, nudged toward the pole
      const kf = this.t.subVectors(this.feet[i], this.knees[i]);
      const d = kf.length() || 1;
      kf.divideScalar(d);
      this.pole.addScaledVector(kf, -this.pole.dot(kf)).normalize();
      this.ankles[i].copy(this.knees[i]).addScaledVector(kf, d * LEG.ankleAt).addScaledVector(this.pole, LEG.ankleBend * LEG.tibia[k]);
    }
    b.abdomen.copy(b.thorax).addScaledVector(b.abdFwd, -(BODY.thoraxL / 2 + BODY.abdL / 2 + 0.03)).addScaledVector(this.u, 0.06 - rear * 0.04);
    b.spinneret.copy(b.abdomen).addScaledVector(b.abdFwd, -BODY.abdL / 2);
    // pedipalps: short feelers by the mouth, never still
    for (let s = 0; s < 2; s++) {
      const p = this.palps[s], side = s === 0 ? 1 : -1, tw = Math.sin(this.time * 7 + s * 2.1) * 0.02;
      p.base.copy(b.head).addScaledVector(b.side, side * 0.05).addScaledVector(b.fwd, 0.02).addScaledVector(b.up, -0.03);
      p.mid.copy(p.base).addScaledVector(b.fwd, 0.12 + tw).addScaledVector(b.side, side * 0.05).addScaledVector(b.up, 0.04 + reach * 0.05);
      p.tip.copy(p.mid).addScaledVector(b.fwd, 0.1).addScaledVector(b.up, -0.06 + tw);
    }
  }
}
