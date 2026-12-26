import { Ema, clamp } from '../util/math';

export type MusicState = 'calm' | 'build' | 'drop' | 'breakdown';

export interface DropInput {
  bassDb: number;
  highDb: number;
  levelDb: number;
  onset: boolean;
}

export interface DropState {
  state: MusicState;
  buildup: number;
  dropHit: boolean;
}

/**
 * Build-up = bass pulled out while highs / onset density rise.
 * Drop = strong low end returning after a build-up or long breakdown.
 * Works on raw dB so the per-band AGC cannot hide the contrast.
 */
export class DropDetector {
  state: MusicState = 'calm';
  buildup = 0;
  private bassFast = new Ema(0.12, -60);
  private bassMid = new Ema(2.5, -60);
  private bassSlow = new Ema(12, -40);
  private lvlFast = new Ema(0.5, -40);
  private lvlSlow = new Ema(10, -40);
  private highFast = new Ema(0.8, -60);
  private highSlow = new Ema(6, -60);
  private onsetTimes: number[] = [];
  private rateLong = new Ema(8, 0);
  private lowBassTime = 0;
  private lastDrop = -100;
  private stateTime = 0;

  update(t: number, dt: number, f: DropInput): DropState {
    const bf = this.bassFast.update(f.bassDb, dt);
    const bm = this.bassMid.update(f.bassDb, dt);
    const absent = bf < this.bassSlow.value - 12;
    if (!absent) this.bassSlow.update(f.bassDb, dt); // remember "normal" bass while it is gone
    const lf = this.lvlFast.update(f.levelDb, dt);
    const ls = this.lvlSlow.update(f.levelDb, dt);
    const hf = this.highFast.update(f.highDb, dt);
    const hs = this.highSlow.update(f.highDb, dt);

    if (f.onset) this.onsetTimes.push(t);
    while (this.onsetTimes.length && t - this.onsetTimes[0] > 2) this.onsetTimes.shift();
    const rate = this.onsetTimes.length / 2;
    const rateLong = this.rateLong.update(rate, dt);

    this.lowBassTime = absent ? this.lowBassTime + dt : Math.max(0, this.lowBassTime - dt * 3);
    const rising = hf > hs + 1.5 || rate > rateLong * 1.25 + 0.5;

    if (absent && this.lowBassTime > 1) this.buildup += (dt / 6) * (rising ? 1.6 : 0.5);
    else if (!absent) this.buildup -= dt / 1.5;
    this.buildup = clamp(this.buildup);

    let dropHit = false;
    const primed = this.buildup > 0.3 || this.lowBassTime > 3;
    // relative to remembered normal bass, not absolute dB: input gain must not decide whether a drop is seen
    if (primed && !absent && bf > bm + 6 && bf > this.bassSlow.value - 6 && t - this.lastDrop > 8) {
      dropHit = true;
      this.lastDrop = t;
      this.buildup = 0;
      this.lowBassTime = 0;
      this.setState('drop');
    }

    this.stateTime += dt;
    if (!dropHit) {
      if (this.buildup > 0.25) this.setState('build');
      else if (absent && this.lowBassTime > 2 && lf < ls - 4 && !rising) this.setState('breakdown');
      else if (this.state === 'drop' && this.stateTime < 16) {
        /* hold the drop section */
      } else if (!absent || this.lowBassTime < 2) this.setState('calm');
    }
    return { state: this.state, buildup: this.buildup, dropHit };
  }

  private setState(s: MusicState) {
    if (s !== this.state) {
      this.state = s;
      this.stateTime = 0;
    }
  }
}
