/** Height and radius of each tier at rest, from the plate up */
export const TIERS = [
  { h: 1.05, r: 1.62 },
  { h: 0.85, r: 1.36 },
  { h: 0.95, r: 1.1 },
  { h: 0.7, r: 0.86 },
  { h: 0.75, r: 0.62 },
] as const;
const STEP = 1 / 240, GRAVITY = 15;

/** One tier: springs for lean, twist and squash, and a height above where it belongs. */
export interface Tier { x: number; z: number; vx: number; vz: number; twist: number; vt: number; squash: number; vs: number; lift: number; vy: number }

/** A stack of jelly. Every tier rides on the one below, and all of them fall apart in the air. */
export class Tower {
  readonly tiers: Tier[] = TIERS.map(() => ({ x: 0, z: 0, vx: 0, vz: 0, twist: 0, vt: 0, squash: 0, vs: 0, lift: 0, vy: 0 }));
  /** the cherry: height above the top tier */
  cherry = 0;
  /** tiers that hit the one below in this update */
  landed = 0;
  private cv = 0;
  private acc = 0;

  /** crouch: 0..1 how far it is pressed down on purpose */
  update(dt: number, crouch: number) {
    this.landed = 0;
    this.acc = Math.min(this.acc + dt, 0.06);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.step(crouch);
    }
  }

  /** a push from below: everybody is squeezed, the light ones on top more */
  kick(v: number) {
    this.tiers.forEach((t, i) => (t.vs -= v * (2.2 + i * 0.5)));
    if (this.cherry <= 0.001) this.cv = v * 2.6;
  }

  /** a slap from the side, felt most at the top */
  slap(x: number, z: number, twist: number) {
    this.tiers.forEach((t, i) => {
      t.vx += x * (0.5 + i * 0.35);
      t.vz += z * (0.5 + i * 0.35);
      t.vt += twist * (0.6 + i * 0.3);
    });
  }

  /** up in the air, the top ones faster, so they come down one after the other */
  jump(v = 7) {
    this.tiers.forEach((t, i) => {
      t.vy = v * (0.72 + i * 0.17);
      t.vs = 7;
      t.vt += (i % 2 ? 1 : -1) * (3 + i);
    });
    this.cv = v * 1.7;
  }

  get flying() {
    return this.tiers.some((t) => t.lift > 0.02);
  }

  private step(crouch: number) {
    const T = this.tiers;
    for (let i = 0; i < T.length; i++) {
      const t = T[i], below = T[i - 1], above = T[i + 1], air = t.lift > 0.001;
      const bx = below ? below.x : 0, bz = below ? below.z : 0, soft = 150 - i * 12, up = above && above.lift < 0.001;
      const ax = air ? -t.x * 25 : (bx * 1.0 - t.x) * soft + (up ? (above.x - t.x) * 60 : 0), az = air ? -t.z * 25 : (bz * 1.0 - t.z) * soft + (up ? (above.z - t.z) * 60 : 0);
      t.vx += (ax - t.vx * 2.6) * STEP;
      t.vz += (az - t.vz * 2.6) * STEP;
      t.vt += ((below ? below.twist * 0.6 : 0) - t.twist) * (air ? 30 : 120) * STEP - t.vt * 2.2 * STEP;
      t.vs += ((-0.36 * crouch - t.squash) * (210 + i * 25) - t.vs * 4.2) * STEP;
      t.x += t.vx * STEP;
      t.z += t.vz * STEP;
      t.twist += t.vt * STEP;
      t.squash = Math.max(-0.55, Math.min(0.6, t.squash + t.vs * STEP));
      if (air || t.vy > 0) {
        t.vy -= GRAVITY * STEP;
        t.lift += t.vy * STEP;
        // a tier cannot fall through the one below it
        const floor = below ? below.lift : 0;
        if (t.lift <= floor && t.vy < (below ? below.vy : 0)) {
          t.lift = floor;
          if (floor <= 0.001) {
            this.landed++;
            t.vs += t.vy * 1.25;
            // what is underneath feels it too
            for (let k = i - 1; k >= 0; k--) T[k].vs += t.vy * 0.45;
            t.lift = 0;
            t.vy = 0;
          } else t.vy = below.vy;
        }
      }
    }
    this.cv -= GRAVITY * STEP;
    this.cherry += this.cv * STEP;
    if (this.cherry <= 0) {
      this.cherry = 0;
      if (this.cv < -1.2) {
        T[T.length - 1].vs += this.cv * 0.3;
        this.cv *= -0.3;
      } else this.cv = 0;
    }
  }

  /** height of the foot of each tier, and of the top of the tower */
  feet() {
    const out: number[] = [];
    let y = 0;
    this.tiers.forEach((t, i) => {
      out.push(y + t.lift);
      y += TIERS[i].h * (1 + t.squash);
    });
    const top = this.tiers[TIERS.length - 1];
    out.push(y + top.lift);
    return out;
  }
}
