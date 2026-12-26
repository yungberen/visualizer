/**
 * Human Fossils: motion leaves a trace that hardens into stone and stays after people leave.
 * CPU-side on purpose: the coverage cap and drop shatter need whole-field stats, no GPU readback.
 */
export const FOSSIL = {
  motion: 0.25, // mask change below this is noise, not motion
  gain: 0.08, // thickness added per update per unit of change
  lag: 3, // compare against the mask this many updates ago
  fresh: 2, // s: accent-coloured
  harden: 30, // s: grey stone; older cells survive a drop
  erode: 240, // s: then crumble away
  cap: 0.3, // max share of the frame covered
  capThick: 0.03, // a cell is visible (its rim is drawn) above this, so it counts toward the cap
  shatterDur: 0.5, // s
};

export class FossilField {
  w = 0;
  h = 0;
  thick = new Float32Array(0);
  age = new Float32Array(0);
  breaking = new Uint8Array(0);
  coverage = 0;
  /** -1 = idle, 0..1 = drop shatter in progress */
  shatterProgress = -1;
  private noise = new Float32Array(0);
  private hist: Float32Array[] = [];

  constructor(w: number, h: number) {
    this.resize(w, h);
  }

  /** camera change resets the field: trails in old coordinates would be wrong */
  private resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    const n = w * h;
    this.thick = new Float32Array(n);
    this.age = new Float32Array(n);
    this.breaking = new Uint8Array(n);
    this.noise = smoothNoise(w, h, 12);
    this.hist = [];
    this.coverage = 0;
    this.shatterProgress = -1;
  }

  deposit(mask: Float32Array, w: number, h: number) {
    if (w !== this.w || h !== this.h) this.resize(w, h);
    const { motion, gain, lag } = FOSSIL;
    const prev = this.hist.length === lag ? this.hist[0] : null;
    if (prev) {
      for (let i = 0; i < mask.length; i++) {
        const d = Math.abs(mask[i] - prev[i]);
        if (d <= motion) continue;
        this.thick[i] = Math.min(1, this.thick[i] + d * gain);
        this.age[i] = 0;
        this.breaking[i] = 0;
      }
    }
    const buf = this.hist.length === lag ? this.hist.shift()! : new Float32Array(mask.length);
    buf.set(mask);
    this.hist.push(buf);
  }

  /** call when fossils get hidden: the next deposit must not diff against a mask from minutes ago */
  pause() {
    this.hist.length = 0;
  }

  step(dt: number) {
    const { erode, cap, capThick, shatterDur } = FOSSIL;
    const { thick, age, noise } = this;
    const excess = this.coverage - cap;
    let maxAge = 0;
    if (excess > 0) for (let i = 0; i < thick.length; i++) if (thick[i] > 0 && age[i] > maxAge) maxAge = age[i];
    const capRate = excess > 0 ? (0.4 + excess * 4) * dt : 0;

    let shatterDone = false;
    let progress = this.shatterProgress;
    if (progress >= 0) {
      progress += dt / shatterDur;
      shatterDone = progress >= 1;
    }

    let covered = 0;
    for (let i = 0; i < thick.length; i++) {
      age[i] += dt;
      let t = thick[i];
      if (t <= 0) continue;
      const n = 0.5 + noise[i];
      if (age[i] > erode) t -= dt * 0.05 * n;
      if (capRate > 0) t -= capRate * n * (age[i] / (maxAge + dt)); // oldest first; +dt: ages were bumped after maxAge was read
      if (this.breaking[i] && (shatterDone || noise[i] < progress)) t = 0;
      t = Math.max(0, t);
      thick[i] = t;
      if (t > capThick) covered++;
    }
    this.coverage = covered / thick.length;

    if (shatterDone) {
      this.breaking.fill(0);
      this.shatterProgress = -1;
    } else this.shatterProgress = progress;
  }

  /** drop: young trails break apart, old fossil strata stay. Returns how many cells break. */
  shatter(): number {
    let count = 0;
    for (let i = 0; i < this.thick.length; i++) {
      if (this.thick[i] > 0.01 && this.age[i] < FOSSIL.harden) {
        this.breaking[i] = 1;
        count++;
      }
    }
    if (count > 0) this.shatterProgress = 0;
    return count;
  }

  /** R = thickness, G = age / erode (clamped), B = breaking, A = 0 */
  packRGBA(out: Float32Array) {
    const inv = 1 / FOSSIL.erode;
    for (let i = 0, j = 0; i < this.thick.length; i++, j += 4) {
      out[j] = this.thick[i];
      out[j + 1] = Math.min(1, this.age[i] * inv);
      out[j + 2] = this.breaking[i];
      out[j + 3] = 0;
    }
  }
}

const hash = (i: number) => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** value noise, 0..1, features ~`cell` wide: erosion eats patches, per-cell noise made speckle */
function smoothNoise(w: number, h: number, cell: number) {
  const gw = Math.ceil(w / cell) + 2;
  const out = new Float32Array(w * h);
  const fade = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) {
    const gy = Math.floor(y / cell), ty = fade((y % cell) / cell);
    for (let x = 0; x < w; x++) {
      const gx = Math.floor(x / cell), tx = fade((x % cell) / cell);
      const a = hash(gy * gw + gx), b = hash(gy * gw + gx + 1);
      const c = hash((gy + 1) * gw + gx), d = hash((gy + 1) * gw + gx + 1);
      out[y * w + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
  }
  return out;
}
