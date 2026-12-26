export const BODY = 13, ARM = 6, NODES = BODY + ARM * 2;
export const SEG = 0.5, ARM_SEG = 0.36, SHOULDER = 9;
const STEP = 1 / 120, DELAY = 64;

/**
 * One inflatable tube man. Every joint has two angles that spring straight only as far as there is air at that height;
 * the shape is rebuilt from the fan up, so it can fold and whip but never tear.
 */
export class TubeMan {
  /** xyz per node: body from the fan up, then left arm, then right arm */
  readonly p = new Float32Array(NODES * 3);
  /** which way the printed front looks at each node */
  readonly front = new Float32Array(NODES * 3);
  /** air pressure at each node, 0..1 */
  readonly air = new Float32Array(NODES);
  private dir = new Float32Array(NODES * 3);
  private side = new Float32Array(NODES * 3);
  /** joint angles (forward, sideways), their speeds and accelerations */
  private a = new Float32Array(NODES * 2);
  private w = new Float32Array(NODES * 2);
  private c = new Float32Array(NODES * 2);
  private pulse = new Float32Array(DELAY);
  private head = 0;
  private acc = 0;
  private t: number;

  constructor(private seed: number) {
    this.t = seed * 17.3;
    this.shape();
  }

  get top() {
    return this.p[(BODY - 1) * 3 + 1];
  }

  /** `blow` = fan pressure now; it needs time to climb the tube. `wild` = how much the air tumbles. */
  update(blow: number, wild: number, dt: number) {
    this.acc = Math.min(this.acc + dt, 0.05);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.step(blow, wild);
      this.shape();
    }
  }

  private step(blow: number, wild: number) {
    this.t += STEP;
    this.head = (this.head + 1) % DELAY;
    this.pulse[this.head] = blow;
    const { a, w, c, air, front, side } = this, t = this.t, s = this.seed;
    for (let i = 1; i < NODES; i++) {
      const arm = i >= BODY, k = arm ? (i - BODY) % ARM : i, far = arm ? SHOULDER + k + 1 : k, prev = arm && k === 0 ? SHOULDER : i - 1;
      const late = this.pulse[(this.head - Math.min(DELAY - 1, Math.round(far * 1.9)) + DELAY) % DELAY];
      air[i] += (late - air[i]) * 0.2;
      const soft = 1 - air[i], hold = 26 + 620 * air[i] * air[i], tip = k / (arm ? ARM : BODY);
      for (let e = 0; e < 2; e++) {
        const j = i * 2 + e, q = prev * 2 + e, axis = e ? side : front;
        const tumble = wild * (0.25 + soft) * (30 + 90 * tip) * (Math.sin(t * (4.7 + e) + s * (9 - e * 4) + i * 0.55) + Math.sin(t * (9.1 - e) + s * 5 - i * 0.9));
        // soft tube: its own weight folds it over; and the end lags behind whatever swings it
        const next = -hold * a[j] - (5 + 9 * air[i]) * w[j] + tumble - 46 * soft * axis[i * 3 + 1] - 0.45 * c[q];
        c[j] = Math.max(-900, Math.min(900, next));
        w[j] += c[j] * STEP;
        a[j] += w[j] * STEP;
        const lim = arm ? 1.0 : 0.85;
        if (Math.abs(a[j]) > lim) {
          a[j] = Math.sign(a[j]) * lim;
          w[j] *= -0.2;
        }
      }
    }
  }

  private shape() {
    const { p, dir, front, side, a } = this;
    dir.set([0, 1, 0]);
    front.set([0, 0, 1]);
    side.set([1, 0, 0]);
    for (let i = 1; i < NODES; i++) {
      const arm = i >= BODY, k = arm ? (i - BODY) % ARM : i, prev = arm && k === 0 ? SHOULDER : i - 1, q = prev * 3, o = i * 3;
      let D = [dir[q], dir[q + 1], dir[q + 2]], F = [front[q], front[q + 1], front[q + 2]], S = [side[q], side[q + 1], side[q + 2]];
      const turn = (X: number[], Y: number[], an: number) => {
        const cs = Math.cos(an), sn = Math.sin(an);
        return [X.map((x, n) => x * cs + Y[n] * sn), Y.map((y, n) => y * cs - X[n] * sn)];
      };
      if (arm && k === 0) [D, S] = turn(D, S, i < BODY + ARM ? -1.05 : 1.05); // the arm leaves the shoulder sideways
      [D, F] = turn(D, F, a[i * 2]);
      [D, S] = turn(D, S, a[i * 2 + 1]);
      dir.set(D, o);
      front.set(F, o);
      side.set(S, o);
      const len = arm ? ARM_SEG : SEG;
      for (let n = 0; n < 3; n++) p[o + n] = p[q + n] + D[n] * len;
      p[o + 1] = Math.max(p[o + 1], arm ? 0.14 : 0.36);
    }
  }
}
