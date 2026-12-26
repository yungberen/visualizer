import { lerp } from '../util/math';

export type V3 = [number, number, number];
/** One tower: where its pad is, which way the pad faces, when it was hit first. */
export interface Pad { id: number; p: V3; n: V3; born: number; wall: boolean; /** lifted since the ball first hit it */ up: number }
/** One flight between two hits; g = gravity during it */
interface Arc { t: number; p: V3; v: V3; g: number; pad: Pad; /** how far the pad had been lifted at that time */ up: number }

export const MAX_PADS = 220, REACH = 3.5, BALL = 0.36;

/** A ball that never lands on anything until the music hits: then the thing it lands on is built. */
export class Path {
  readonly pads: Pad[] = [];
  now = 0;
  private arcs: Arc[] = [];
  private heading = 0.6;
  private level = 0;
  /** height of the town, whatever a growing tower does */
  private ground = 0;
  private ids = 0;

  constructor(beat = 0.5) {
    const pad = this.build([0, -BALL, 0], [0, 1, 0], false);
    this.arcs.push(this.arc([0, 0, 0], [REACH / beat, this.up(1.7, beat), 0], this.gravity(1.7, beat), pad));
  }

  private gravity = (h: number, T: number) => (8 * h) / (T * T);
  private up = (h: number, T: number) => (4 * h) / T;
  private arc = (p: V3, v: V3, g: number, pad: Pad): Arc => ({ t: this.now, p, v, g, pad, up: pad.up });

  get town() {
    return this.ground;
  }

  private build(p: V3, n: V3, wall: boolean): Pad {
    const pad = { id: this.ids++, p, n, born: this.now, wall, up: 0 };
    this.pads.push(pad);
    if (this.pads.length > MAX_PADS) this.pads.shift();
    return pad;
  }

  get last() {
    return this.arcs[this.arcs.length - 1];
  }

  advance(dt: number) {
    this.now += dt;
  }

  /** where the ball was `ago` seconds ago; null = before the song began */
  at(ago: number): { p: V3; v: V3; pad: Pad } | null {
    const t = this.now - ago;
    if (t < this.arcs[0].t) return null;
    let lo = 0, hi = this.arcs.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.arcs[m].t <= t) lo = m;
      else hi = m - 1;
    }
    const a = this.arcs[lo], s = t - a.t;
    // a tower that grew afterwards carries the old flight with it
    return { p: [a.p[0] + a.v[0] * s, a.p[1] + a.v[1] * s - 0.5 * a.g * s * s + (a.pad.up - a.up), a.p[2] + a.v[2] * s], v: [a.v[0], a.v[1] - a.g * s, a.v[2]], pad: a.pad };
  }

  /** The way with the most room, not too far from the middle of the town */
  private free(p: V3, dist: number, sharp: number) {
    let cx = 0, cz = 0;
    for (const q of this.pads) {
      cx += q.p[0] / this.pads.length;
      cz += q.p[2] / this.pads.length;
    }
    let best = -1e9, out = this.heading;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, x = p[0] + Math.cos(a) * dist, z = p[2] + Math.sin(a) * dist, turn = Math.abs(Math.atan2(Math.sin(a - this.heading), Math.cos(a - this.heading)));
      let room = 4.5;
      for (const q of this.pads) room = Math.min(room, Math.hypot(q.p[0] - x, q.p[2] - z), Math.hypot(q.p[0] - (x + p[0]) / 2, q.p[2] - (z + p[2]) / 2) + 1.3);
      const score = room * 1.9 - 0.014 * ((x - cx) ** 2 + (z - cz) ** 2) - Math.abs(turn - sharp) * 0.5;
      if (score > best) {
        best = score;
        out = a;
      }
    }
    return out;
  }

  /**
   * The music hits now, so there has to be something here. The pad faces the way a mirror must
   * to turn the old flight into the new one.
   */
  hit(wall: boolean, beat: number, high = 1.7, sharp = 0.6) {
    const b = this.at(0)!, p = b.p, g = this.gravity(high, beat);
    this.level = this.ground += 0.07;
    this.heading = this.free(p, REACH, wall ? 1.9 : sharp);
    const speed = REACH / beat, vy = wall ? b.v[1] * 0.4 + this.up(high, beat) * 0.35 : this.up(high, beat) + (this.level - p[1]) / beat;
    const v: V3 = [Math.cos(this.heading) * speed, vy, Math.sin(this.heading) * speed];
    const d = [v[0] - b.v[0], v[1] - b.v[1], v[2] - b.v[2]], l = Math.hypot(...d) || 1, n = d.map((k) => k / l) as V3;
    const pad = this.build([p[0] - n[0] * BALL, p[1] - n[1] * BALL, p[2] - n[2] * BALL], n, wall);
    this.push(this.arc(p, v, g, pad));
    return pad;
  }

  /** Dribbling on the spot while the tower under the ball grows by `rise` a hit */
  dribble(beat: number, rise: number) {
    const pad = this.last.pad, x = pad.p[0], z = pad.p[2], b = this.at(0)!;
    pad.n = [lerp(pad.n[0], 0, 0.6), 1, lerp(pad.n[2], 0, 0.6)];
    const y = pad.p[1] + pad.up + BALL + rise;
    pad.up += rise;
    this.level = y;
    const g = this.gravity(1.1, beat), a = this.arc([b.p[0], Math.max(b.p[1], y), b.p[2]], [(x - b.p[0]) / beat, this.up(1.1, beat), (z - b.p[2]) / beat], g, pad);
    this.push(a);
  }

  private push(a: Arc) {
    this.arcs.push(a);
    if (this.arcs.length > MAX_PADS) this.arcs.shift();
  }

  /** seconds since the last hit */
  get since() {
    return this.now - this.last.t;
  }
}
