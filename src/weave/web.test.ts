import { describe, expect, it } from 'vitest';
import { WEB, buildWeb, spiderAt, threadFrac, type P3, type Thread, type Web } from './web';

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const webs = SEEDS.map(buildWeb);
const r2 = (p: P3) => Math.hypot(p.x, p.y);
const of = (w: Web, kind: Thread['kind']) => w.threads.filter((t) => t.kind === kind);

/** 2D distance from p to segment ab */
function segDist(p: P3, a: P3, b: P3) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
}
const onFrame = (w: Web, p: P3) => Math.min(...w.frame.map((c, i) => segDist(p, c, w.frame[(i + 1) % w.frame.length])));
const onRadius = (w: Web, p: P3) => Math.min(...of(w, 'radius').map((t) => segDist(p, t.a, t.b)));
const ends = (ts: Thread[]) => ts.flatMap((t) => [t.a, t.b]);
const max = (xs: number[]) => Math.max(...xs);
const min = (xs: number[]) => Math.min(...xs);

describe('buildWeb', () => {
  it('frame has 4–6 corners at 5.5–7.5 from the hub', () => {
    for (const w of webs) {
      expect(w.frame.length).toBeGreaterThanOrEqual(WEB.sidesMin);
      expect(w.frame.length).toBeLessThanOrEqual(WEB.sidesMax);
      for (const c of w.frame) {
        expect(r2(c)).toBeGreaterThanOrEqual(WEB.frameRMin);
        expect(r2(c)).toBeLessThanOrEqual(WEB.frameRMax);
      }
      expect(of(w, 'frame').length).toBe(w.frame.length);
      expect(of(w, 'anchor').length).toBe(w.frame.length);
    }
  });

  it('24–30 radii, each from the frame polygon to the hub', () => {
    for (const w of webs) {
      const radii = of(w, 'radius');
      expect(radii.length).toBe(w.radii);
      expect(w.radii).toBeGreaterThanOrEqual(WEB.radiiMin);
      expect(w.radii).toBeLessThanOrEqual(WEB.radiiMax);
      for (const t of radii) {
        expect(r2(t.b)).toBeLessThan(1e-6);
        expect(onFrame(w, t.a)).toBeLessThan(1e-4);
      }
    }
  });

  it('stages are built in order: frame, radii, hub, spiral', () => {
    for (const w of webs) {
      const w1 = (k: Thread['kind']) => max(of(w, k).map((t) => t.w1));
      const w0 = (k: Thread['kind']) => min(of(w, k).map((t) => t.w0));
      expect(w1('frame')).toBeLessThanOrEqual(w.stage.radius);
      expect(w.stage.radius).toBeLessThanOrEqual(w0('radius'));
      expect(w1('radius')).toBeLessThanOrEqual(w.stage.hub);
      expect(w.stage.hub).toBeLessThanOrEqual(w0('hub'));
      expect(w1('hub')).toBeLessThanOrEqual(w.stage.spiral);
      expect(w.stage.spiral).toBeLessThanOrEqual(w0('spiral'));
    }
  });

  it('capture spiral sits on the radii between the free zone and 0.92 of each radius', () => {
    for (const w of webs) {
      const radii = of(w, 'radius');
      for (const p of ends(of(w, 'spiral'))) {
        expect(onRadius(w, p)).toBeLessThan(1e-4);
        expect(r2(p)).toBeGreaterThanOrEqual(WEB.freeR - 1e-6);
        const rad = radii.reduce((b, t) => (segDist(p, t.a, t.b) < segDist(p, b.a, b.b) ? t : b));
        expect(r2(p)).toBeLessThanOrEqual(WEB.spiralOuter * r2(rad.a) + 1e-6);
      }
    }
  });

  it('spiral crossings on each radius are 0.1–0.6 apart', () => {
    for (const w of webs) {
      const pts = ends(of(w, 'spiral'));
      for (const t of of(w, 'radius')) {
        const rs = [...new Set(pts.filter((p) => segDist(p, t.a, t.b) < 1e-4).map((p) => +r2(p).toFixed(6)))].sort((a, b) => a - b);
        expect(rs.length).toBeGreaterThan(4);
        for (let i = 1; i < rs.length; i++) {
          expect(rs[i] - rs[i - 1]).toBeGreaterThanOrEqual(0.1);
          expect(rs[i] - rs[i - 1]).toBeLessThanOrEqual(0.6);
        }
      }
    }
  });

  it('leaves a free zone between hub and spiral', () => {
    for (const w of webs)
      for (const p of ends([...of(w, 'hub'), ...of(w, 'spiral')])) {
        const r = r2(p);
        expect(r > WEB.hubR1 + 1e-6 && r < WEB.freeR - 1e-6).toBe(false);
      }
  });

  it('raises the hub toward the viewer and keeps every radius straight', () => {
    for (const w of webs) {
      expect(w.hub.z).toBeCloseTo(WEB.billow, 9);
      for (const c of w.frame) expect(c.z).toBe(0);
    }
  });

  it('path is continuous in space and work', () => {
    for (const w of webs) {
      const p = w.path;
      expect(p[0].w0).toBe(0);
      expect(p[p.length - 1].w1).toBeCloseTo(w.total, 9);
      for (let i = 0; i < p.length; i++) {
        const s = p[i];
        expect(s.w1 - s.w0).toBeCloseTo(Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y, s.to.z - s.from.z), 6);
        expect(s.w1).toBeGreaterThan(s.w0);
        if (i + 1 < p.length) {
          expect(p[i + 1].w0).toBeCloseTo(s.w1, 9);
          expect(p[i + 1].from).toEqual(s.to);
        }
      }
    }
  });

  it('spiderAt moves no faster than the work it is given', () => {
    for (const w of webs.slice(0, 4)) {
      let prev = { ...spiderAt(w, 0).pos };
      for (let work = 0.05; work < w.total + 1; work += 0.05) {
        const s = spiderAt(w, work);
        expect(Math.hypot(s.pos.x - prev.x, s.pos.y - prev.y, s.pos.z - prev.z)).toBeLessThanOrEqual(0.05 + 1e-6);
        expect(Math.hypot(s.dir.x, s.dir.y)).toBeCloseTo(1, 6);
        expect(s.dir.z).toBe(0);
        prev = { ...s.pos };
      }
    }
  });

  it('spiderAt reports the thread being laid', () => {
    const w = webs[0];
    const t = w.threads.find((t) => t.kind === 'spiral')!;
    const s = spiderAt(w, (t.w0 + t.w1) / 2);
    expect(w.threads[s.lay]).toBe(t);
    expect(s.frac).toBeCloseTo(0.5, 6);
    expect(spiderAt(w, w.total + 5).lay).toBe(-1);
  });

  it('threadFrac: anchors full at 0, others 0 before w0, 1 after w1, monotone', () => {
    const w = webs[0];
    for (const t of w.threads) {
      if (t.kind === 'anchor') {
        expect(threadFrac(t, 0)).toBe(1);
        continue;
      }
      expect(threadFrac(t, t.w0 - 0.01)).toBe(0);
      expect(threadFrac(t, t.w1 + 0.01)).toBe(1);
      let last = -1;
      for (let k = 0; k <= 10; k++) {
        const f = threadFrac(t, t.w0 + ((t.w1 - t.w0) * k) / 10);
        expect(f).toBeGreaterThanOrEqual(last);
        last = f;
      }
    }
  });

  it('is deterministic per seed and budgeted', () => {
    expect(buildWeb(3).total).toBe(buildWeb(3).total);
    expect(new Set(webs.map((w) => w.total)).size).toBe(webs.length);
    for (const w of webs) {
      expect(w.total).toBeGreaterThanOrEqual(300);
      expect(w.total).toBeLessThanOrEqual(900);
      expect(w.threads.length).toBeLessThanOrEqual(900);
    }
  });
});
