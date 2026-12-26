import { rng, type Rng } from '../util/math';

/** City grid: streets run along every multiple of `block` on x and z. */
export const CITY = { block: 40, street: 12, lane: 3, radius: 6 };
export const OBSTACLE = { lowHeight: 0.9, tallHeight: 1.8, halfWidth: 1.2, depth: 0.4 };

/** distance from an intersection centre kept free of obstacles */
const NODE_CLEAR = 9;
const MIN_GAP = 10;
export const GRAVITY = 30;
export const JUMP_V = 9; // peak v²/2g ≈ 1.35 m: clears the 0.9 m barrier without looking cartoonish

export interface Pose {
  x: number;
  z: number;
  /** unit heading */
  hx: number;
  hz: number;
  /** signed curvature: 0 on straights, ±1/radius on turns */
  curve: number;
}

export interface Obstacle {
  s: number;
  lane: -1 | 0 | 1;
  kind: 'low' | 'tall';
  id: number;
  /** set by the caller for obstacles that pop up (render time of birth) */
  born?: number;
}

export type Turn = -1 | 0 | 1;

type Piece =
  | { kind: 'line'; s0: number; len: number; x: number; z: number; dx: number; dz: number }
  | { kind: 'arc'; s0: number; len: number; cx: number; cz: number; dx: number; dz: number; ex: number; ez: number; sign: number };

/** lateral unit vector (lane offsets are measured along it) */
export const lateral = (hx: number, hz: number) => ({ x: hz, z: -hx });

/**
 * Endless street route through the grid: straights between intersections, quarter-circle turns, obstacles on straights.
 * Each block is an approach line up to one radius before the next intersection, then a junction piece (straight or arc)
 * that can be decided late — by the music — via `decide`.
 */
export class Route {
  obstacles: Obstacle[] = [];
  private pieces: Piece[] = [];
  /** obstacle-safe ranges of s (approach lines minus the intersection clearance) */
  private windows: [number, number][] = [];
  private pending = false;
  private jx = 0;
  private jz = 0;
  private r: Rng;
  private nx = 0;
  private nz = 0;
  private dx = 0;
  private dz = 1;
  private entry = 0; // how far past the current node the next straight starts (radius after a turn)
  private end = 0;
  private nextId = 1;
  private turnLog: number[] = [];

  constructor(seed: number) {
    this.r = rng(seed);
  }

  get pieceCount() {
    return this.pieces.length;
  }

  /** turn signs generated so far (for tests / debug) */
  turns() {
    return this.turnLog;
  }

  /** build the route up to sAhead; with auto = false it stops at an undecided junction */
  ensure(sAhead: number, auto = true) {
    while (this.end < sAhead) {
      if (!this.pending) this.addApproach();
      else if (auto) {
        const r = this.r();
        this.decide(r < 0.5 ? 0 : r < 0.75 ? 1 : -1);
      } else return;
    }
  }

  /** s where the undecided junction starts, or null when the next one is already decided */
  get junction(): number | null {
    return this.pending ? this.end : null;
  }

  prune(sBehind: number) {
    while (this.pieces.length > 1 && this.pieces[0].s0 + this.pieces[0].len < sBehind) this.pieces.shift();
    while (this.obstacles.length && this.obstacles[0].s < sBehind) this.obstacles.shift();
    while (this.windows.length && this.windows[0][1] < sBehind) this.windows.shift();
  }

  /** drop an obstacle in at s (music-driven); null when s is near an intersection or too close to another obstacle */
  spawn(s: number, lane: -1 | 0 | 1, kind: 'low' | 'tall'): Obstacle | null {
    if (!this.windows.some(([a, b]) => s >= a && s <= b)) return null;
    let i = this.obstacles.findIndex((o) => o.s > s);
    if (i < 0) i = this.obstacles.length;
    const prev = this.obstacles[i - 1], next = this.obstacles[i];
    if ((prev && s - prev.s < MIN_GAP) || (next && next.s - s < MIN_GAP)) return null;
    const o: Obstacle = { s, lane, kind, id: this.nextId++ };
    this.obstacles.splice(i, 0, o);
    return o;
  }

  pose(s: number, out: Pose = { x: 0, z: 0, hx: 0, hz: 1, curve: 0 }): Pose {
    const p = this.find(s);
    const u = Math.min(Math.max(s - p.s0, 0), p.len);
    if (p.kind === 'line') {
      out.x = p.x + p.dx * u;
      out.z = p.z + p.dz * u;
      out.hx = p.dx;
      out.hz = p.dz;
      out.curve = 0;
    } else {
      const th = u / CITY.radius;
      const c = Math.cos(th), sn = Math.sin(th);
      out.x = p.cx + CITY.radius * (-p.ex * c + p.dx * sn);
      out.z = p.cz + CITY.radius * (-p.ez * c + p.dz * sn);
      out.hx = p.dx * c + p.ex * sn;
      out.hz = p.dz * c + p.ez * sn;
      out.curve = p.sign / CITY.radius;
    }
    return out;
  }

  private find(s: number): Piece {
    const ps = this.pieces;
    let lo = 0, hi = ps.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (ps[mid].s0 <= s) lo = mid;
      else hi = mid - 1;
    }
    return ps[lo];
  }

  private addApproach() {
    const { block: B, radius: R } = CITY;
    this.jx = this.nx + this.dx * B;
    this.jz = this.nz + this.dz * B;
    const len = B - this.entry - R;
    const s0 = this.end;
    this.pieces.push({ kind: 'line', s0, len, x: this.nx + this.dx * this.entry, z: this.nz + this.dz * this.entry, dx: this.dx, dz: this.dz });
    const w: [number, number] = [s0 + (NODE_CLEAR - this.entry), s0 + len - (NODE_CLEAR - R)];
    this.windows.push(w);
    this.placeObstacles(w[0], w[1]);
    this.end += len;
    this.pending = true;
  }

  /** settle the waiting junction: 0 straight on, 1 right, -1 left */
  decide(turn: Turn) {
    if (!this.pending) return;
    const R = CITY.radius;
    this.turnLog.push(turn);
    if (turn === 0) {
      this.pieces.push({ kind: 'line', s0: this.end, len: R, x: this.jx - this.dx * R, z: this.jz - this.dz * R, dx: this.dx, dz: this.dz });
      this.end += R;
      this.entry = 0;
    } else {
      const ex = turn > 0 ? -this.dz : this.dz;
      const ez = turn > 0 ? this.dx : -this.dx;
      const arcLen = (R * Math.PI) / 2;
      this.pieces.push({ kind: 'arc', s0: this.end, len: arcLen, cx: this.jx - this.dx * R + ex * R, cz: this.jz - this.dz * R + ez * R, dx: this.dx, dz: this.dz, ex, ez, sign: turn });
      this.end += arcLen;
      this.dx = ex;
      this.dz = ez;
      this.entry = R;
    }
    this.nx = this.jx;
    this.nz = this.jz;
    this.pending = false;
  }

  private placeObstacles(a: number, b: number) {
    const n = Math.floor(this.r() * 3); // 0..2
    let at = a;
    for (let i = 0; i < n; i++) {
      const last = this.obstacles[this.obstacles.length - 1];
      const from = Math.max(at, last ? last.s + MIN_GAP : at);
      if (from > b) return;
      const s = from + this.r() * Math.min(8, b - from);
      const lane = (Math.floor(this.r() * 3) - 1) as -1 | 0 | 1;
      this.obstacles.push({ s, lane, kind: this.r() < 0.5 ? 'low' : 'tall', id: this.nextId++ });
      at = s + MIN_GAP;
    }
  }
}

/** Lane-switching, jumping runner: dodges tall blocks sideways and ollies / hurdles low ones. */
export class Avoider {
  lane = 0;
  lat = 0;
  y = 0;
  /** vertical speed; > 0 while rising */
  vy = 0;
  /** extra jump boost, 0..1 (kick) */
  boost = 0;

  constructor(private r: Rng, private laneSpeed = 10) {}

  get airborne() {
    return this.y > 0;
  }

  /**
   * a small ollie on the beat. Refused while airborne or when a low obstacle is close: after landing there must
   * still be time to start the real jump over it.
   */
  hop(s: number, speed: number, obstacles: Obstacle[], power = 0.7) {
    if (this.airborne || this.vy > 0) return false;
    const air = (2 * JUMP_V * power) / GRAVITY;
    const clear = speed * (air + 0.3) + 1;
    if (obstacles.some((o) => o.kind === 'low' && o.s > s - 0.5 && o.s - s < clear)) return false;
    this.vy = JUMP_V * power;
    return true;
  }

  /** stylistic lane change when nothing is close */
  weave(s: number, obstacles: Obstacle[]) {
    if (obstacles.some((o) => o.s > s && o.s - s < 25)) return;
    const opts = ([-1, 0, 1] as const).filter((l) => Math.abs(l - this.lane) === 1);
    this.lane = opts[Math.floor(this.r() * opts.length)];
  }

  update(s: number, speed: number, dt: number, obstacles: Obstacle[]) {
    const look = speed * 1.0 + 4;
    const airtime = (2 * JUMP_V) / GRAVITY;
    for (const o of obstacles) {
      const d = o.s - s;
      if (d < -0.5) continue;
      if (d > look) break;
      // a low one right after another low in the same lane cannot be jumped in time (we are still in the air): dodge it like a tall one
      const chained = o.kind === 'low' && obstacles.some((q) => q.kind === 'low' && q.lane === o.lane && q.s < o.s && o.s - q.s < speed * airtime);
      if ((o.kind === 'tall' || chained) && o.lane === this.lane) {
        // target lane clear until past o, and every lane crossed on the way clear while crossing; else retry next frame
        const blocked = (l: number, a: number, b: number) => obstacles.some((q) => q.kind === 'tall' && q.lane === l && q.s >= a && q.s <= b);
        const ok = ([-1, 0, 1] as const).filter((l) => {
          if (l === this.lane || blocked(l, s - 1, o.s + 2)) return false;
          const cross = (Math.abs(l * CITY.lane - this.lat) / this.laneSpeed) * speed + 2;
          for (let m = Math.min(l, this.lane) + 1; m < Math.max(l, this.lane); m++) if (blocked(m, s - 1, s + cross)) return false;
          return true;
        });
        ok.sort((a, b) => Math.abs(a - this.lane) - Math.abs(b - this.lane) || this.r() - 0.5);
        if (ok.length) this.lane = ok[0];
      }
      // low obstacle in the lane we are in (or heading into): be at the top of the jump right over it
      const inPath = Math.abs(this.lat - o.lane * CITY.lane) < OBSTACLE.halfWidth + 1.5 || o.lane === this.lane;
      if (o.kind === 'low' && inPath && !this.airborne && d > 0 && d <= speed * airtime * 0.5) {
        this.vy = JUMP_V * (1 + this.boost * 0.15);
      }
    }
    const target = this.lane * CITY.lane;
    const step = this.laneSpeed * dt;
    this.lat += Math.max(-step, Math.min(step, target - this.lat));
    if (this.airborne || this.vy > 0) {
      this.y += this.vy * dt;
      this.vy -= GRAVITY * dt;
      if (this.y <= 0) this.y = this.vy = 0;
    }
  }
}
