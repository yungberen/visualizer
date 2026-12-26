import { approach, clamp } from '../util/math';

/**
 * Adaptive gain in the dB domain: tracks a noise floor and a peak ceiling per band,
 * so the same music reads the same in a loud club and a quiet room.
 */
export class BandNormalizer {
  floor: number;
  ceil: number;
  constructor(public minRange = 24, init = -70) {
    this.floor = init;
    this.ceil = init + minRange;
  }
  update(db: number, dt: number): number {
    if (db < this.floor) this.floor = approach(this.floor, db, dt, 0.2);
    else this.floor += Math.min(db - this.floor, 1.5 * dt);
    if (db > this.ceil) this.ceil = approach(this.ceil, db, dt, 0.03);
    else this.ceil -= Math.min(this.ceil - db, 2.5 * dt);
    const range = Math.max(this.minRange, this.ceil - this.floor);
    return clamp((db - this.floor) / range);
  }
}

/** Spectral-flux onset picker with an adaptive (mean + k*std) threshold. */
export class OnsetDetector {
  private hist: number[] = [];
  private lastT = -10;
  constructor(
    public windowSize = 43,
    public k = 1.5,
    public refractory = 0.1,
    public minFlux = 0.02,
  ) {}
  /** Returns onset strength 0..1, or 0 when no onset this frame. */
  update(flux: number, t: number): number {
    const h = this.hist;
    let mean = 0;
    for (const v of h) mean += v;
    mean = h.length ? mean / h.length : 0;
    let varc = 0;
    for (const v of h) varc += (v - mean) * (v - mean);
    const std = h.length ? Math.sqrt(varc / h.length) : 0;
    h.push(flux);
    if (h.length > this.windowSize) h.shift();
    const thr = mean + this.k * std + this.minFlux;
    if (h.length < 8 || flux <= thr || t - this.lastT < this.refractory) return 0;
    this.lastT = t;
    return clamp((flux - thr) / (thr + 1e-6) + 0.25);
  }
}

/** Log-compressed positive spectral difference over [lo, hi) bins. */
export function spectralFlux(mag: Float32Array, prev: Float32Array, lo: number, hi: number): number {
  let sum = 0;
  for (let i = lo; i < hi; i++) {
    const d = mag[i] - prev[i];
    if (d > 0) sum += d;
  }
  return sum / Math.max(1, hi - lo);
}
