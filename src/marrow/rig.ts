import * as THREE from 'three';
import type { BoneKind } from './bones';

export interface Bone {
  kind: BoneKind;
  node: THREE.Object3D;
  /** path length from the heart through the body: when a heartbeat's light arrives */
  far: number;
}

/** joint angles in radians; L is the dancer's left (+x). arm = [raise forward, raise sideways], bends are positive */
export interface Pose {
  drop: number; lean: number; tilt: number; turn: number; twist: number; nod: number; look: number;
  armL: [number, number]; elbL: number; armR: [number, number]; elbR: number;
  legL: [number, number]; kneeL: number; legR: [number, number]; kneeR: number;
}

const P = (o: Partial<Pose>): Pose => ({
  drop: 0, lean: 0, tilt: 0, turn: 0, twist: 0, nod: 0, look: 0,
  armL: [0, 0.15], elbL: 0.3, armR: [0, 0.15], elbR: 0.3, legL: [0, 0.08], kneeL: 0.05, legR: [0, 0.08], kneeR: 0.05, ...o,
});

/** one pose per beat; every second pass is danced mirrored */
export const MOVES: Pose[] = [
  P({ tilt: 0.18, twist: 0.3, armL: [0.2, 2.6], elbL: 0.4, armR: [0.3, 0.7], elbR: 1.9, legL: [0.5, 0.25], kneeL: 1.0, legR: [0.1, 0.2], kneeR: 0.3 }),
  P({ tilt: -0.2, twist: -0.4, armL: [1.2, 0.4], elbL: 1.8, armR: [1.3, 0.3], elbR: 1.7, legL: [0.1, 0.3], kneeL: 0.3, legR: [1.3, 0.3], kneeR: 1.7 }),
  P({ lean: 0.35, nod: 0.3, armL: [-0.5, 1.2], elbL: 1.6, armR: [-0.5, 1.2], elbR: 1.6, legL: [0.8, 0.5], kneeL: 1.4, legR: [0.8, 0.5], kneeR: 1.4 }),
  P({ lean: -0.25, nod: -0.3, armL: [0.2, 2.4], elbL: 0.6, armR: [0.2, 2.4], elbR: 0.6, legL: [0.0, 0.35], kneeL: 0.2, legR: [0.0, 0.35], kneeR: 0.2 }),
  P({ turn: 0.6, twist: 0.5, tilt: 0.1, armL: [0, 1.57], elbL: 0.05, armR: [0, 1.57], elbR: 1.6, legL: [0.3, 0.55], kneeL: 0.4, legR: [0.2, 0.15], kneeR: 0.7 }),
  P({ turn: -0.5, tilt: -0.3, look: 0.6, armL: [0.1, 1.2], elbL: 2.0, armR: [0.1, 2.9], elbR: 0.1, legL: [0.1, 0.1], kneeL: 0.2, legR: [0.4, 0.6], kneeR: 0.9 }),
  P({ lean: 0.15, twist: -0.6, armL: [1.5, 0.1], elbL: 0.1, armR: [-0.9, 0.2], elbR: 1.2, legL: [-0.4, 0.1], kneeL: 0.8, legR: [0.7, 0.1], kneeR: 0.6 }),
  P({ tilt: 0.3, nod: 0.2, look: -0.5, armL: [0.3, 1.7], elbL: 1.57, armR: [-0.2, 0.8], elbR: 1.5, legL: [1.5, 0.2], kneeL: 1.6, legR: [0.05, 0.1], kneeR: 0.25 }),
];
/** breakdown: folded around the heart */
export const FOLD = P({ lean: 0.95, nod: 0.45, armL: [0.9, -0.1], elbL: 2.1, armR: [0.9, -0.1], elbR: 2.1, legL: [1.3, 0.1], kneeL: 2.0, legR: [1.3, 0.1], kneeR: 2.0 });
/** build-up: chest thrown open, arms spreading */
export const OPEN = P({ lean: -0.4, nod: -0.5, armL: [-0.3, 1.7], elbL: 0.15, armR: [-0.3, 1.7], elbR: 0.15, legL: [0.1, 0.3], kneeL: 0.25, legR: [0.1, 0.3], kneeR: 0.25 });

export function mirror(p: Pose): Pose {
  return { ...p, tilt: -p.tilt, turn: -p.turn, twist: -p.twist, look: -p.look, armL: p.armR, elbL: p.elbR, armR: p.armL, elbR: p.elbL, legL: p.legR, kneeL: p.kneeR, legR: p.legL, kneeR: p.kneeL };
}

const flat = (p: Pose) => [p.drop, p.lean, p.tilt, p.turn, p.twist, p.nod, p.look, ...p.armL, p.elbL, ...p.armR, p.elbR, ...p.legL, p.kneeL, ...p.legR, p.kneeR];
const SPINE = 17; // 5 lumbar + 12 thoracic
const HIP_Y = 1.86;

/** A skeleton about 3.4 units tall standing on y = 0. Joints are springs, so every pose lands with a snap and a wobble. */
export class Rig {
  readonly root = new THREE.Group();
  readonly bones: Bone[] = [];
  readonly heart = new THREE.Object3D();
  readonly head = new THREE.Object3D();
  private q = flat(P({}));
  private v = new Array(this.q.length).fill(0) as number[];
  private hips = new THREE.Object3D();
  private spine: THREE.Object3D[] = [];
  private neck: THREE.Object3D[] = [];
  private jawN = new THREE.Object3D();
  private ribs: { n: THREE.Object3D; s: number; w: number }[] = [];
  private arms: { sh: THREE.Object3D; el: THREE.Object3D; fingers: THREE.Object3D[]; s: number }[] = [];
  private legs: { hip: THREE.Object3D; knee: THREE.Object3D; foot: THREE.Object3D; toe: THREE.Object3D; s: number }[] = [];
  /** 0..1 how far the rib cage stands open */
  cage = 0;
  jaw = 0;
  breath = 0;
  spread = 0;

  constructor() {
    this.root.add(this.hips);
    this.add(this.hips, 'pelvis', 0.55, [0, 0, 0], [0.42, 0.42, 0.42]);
    let at: THREE.Object3D = this.hips;
    for (let i = 0; i < SPINE; i++) {
      const n = new THREE.Object3D();
      n.position.set(0, i === 0 ? 0.12 : 0.079, i === 0 ? -0.13 : 0);
      at.add(n);
      this.spine.push(n);
      const w = 0.125 - i * 0.0028;
      this.add(n, 'vertebra', Math.abs(i - 12) * 0.079 + 0.12, [0, 0, 0], [w, 0.085, w]);
      if (i >= 5) {
        const k = 16 - i; // 0 = top rib
        const w2 = 0.21 + 0.27 * Math.sin(Math.min(1, (k + 1.2) / 9) * Math.PI * 0.62), len = k > 9 ? 0.55 : 1;
        for (const s of [1, -1]) {
          const r = new THREE.Object3D();
          r.position.set(0, 0, 0.02);
          n.add(r);
          this.ribs.push({ n: r, s, w: w2 });
          this.add(r, 'rib', 0.25 + Math.abs(k - 4) * 0.06, [0, 0, 0.2], [w2 * s * (k > 9 ? 0.85 : 1), 0.34 * len, w2 * 0.92]);
        }
      }
      at = n;
    }
    const chest = this.spine[13];
    this.heart.position.set(0.055, -0.06, 0.2);
    chest.add(this.heart);
    this.add(this.heart, 'heart', 0, [0, 0, 0], [0.135, 0.16, 0.12]);
    this.add(chest, 'plate', 0.2, [0, -0.04, 0.42], [0.045, 0.27, 0.018]);
    this.add(this.spine[9], 'flesh', 0.3, [0, 0.12, 0.12], [0.36, 0.42, 0.24]);
    this.add(this.hips, 'flesh', 0.6, [0, 0.0, 0], [0.3, 0.18, 0.2]);

    const top = this.spine[SPINE - 1];
    at = top;
    for (let i = 0; i < 6; i++) {
      const n = new THREE.Object3D();
      n.position.set(0, i ? 0.062 : 0.08, i ? 0.006 : 0);
      at.add(n);
      this.neck.push(n);
      this.add(n, 'vertebra', 0.45 + i * 0.06, [0, 0, 0], [0.068, 0.066, 0.068]);
      at = n;
    }
    this.head.position.set(0, 0.25, 0.06);
    at.add(this.head);
    this.add(this.head, 'skull', 0.95, [0, 0, 0], [0.33, 0.33, 0.33]);
    this.jawN.position.set(0, -0.05, 0.0);
    this.head.add(this.jawN);
    this.add(this.jawN, 'jaw', 1.05, [0, 0, 0], [0.33, 0.33, 0.33]);
    this.add(this.head, 'flesh', 0.9, [0, 0.0, 0.02], [0.25, 0.17, 0.28]);

    for (const s of [1, -1]) {
      const sh = new THREE.Object3D(), el = new THREE.Object3D(), wr = new THREE.Object3D();
      sh.position.set(0.4 * s, -0.02, 0.02);
      top.add(sh);
      this.between(top, [0.03 * s, -0.04, 0.3], [0.4 * s, 0.04, 0.04], 0.4, 0.3);
      this.add(top, 'plate', 0.5, [0.27 * s, -0.2, -0.13], [0.12, 0.2, 0.018], [0.15, 0.25 * s, 0.25 * s]);
      this.add(sh, 'long', 0.6, [0, 0, 0], [0.5, 0.62, 0.5]);
      this.add(sh, 'flesh', 0.6, [0, -0.3, 0], [0.095, 0.25, 0.095]);
      el.position.y = -0.63;
      sh.add(el);
      this.add(el, 'long', 1.1, [0.035 * s, 0, 0], [0.34, 0.54, 0.34]);
      this.add(el, 'long', 1.1, [-0.035 * s, 0.02, -0.01], [0.3, 0.55, 0.3]);
      this.add(el, 'flesh', 1.1, [0, -0.26, 0], [0.075, 0.22, 0.075]);
      wr.position.y = -0.57;
      el.add(wr);
      const fingers: THREE.Object3D[] = [];
      for (let f = 0; f < 5; f++) {
        const thumb = f === 0, m = new THREE.Object3D();
        m.rotation.z = (thumb ? 0.75 : (2.5 - f) * 0.13) * s * -1;
        m.position.set((thumb ? -0.05 : (f - 2.5) * 0.024) * s, -0.02, 0.01);
        wr.add(m);
        this.add(m, 'long', 1.6, [0, 0, 0], [0.13, thumb ? 0.09 : 0.15, 0.13]);
        let p: THREE.Object3D = m, y = thumb ? -0.095 : -0.155;
        for (const len of thumb ? [0.08, 0.06] : [0.1, 0.07, 0.05]) {
          const k = new THREE.Object3D();
          k.position.y = y;
          p.add(k);
          fingers.push(k);
          this.add(k, 'long', 1.75 + (0.1 - len), [0, 0, 0], [0.105, len, 0.105]);
          y = -len - 0.006;
          p = k;
        }
      }
      this.arms.push({ sh, el, fingers, s });
    }
    for (const s of [1, -1]) {
      const hip = new THREE.Object3D(), knee = new THREE.Object3D(), foot = new THREE.Object3D(), toe = new THREE.Object3D();
      hip.position.set(0.22 * s, -0.1, 0.02);
      this.hips.add(hip);
      this.add(hip, 'long', 1.0, [0, 0, 0], [0.68, 0.86, 0.68]);
      this.add(hip, 'flesh', 1.0, [0, -0.38, 0], [0.145, 0.34, 0.145]);
      knee.position.y = -0.87;
      hip.add(knee);
      this.add(knee, 'plate', 1.7, [0, 0.0, 0.09], [0.05, 0.06, 0.03]);
      this.add(knee, 'long', 1.7, [0, -0.02, 0.01], [0.55, 0.76, 0.55]);
      this.add(knee, 'long', 1.7, [0.075 * s, -0.05, -0.02], [0.26, 0.72, 0.26]);
      this.add(knee, 'flesh', 1.7, [0, -0.34, -0.03], [0.105, 0.3, 0.115]);
      foot.position.y = -0.8;
      knee.add(foot);
      this.add(foot, 'plate', 2.4, [0, -0.03, -0.06], [0.05, 0.05, 0.09]);
      for (let f = 0; f < 5; f++) {
        this.add(foot, 'long', 2.5, [(f - 2) * 0.026, -0.01, 0.02], [0.15, 0.22, 0.15], [-1.28, 0, (f - 2) * 0.05]);
        this.add(foot, 'long', 2.75, [(f - 2) * 0.034, -0.075, 0.24], [0.11, f === 2 ? 0.1 : 0.085, 0.11], [-1.5, 0, (f - 2) * 0.05]);
      }
      toe.position.set(0, -0.09, 0.2);
      foot.add(toe);
      this.legs.push({ hip, knee, foot, toe, s });
    }
  }

  private add(parent: THREE.Object3D, kind: BoneKind, far: number, p: number[], s: number[], r: number[] = [0, 0, 0]) {
    const node = new THREE.Object3D();
    node.position.set(p[0], p[1], p[2]);
    node.scale.set(s[0], s[1], s[2]);
    node.rotation.set(r[0], r[1], r[2]);
    parent.add(node);
    this.bones.push({ kind, node, far });
    return node;
  }

  private between(parent: THREE.Object3D, a: number[], b: number[], far: number, thick: number) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = this.add(parent, 'long', far, a, [thick, d.length(), thick]);
    n.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize());
  }

  /** stiff: how hard the joints snap to the pose */
  update(goal: Pose, dt: number, stiff = 170) {
    const g = flat(goal), damp = 2 * Math.sqrt(stiff) * 0.55;
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let k = 0; k < n; k++)
      for (let i = 0; i < g.length; i++) {
        this.v[i] += ((g[i] - this.q[i]) * stiff - this.v[i] * damp) * h;
        this.q[i] += this.v[i] * h;
      }
    const [, lean, tilt, turn, twist, nod, look, aLf, aLs, eL, aRf, aRs, eR, lLf, lLs, kL, lRf, lRs, kR] = this.q;
    this.hips.rotation.set(lean * 0.25, turn, -tilt * 0.6);
    this.spine.forEach((s, i) => s.rotation.set((lean * 0.9 + 0.12 * Math.sin((i / SPINE) * Math.PI * 2)) / SPINE, twist / SPINE, (tilt * 1.6) / SPINE));
    this.neck.forEach((s) => s.rotation.set(nod / 6, look / 6, (-tilt * 0.7) / 6));
    this.jawN.rotation.x = 0.06 + this.jaw * 0.55;
    for (const r of this.ribs) {
      r.n.rotation.y = -r.s * this.cage * 0.95; // the cage swings open like shutters
      r.n.scale.setScalar(1 + this.breath * 0.07);
    }
    this.arms.forEach((a, i) => {
      const [f, side, e] = i === 0 ? [aLf, aLs, eL] : [aRf, aRs, eR];
      a.sh.rotation.set(-f, 0, side * a.s, 'ZXY');
      a.el.rotation.set(-e, 0, 0);
      for (const k of a.fingers) k.rotation.x = -(0.55 - this.spread * 0.55);
    });
    this.legs.forEach((l, i) => {
      const [f, side, k] = i === 0 ? [lLf, lLs, kL] : [lRf, lRs, kR];
      l.hip.rotation.set(-f, 0, side * l.s, 'ZXY');
      l.knee.rotation.x = k;
      l.foot.rotation.x = f - k; // soles stay level
    });
    // stand on whichever foot is lower
    this.hips.position.y = HIP_Y;
    this.root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    let low = Infinity;
    for (const l of this.legs) low = Math.min(low, v.setFromMatrixPosition(l.toe.matrixWorld).y, v.setFromMatrixPosition(l.foot.matrixWorld).y - 0.08);
    this.hips.position.y -= low;
    this.root.updateMatrixWorld(true);
  }
}
