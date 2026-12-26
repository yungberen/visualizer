import * as THREE from 'three';

export const GAIT = { trigger: 0.42, stepTime: 0.11, lift: 0.14, lead: 1.3, snap: 1.5 };
/** Tetrapod: diagonal legs step together. 0..3 = L1..L4, 4..7 = R1..R4. */
export const GROUP_A = [0, 5, 2, 7];
export const GROUP_B = [4, 1, 6, 3];

const tmp = new THREE.Vector3();

/** Foot placement: planted feet stay put, a group steps together along an arc. */
export class Gait {
  readonly feet: THREE.Vector3[];
  /** 0 = planted, (0,1] = step phase. */
  readonly swing: number[];
  private from: THREE.Vector3[];
  private dest: THREE.Vector3[];
  private lifted: boolean[];

  constructor(n = 8) {
    this.feet = Array.from({ length: n }, () => new THREE.Vector3());
    this.from = Array.from({ length: n }, () => new THREE.Vector3());
    this.dest = Array.from({ length: n }, () => new THREE.Vector3());
    this.swing = new Array(n).fill(0);
    this.lifted = new Array(n).fill(false);
  }

  reset(targets: THREE.Vector3[]) {
    for (let i = 0; i < this.feet.length; i++) {
      this.feet[i].copy(targets[i]);
      this.swing[i] = 0;
      this.lifted[i] = false;
    }
  }

  update(targets: THREE.Vector3[], velocity: THREE.Vector3, up: THREE.Vector3, dt: number, lift?: number[]) {
    const n = this.feet.length;
    for (let i = 0; i < n; i++) {
      if (!this.lifted[i] && this.feet[i].distanceTo(targets[i]) > GAIT.snap) {
        this.reset(targets);
        break;
      }
    }

    // lifted legs (twitch / threat) hang above the target; on release they land as a swing
    for (let i = 0; i < n; i++) {
      const l = lift?.[i] ?? 0;
      if (l > 0) {
        this.lifted[i] = true;
        this.swing[i] = 0;
        this.feet[i].copy(targets[i]).addScaledVector(up, l * 0.6);
      } else if (this.lifted[i]) {
        this.lifted[i] = false;
        this.beginSwing(i, targets[i], velocity);
      }
    }

    this.tryStart(GROUP_A, GROUP_B, targets, velocity);
    this.tryStart(GROUP_B, GROUP_A, targets, velocity);
    const left = this.advance(dt, up);
    // a group that lands mid-frame hands the unused time to the other one, so long frames don't open gaps
    if (left > 0) {
      this.tryStart(GROUP_A, GROUP_B, targets, velocity);
      this.tryStart(GROUP_B, GROUP_A, targets, velocity);
      this.advance(left, up);
    }
  }

  /** Progress every swing by dt; returns the largest unused time of a swing that landed. */
  private advance(dt: number, up: THREE.Vector3) {
    let left = 0;
    for (let i = 0; i < this.feet.length; i++) {
      if (this.swing[i] <= 0) continue;
      const p = this.swing[i] + dt / GAIT.stepTime;
      if (p >= 1) {
        this.feet[i].copy(this.dest[i]);
        this.swing[i] = 0;
        left = Math.max(left, (p - 1) * GAIT.stepTime);
      } else {
        this.swing[i] = p;
        this.feet[i].lerpVectors(this.from[i], this.dest[i], p).addScaledVector(up, GAIT.lift * Math.sin(Math.PI * p));
      }
    }
    return left;
  }

  private beginSwing(i: number, target: THREE.Vector3, velocity: THREE.Vector3) {
    this.from[i].copy(this.feet[i]);
    this.dest[i].copy(target).addScaledVector(velocity, GAIT.stepTime * GAIT.lead);
    this.swing[i] = 1e-6;
  }

  private tryStart(group: number[], other: number[], targets: THREE.Vector3[], velocity: THREE.Vector3) {
    if (other.some((i) => this.swing[i] > 0) || group.some((i) => this.swing[i] > 0)) return;
    const far = group.some((i) => !this.lifted[i] && tmp.subVectors(this.feet[i], targets[i]).length() > GAIT.trigger);
    if (!far) return;
    for (const i of group) if (!this.lifted[i]) this.beginSwing(i, targets[i], velocity);
  }
}
