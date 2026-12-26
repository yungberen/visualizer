import { clamp } from '../util/math';

export const LINES = 5, GAP = 0.8, SLOT = 0.9, BAR = SLOT * 8, WAITING = 6, MAX_BIRDS = 240;

export interface Bird {
  seed: number;
  /** which wire; -1 = still waiting its turn in the air */
  line: number;
  x: number;
  /** when it touched down */
  born: number;
  /** when it left, or Infinity */
  off: number;
}

const FREQ = [2.1, 4.2, 6.6];

/** Five wires are a stave, the poles are bar lines, and every bird that lands is a note. */
export class Score {
  readonly birds: Bird[] = [];
  /** next in the queue first */
  readonly waiting: Bird[] = [];
  now = 0;
  /** the pen, in world units; poles stand at whole multiples of BAR */
  x = 0;
  sag = 0;
  /** three standing waves on each wire */
  readonly wave = new Float32Array(LINES * 3);
  private speed = new Float32Array(LINES * 3);
  private mean = new Float32Array(LINES).fill(0.2);
  private slot = 0;
  private seeds = 0;

  constructor() {
    for (let i = 0; i < WAITING; i++) this.waiting.push(this.hatch());
  }

  private hatch = (): Bird => ({ seed: (this.seeds++ * 0.61803) % 1, line: -1, x: 0, born: 0, off: Infinity });

  /** height of a wire: hangs between the poles and shakes */
  wireY(line: number, x: number) {
    const f = x / BAR - Math.floor(x / BAR), w = line * 3;
    let y = line * GAP - (0.16 + this.sag) * 4 * f * (1 - f);
    for (let m = 0; m < 3; m++) y += this.wave[w + m] * Math.sin(Math.PI * (m + 1) * f);
    return y;
  }

  pluck(line: number, force: number) {
    for (let m = 0; m < 3; m++) this.speed[line * 3 + m] -= force * [1, 0.7, 0.5][m] * FREQ[m];
  }

  /**
   * @param bands loudness of five parts of the spectrum, low to high
   * @param dense notes on every quarter of a beat and bigger chords
   */
  step(dt: number, bpm: number, bands: ArrayLike<number>, barHit: boolean, dense: boolean) {
    this.now += dt;
    // the pen runs a little faster or slower until the poles stand on the bar lines
    const off = barHit ? Math.round(this.x / BAR) * BAR - this.x : 0;
    this.drift += (off - this.drift) * (barHit ? 1 : 0);
    const fix = clamp(this.drift * 1.5, -0.8, 0.8) * dt;
    this.drift -= fix;
    this.x += (bpm / 60) * SLOT * 2 * dt + fix;
    for (let i = 0; i < this.wave.length; i++) {
      const w = FREQ[i % 3] * Math.PI * 2;
      this.speed[i] += (-w * w * this.wave[i] - (i % 3 + 1.6) * this.speed[i]) * dt;
      this.wave[i] += this.speed[i] * dt;
    }
    const grid = dense ? SLOT / 2 : SLOT, slot = Math.floor(this.x / grid);
    if (slot !== this.slot) this.write(slot * grid, bands, dense);
    this.slot = slot;
    for (let i = 0; i < LINES; i++) this.mean[i] += (bands[i] - this.mean[i]) * (1 - Math.exp(-dt / 1.5));
    while (this.birds.length && (this.birds[0].x < this.x - 34 || this.birds.length > MAX_BIRDS - WAITING)) this.birds.shift();
  }
  private drift = 0;

  /** the bands that are louder than they usually are become notes */
  private write(x: number, bands: ArrayLike<number>, dense: boolean) {
    // nobody sits on a pole
    if (Math.abs(x / BAR - Math.round(x / BAR)) < 0.01) x += SLOT * 0.3;
    const loud = Array.from({ length: LINES }, (_, i) => ({ i, v: bands[i] / (this.mean[i] + 0.08) })).filter((b) => bands[b.i] > 0.12 && b.v > (dense ? 0.75 : 1.15)).sort((a, b) => b.v - a.v);
    for (const { i } of loud.slice(0, dense ? 3 : 2)) {
      const b = this.waiting.shift()!;
      Object.assign(b, { line: i, x, born: this.now });
      this.birds.push(b);
      this.waiting.push(this.hatch());
      this.pluck(i, 0.16);
    }
  }

  /** everybody off */
  scatter() {
    for (const b of this.birds) if (b.off === Infinity) b.off = this.now + Math.abs(b.x - this.x) * 0.018 + b.seed * 0.12;
    for (let i = 0; i < LINES; i++) this.pluck(i, -1.1);
  }
}
