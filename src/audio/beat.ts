export interface BeatState {
  bpm: number;
  confidence: number;
  /** 0..1 position inside the current beat */
  beatPhase: number;
  /** 0..1 position inside the current 4-beat bar */
  barPhase: number;
  beatIndex: number;
  barIndex: number;
  beatHit: boolean;
  barHit: boolean;
  /** 16th-note tick crossed this frame */
  tickHit: boolean;
}

interface Onset {
  t: number;
  s: number;
}

/**
 * Tempo from an inter-onset-interval histogram (folded into [min, 2*min)),
 * phase from a beat clock nudged by onsets (a simple PLL).
 */
export class BeatTracker {
  bpm = 120;
  confidence = 0;
  private onsets: Onset[] = [];
  private phase = 0; // in beats
  private lastBeatInt = 0;
  private lastTickInt = 0;
  private lastT = 0;
  private lastEstimateT = -1;
  private pending = 0;
  private pendingCount = 0;
  private lock = 0;
  private downAcc = [0, 0, 0, 0];
  private taps: number[] = [];
  private manualUntil = -1;

  constructor(public minBpm = 80) {}

  addOnset(t: number, s: number, isKick: boolean) {
    this.onsets.push({ t, s });
    while (this.onsets.length && t - this.onsets[0].t > 8) this.onsets.shift();
    if (this.onsets.length > 96) this.onsets.shift();

    this.advance(t);
    const frac = this.phase - Math.round(this.phase);
    if (Math.abs(frac) < 0.18) {
      this.phase -= frac * 0.3 * Math.min(1, s + 0.3);
      this.lock = Math.min(8, this.lock + 1);
    } else {
      this.lock = Math.max(-4, this.lock - 1);
      if (this.lock < 0 && s > 0.35 && isKick && t > this.manualUntil) {
        this.phase = Math.round(this.phase); // snap this onset onto a beat
        this.lock = 0;
      }
    }
    if (isKick) {
      const pos = ((Math.round(this.phase) % 4) + 4) % 4;
      for (let i = 0; i < 4; i++) this.downAcc[i] *= 0.97;
      this.downAcc[pos] += s;
    }
  }

  tap(t: number) {
    this.taps = this.taps.filter((x) => t - x < 2.5);
    this.taps.push(t);
    if (this.taps.length >= 3) {
      const iv = (this.taps[this.taps.length - 1] - this.taps[0]) / (this.taps.length - 1);
      this.bpm = 60 / iv;
      this.advance(t);
      this.phase = Math.round(this.phase);
      this.confidence = 1;
      this.manualUntil = t + 8;
    }
  }

  /** Comb scoring: a tempo explains a pair when their interval is a whole number of beats. */
  estimate(): { bpm: number; conf: number } {
    const min = this.minBpm;
    const step = 0.5;
    const n = Math.round(min / step);
    const o = this.onsets;
    const dts: number[] = [];
    const ws: number[] = [];
    for (let i = 0; i < o.length; i++) {
      for (let j = i + 1; j < o.length; j++) {
        const dt = o[j].t - o[i].t;
        if (dt < 0.25) continue;
        if (dt > 3.0) break;
        dts.push(dt);
        ws.push(o[i].s * o[j].s);
      }
    }
    if (!dts.length) return { bpm: this.bpm, conf: 0 };
    const sig2 = 2 * 0.012 * 0.012; // onset jitter ~ one frame
    const scores = new Float32Array(n);
    let best = 0;
    let sum = 0;
    for (let b = 0; b < n; b++) {
      const T = 60 / (min + b * step);
      let s = 0;
      for (let p = 0; p < dts.length; p++) {
        const k = Math.max(1, Math.round(dts[p] / T));
        const e = dts[p] - k * T;
        s += (ws[p] * Math.exp(-(e * e) / sig2)) / Math.sqrt(k);
      }
      scores[b] = s;
      sum += s;
      if (s > scores[best]) best = b;
    }
    const l = scores[best - 1] ?? 0;
    const r = scores[best + 1] ?? 0;
    const den = l - 2 * scores[best] + r;
    const off = den !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / den)) : 0;
    const mean = sum / n;
    return { bpm: min + (best + off) * step, conf: (scores[best] - mean) / (scores[best] + 1e-9) };
  }

  private advance(t: number) {
    const dt = Math.max(0, t - this.lastT);
    this.lastT = t;
    this.phase += (dt * this.bpm) / 60;
  }

  update(t: number): BeatState {
    if (t - this.lastEstimateT > 0.5 && t > this.manualUntil) {
      this.lastEstimateT = t;
      const { bpm, conf } = this.estimate();
      this.confidence = this.confidence * 0.6 + Math.min(1, conf) * 0.4;
      if (conf > 0.15) {
        if (Math.abs(bpm - this.bpm) < 3) {
          this.bpm += (bpm - this.bpm) * 0.35;
          this.pendingCount = 0;
        } else if (Math.abs(bpm - this.pending) < 2) {
          if (++this.pendingCount >= 3) {
            this.bpm = bpm;
            this.pendingCount = 0;
          }
        } else {
          this.pending = bpm;
          this.pendingCount = 1;
        }
      }
    }
    this.advance(t);

    const bi = Math.floor(this.phase);
    const beatHit = bi > this.lastBeatInt;
    if (beatHit) this.lastBeatInt = bi;
    const ti = Math.floor(this.phase * 4);
    const tickHit = ti > this.lastTickInt;
    if (tickHit) this.lastTickInt = ti;

    let off = 0;
    for (let i = 1; i < 4; i++) if (this.downAcc[i] > this.downAcc[off]) off = i;
    const inBar = (((this.lastBeatInt - off) % 4) + 4) % 4;
    const frac = this.phase - Math.floor(this.phase);
    return {
      bpm: this.bpm,
      confidence: this.confidence,
      beatPhase: frac,
      barPhase: (inBar + frac) / 4,
      beatIndex: this.lastBeatInt,
      barIndex: Math.floor((this.lastBeatInt - off) / 4),
      beatHit,
      barHit: beatHit && inBar === 0,
      tickHit,
    };
  }
}
