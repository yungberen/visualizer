import type { Track } from '../state';

export interface Det {
  label: string;
  score: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

function iou(a: Det | Track, b: Det | Track) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / (a.w * a.h + b.w * b.h - inter + 1e-9);
}

/** Greedy IOU tracker: stable IDs, smoothed boxes, velocity and a speed history for sparklines. */
export class Tracker {
  tracks: Track[] = [];
  private lastSeen = new Map<number, number>();
  private nextId = 0x0300 + Math.floor(Math.random() * 0x400);

  update(dets: Det[], t: number, dt: number): Track[] {
    const used = new Set<number>();
    const pairs: [number, number, number][] = [];
    this.tracks.forEach((tr, ti) =>
      dets.forEach((d, di) => {
        const s = iou(tr, d) + (tr.label === d.label ? 0.05 : -0.2);
        if (s > 0.2) pairs.push([s, ti, di]);
      }),
    );
    pairs.sort((a, b) => b[0] - a[0]);
    const matchedT = new Set<number>();
    for (const [, ti, di] of pairs) {
      if (matchedT.has(ti) || used.has(di)) continue;
      matchedT.add(ti);
      used.add(di);
      const tr = this.tracks[ti];
      const d = dets[di];
      const cx0 = tr.x + tr.w / 2;
      const cy0 = tr.y + tr.h / 2;
      const k = 0.55;
      tr.x += (d.x - tr.x) * k;
      tr.y += (d.y - tr.y) * k;
      tr.w += (d.w - tr.w) * k;
      tr.h += (d.h - tr.h) * k;
      tr.score = d.score;
      const vx = (tr.x + tr.w / 2 - cx0) / Math.max(dt, 1e-3);
      const vy = (tr.y + tr.h / 2 - cy0) / Math.max(dt, 1e-3);
      tr.vx += (vx - tr.vx) * 0.3;
      tr.vy += (vy - tr.vy) * 0.3;
      this.lastSeen.set(tr.id, t);
    }
    dets.forEach((d, di) => {
      if (used.has(di)) return;
      const tr: Track = { id: this.nextId++, label: d.label, score: d.score, x: d.x, y: d.y, w: d.w, h: d.h, vx: 0, vy: 0, age: 0, history: [] };
      this.tracks.push(tr);
      this.lastSeen.set(tr.id, t);
    });
    for (const tr of this.tracks) {
      tr.age += dt;
      tr.history.push(Math.hypot(tr.vx, tr.vy));
      if (tr.history.length > 32) tr.history.shift();
    }
    this.tracks = this.tracks.filter((tr) => {
      const alive = t - (this.lastSeen.get(tr.id) ?? t) < 0.6;
      if (!alive) this.lastSeen.delete(tr.id);
      return alive;
    });
    return this.tracks;
  }
}
