import { rng } from '../util/math';

/** web-local point: x,y in the web plane, z toward the viewer */
export type P3 = { x: number; y: number; z: number };
export type ThreadKind = 'anchor' | 'frame' | 'radius' | 'hub' | 'spiral';

/** laid from a to b while the work runs from w0 to w1 (metres of path); anchors exist from the start (w0 = w1 = 0) */
export interface Thread {
  a: P3;
  b: P3;
  kind: ThreadKind;
  w0: number;
  w1: number;
}

/** one straight piece of the spider's route; lay = index of the thread it spins, -1 while it only walks */
export interface PathSeg {
  from: P3;
  to: P3;
  w0: number;
  w1: number;
  lay: number;
}

export interface Web {
  seed: number;
  hub: P3;
  frame: P3[];
  radii: number;
  rOuter: number;
  threads: Thread[];
  path: PathSeg[];
  total: number;
  /** work at which each building stage begins */
  stage: { radius: number; hub: number; spiral: number };
}

export interface SpiderAt {
  pos: P3;
  /** unit heading in the web plane (z = 0) */
  dir: P3;
  lay: number;
  frac: number;
}

export const WEB = {
  sidesMin: 4, sidesMax: 6, frameRMin: 4, frameRMax: 5,
  radiiMin: 20, radiiMax: 26,
  hubR0: 0.1, hubR1: 0.4, hubTurns: 3,
  freeR: 0.7, spiralOuter: 0.92, spiralGap: 0.28,
  /** hub height toward the viewer: the frame sits at z = 0, every other point lies on a straight radius */
  billow: 0.25,
  anchorScale: 2.2, anchorZ: 3,
};

const p3 = (x: number, y: number, z: number): P3 => ({ x, y, z });
const dist = (a: P3, b: P3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
const along = (a: P3, b: P3, t: number) => p3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);

/** where the ray from the origin at angle th leaves the (origin-star-shaped) polygon; edge = index of the side it crosses */
function rayExit(poly: P3[], th: number): P3 & { edge: number } {
  const dx = Math.cos(th), dy = Math.sin(th);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b.x - a.x, ey = b.y - a.y;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = (a.x * ey - a.y * ex) / den;
    const u = (a.x * dy - a.y * dx) / den;
    if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9) return { ...p3(dx * t, dy * t, 0), edge: i };
  }
  return { ...p3(dx * WEB.frameRMin, dy * WEB.frameRMin, 0), edge: 0 };
}

/**
 * An orb web in the order a garden spider builds one: anchor lines (already there), the frame polygon,
 * radii in alternating opposite pairs, a tight hub spiral, a free zone, then the capture spiral from the outside in.
 */
export function buildWeb(seed: number): Web {
  const r = rng(seed * 2654435761 + 17);
  const threads: Thread[] = [];
  const path: PathSeg[] = [];
  let work = 0;
  let at: P3;
  const walk = (to: P3, lay = -1) => {
    const len = dist(at, to);
    if (len < 1e-9) return;
    path.push({ from: at, to, w0: work, w1: work + len, lay });
    work += len;
    at = to;
  };
  const spin = (a: P3, b: P3, kind: ThreadKind) => {
    if (dist(at, a) > 1e-9) walk(a);
    const w0 = work;
    walk(b, threads.length);
    threads.push({ a, b, kind, w0, w1: work });
  };

  // frame
  const sides = WEB.sidesMin + Math.floor(r() * (WEB.sidesMax - WEB.sidesMin + 1));
  const a0 = r() * Math.PI * 2;
  const frame: P3[] = [];
  for (let i = 0; i < sides; i++) {
    const th = a0 + (i * Math.PI * 2) / sides + (r() - 0.5) * 0.5;
    const rad = WEB.frameRMin + r() * (WEB.frameRMax - WEB.frameRMin);
    frame.push(p3(Math.cos(th) * rad, Math.sin(th) * rad, 0));
  }
  const rOuter = Math.max(...frame.map((c) => Math.hypot(c.x, c.y)));
  for (const c of frame) threads.push({ a: c, b: p3(c.x * WEB.anchorScale, c.y * WEB.anchorScale, (r() * 2 - 1) * WEB.anchorZ), kind: 'anchor', w0: 0, w1: 0 });
  at = frame[0];
  for (let i = 0; i < sides; i++) spin(frame[i], frame[(i + 1) % sides], 'frame');
  const stageRadius = work;

  // radii, angular order; laid frame → hub in alternating opposite pairs
  const hub = p3(0, 0, WEB.billow);
  const n = WEB.radiiMin + Math.floor(r() * (WEB.radiiMax - WEB.radiiMin + 1));
  const step = (Math.PI * 2) / n;
  const b0 = r() * Math.PI * 2;
  const rim: (P3 & { edge: number })[] = [];
  for (let k = 0; k < n; k++) rim.push(rayExit(frame, b0 + k * step + (r() - 0.5) * 0.6 * step));
  const len = rim.map((e) => Math.hypot(e.x, e.y));
  /** point at distance d from the hub on radius k (straight in 3D) */
  const onRadius = (k: number, d: number) => along(hub, rim[k], d / len[k]);
  /** walk the frame (the shorter way round, through its corners) from a point on edge e0 to rim[k] */
  const alongFrame = (e0: number, k: number) => {
    const e1 = rim[k].edge, fwd = (e1 - e0 + sides) % sides, back = (e0 - e1 + sides) % sides;
    if (fwd <= back) for (let e = e0; e !== e1; e = (e + 1) % sides) walk(frame[(e + 1) % sides]);
    else for (let e = e0; e !== e1; e = (e - 1 + sides) % sides) walk(frame[e]);
    walk(rim[k]);
  };
  // a real spider never crosses open air: out along a radius it already has, round the frame, then back to the hub spinning the new one
  const i0 = Math.floor(r() * n), half = Math.floor(n / 2);
  const laid: number[] = [];
  let edge = sides - 1; // the frame lap ends on its last side
  for (let j = 0; j < n; j++)
    for (const k of [(i0 + j) % n, (i0 + j + half) % n])
      if (!laid.includes(k)) {
        if (laid.length) {
          const gap = (q: number) => Math.min((q - k + n) % n, (k - q + n) % n);
          const near = laid.reduce((best, q) => (gap(q) < gap(best) ? q : best));
          walk(rim[near]);
          edge = rim[near].edge;
        }
        alongFrame(edge, k);
        spin(rim[k], hub, 'radius');
        laid.push(k);
      }
  const stageHub = work;

  // hub spiral and capture spiral: one segment per pair of neighbouring radii
  const dirSign = r() < 0.5 ? -1 : 1;
  const k0 = Math.floor(r() * n);
  const spiral = (steps: number, radiusAt: (k: number, s: number) => number, kind: ThreadKind) => {
    let prev: P3 | null = null;
    for (let m = 0; m <= steps; m++) {
      const k = (((k0 + dirSign * m) % n) + n) % n;
      const p = onRadius(k, radiusAt(k, m / steps));
      if (prev) spin(prev, p, kind);
      prev = p;
    }
  };
  spiral(WEB.hubTurns * n, (_, s) => WEB.hubR1 + (WEB.hubR0 - WEB.hubR1) * s, 'hub');
  const outer = (k: number) => WEB.spiralOuter * len[k];
  const meanOuter = len.reduce((sum, _, k) => sum + outer(k), 0) / n;
  const minOuter = Math.min(...len.map((_, k) => outer(k)));
  const turns = Math.max(4, Math.round((meanOuter - WEB.freeR) / WEB.spiralGap));
  const firstSpiral = threads.length;
  // outer turns follow the frame, inner ones round off into a circle, like a real capture spiral
  spiral(turns * n, (k, s) => WEB.freeR + ((1 - s) * (outer(k) - WEB.freeR) + s * (minOuter - WEB.freeR)) * (1 - s), 'spiral');
  walk(hub);

  return {
    seed, hub, frame, radii: n, rOuter, threads, path, total: work,
    stage: { radius: stageRadius, hub: stageHub, spiral: threads[firstSpiral].w0 },
  };
}

/** spider position on its route after `work` metres */
export function spiderAt(web: Web, work: number, out: SpiderAt = { pos: p3(0, 0, 0), dir: p3(0, -1, 0), lay: -1, frac: 0 }): SpiderAt {
  const path = web.path;
  let lo = 0, hi = path.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (path[mid].w0 <= work) lo = mid;
    else hi = mid - 1;
  }
  const s = path[lo];
  const f = Math.max(0, Math.min(1, (work - s.w0) / (s.w1 - s.w0)));
  const inside = work >= s.w0 && work < s.w1;
  out.pos.x = s.from.x + (s.to.x - s.from.x) * f;
  out.pos.y = s.from.y + (s.to.y - s.from.y) * f;
  out.pos.z = s.from.z + (s.to.z - s.from.z) * f;
  const dx = s.to.x - s.from.x, dy = s.to.y - s.from.y, l = Math.hypot(dx, dy);
  if (l > 1e-9) {
    out.dir.x = dx / l;
    out.dir.y = dy / l;
  } else {
    out.dir.x = 0;
    out.dir.y = -1;
  }
  out.dir.z = 0;
  out.lay = inside ? s.lay : -1;
  out.frac = inside && s.lay >= 0 ? f : 0;
  return out;
}

/** built fraction of a thread after `work` metres */
export function threadFrac(t: Thread, work: number): number {
  if (t.w1 <= t.w0) return work >= t.w0 ? 1 : 0;
  return Math.max(0, Math.min(1, (work - t.w0) / (t.w1 - t.w0)));
}
