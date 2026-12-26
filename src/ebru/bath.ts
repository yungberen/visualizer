import type { AudioFeatures } from '../audio/audioEngine';

/** what can happen to ink that floats: a drop pushes everything aside, the tools pull it along */
export const KIND = { drop: 0, comb: 1, swirl: 2, needle: 3 } as const;
/**
 * One stroke, as the shader wants it. a = kind, x, y, size (radius, or gap between the teeth);
 * b = direction x, y, how far, and the ink of a drop or the width of a tool.
 */
export interface Stroke { a: [number, number, number, number]; b: [number, number, number, number]; full: number; age: number; time: number }
export const MAX_STROKES = 64;
/** the classic steps of the craft, in their order */
export const STYLES = ['BATTAL', 'GELGIT', 'TARAK', 'NEST', 'TULIP'] as const;
export const INKS = 6;

export class Bath {
  strokes: Stroke[] = [];
  style = 0;
  /** bars since the style changed */
  bars = 0;
  /** the last big drops, for rings on the water: x, y, age */
  rings = [0, 1, 2, 3].map(() => [0, 0, 9]);
  tool: Stroke | null = null;
  private n = 0;
  private side = 1;
  private hold = 0;

  constructor() {
    // somebody has been here before the music
    for (let i = 0; i < 26; i++) {
      const [x, y] = this.spot(1.15);
      this.drop(x, y, i % 3 ? 0.24 : 0.1, i);
    }
    for (const d of [-1, 1]) this.add(KIND.comb, 0, 0, 0.9, d, 0, 0.35, 0.16, 0.4);
    for (const s of this.strokes) this.settle(s, 1);
  }
  private settle(s: Stroke, k: number) {
    s.age = Math.max(s.age, k === 1 ? s.time : 0);
    if (s.a[0] === KIND.drop) s.a[3] = s.full * Math.sqrt(k);
    else s.b[2] = s.full * k;
  }

  private add(kind: number, x: number, y: number, size: number, dx: number, dy: number, full: number, last: number, time: number) {
    const s: Stroke = { a: [kind, x, y, kind === KIND.drop ? 0 : size], b: [dx, dy, 0, last], full: kind === KIND.drop ? size : full, age: 0, time };
    // when the hand is faster than the water the oldest strokes have to be baked first
    if (this.strokes.length < MAX_STROKES) this.strokes.push(s);
    return s;
  }
  drop(x: number, y: number, r: number, ink: number) {
    return this.add(KIND.drop, x, y, r, 0, 0, 0, ink % INKS, 0.32);
  }
  private spot(spread = 1): [number, number] {
    // spreads evenly without a visible grid
    this.n++;
    return [(((this.n * 0.7549) % 1) - 0.5) * 3.3 * spread, (((this.n * 0.5698) % 1) - 0.5) * 2.2 * spread];
  }
  /** a tulip in the old way: a drop, then the needle pulls three points up and one down */
  private tulip(x: number, y: number, s: number, ink: number) {
    this.drop(x, y - 0.5 * s, 0.16 * s, 3);
    this.add(KIND.needle, x, y - 0.55 * s, 0.4 * s, 0, 1, 0.5 * s, 0.05 * s, 0.4);
    this.drop(x, y, 0.3 * s, ink);
    this.drop(x, y - 0.03 * s, 0.17 * s, ink + 2);
    for (const d of [-0.2, 0, 0.2]) this.add(KIND.needle, x + d * s, y + 0.24 * s, 0.2 * s, d, 1, 0.3 * s, 0.075 * s, 0.4);
  }

  update(a: AudioFeatures, dt: number) {
    for (const s of this.strokes) {
      s.age += dt;
      const t = Math.min(1, s.age / s.time);
      this.settle(s, t * t * (3 - 2 * t));
    }
    for (const r of this.rings) r[2] += dt;
    this.hold -= dt;
    const build = a.state === 'build', every = build ? 2 : 4;
    if (a.barHit && ++this.bars >= every) {
      this.bars = 0;
      this.style = (this.style + 1) % STYLES.length;
    }
    if (a.dropHit) {
      // one huge flower of rings in the middle
      this.style = 3;
      for (let i = 0; i < 7; i++) this.drop(0, 0, 0.62 - i * 0.03, i);
      this.rings[0] = [0, 0, 0];
      return;
    }
    const style = STYLES[this.style], ink = this.n;
    if (a.kickHit) {
      const [x, y] = this.spot();
      if (style === 'TULIP' && this.bars > 0) this.tulip(x * 0.8, y * 0.6, 0.9 + 0.3 * (this.n % 2), ink);
      else {
        const r = 0.2 + 0.16 * a.bass;
        this.drop(x, y, r, ink);
        this.drop(x, y, r * 0.62, ink + 1);
        if (this.n % 2) this.drop(x, y, r * 0.3, ink + 4);
      }
      this.rings.unshift([x, y, 0]);
      this.rings.pop();
    } else if (a.hatHit && style !== 'TULIP') {
      const [x, y] = this.spot(1.1);
      this.drop(x, y, 0.035 + 0.05 * a.high, 4 + (this.n % 2));
    }
    if (a.snareHit && this.hold <= 0) {
      this.hold = 0.2;
      this.side = -this.side;
      const [x, y] = this.spot(0.8), d = this.side, more = 1 + 0.5 * (build ? a.buildup : 0);
      if (style === 'GELGIT') this.tool = this.add(KIND.comb, x * 0.2, 0, 0.62, d, 0, 0.42 * more, 0.13, 0.45);
      else if (style === 'TARAK') this.tool = this.add(KIND.comb, 0, y * 0.2, 0.26, 0, d, 0.3 * more, 0.055, 0.45);
      else if (style === 'NEST') this.tool = this.add(KIND.swirl, x, y, 0.36, 0, 0, 5.5 * d * more, 0, 0.7);
      else if (style === 'BATTAL') this.tool = this.add(KIND.needle, x, y, 0.7, Math.cos(this.n), Math.sin(this.n), 0.4, 0.07, 0.4);
    }
    if (this.tool && this.tool.age > this.tool.time + 0.1) this.tool = null;
  }

  /** how many of the oldest strokes are finished and may go into the picture for good */
  ready(): number {
    if (this.strokes.length < 36) return 0;
    let n = 0;
    while (n < this.strokes.length && this.strokes[n].age >= this.strokes[n].time) n++;
    return n;
  }
  baked(n: number) {
    this.strokes.splice(0, n);
  }
}
