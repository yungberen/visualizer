import * as THREE from 'three';

export type P2 = [number, number];
/** the window: 8 wide, 12 high, pointed at the top */
export const WIDE = 8, HIGH = 12;
const SPRING = 7.2;

export function arch(inset = 0): P2[] {
  const h = WIDE / 2, c = ((HIGH - SPRING) ** 2 - h * h) / (2 * h), R = c + h - inset, out: P2[] = [[-h + inset, inset], [h - inset, inset]];
  const end = Math.acos(c / R);
  for (let i = 0; i <= 14; i++) out.push([-c + Math.cos((i / 14) * end) * R, SPRING + Math.sin((i / 14) * end) * R]);
  for (let i = 13; i >= 0; i--) out.push([c - Math.cos((i / 14) * end) * R, SPRING + Math.sin((i / 14) * end) * R]);
  return out;
}
const oval = (x: number, y: number, rx: number, ry = rx, n = 28): P2[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * rx, y + Math.sin((i / n) * Math.PI * 2) * ry]);
const rect = (x: number, y: number, w: number, h: number): P2[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const both = (p: P2[]): P2[][] => [p, p.map(([x, y]): P2 => [-x, y]).reverse()];
/** a stroke that gets thinner */
function snake(points: P2[], r: (t: number) => number, n = 40): P2[] {
  const c = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0))), left: P2[] = [], right: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const p = c.getPointAt(i / n), d = c.getTangentAt(i / n), k = r(i / n);
    left.push([p.x - d.y * k, p.y + d.x * k]);
    right.push([p.x + d.y * k, p.y - d.x * k]);
  }
  return [...left, ...right.reverse()];
}

export const COLORS = { deep: 0, sky: 1, ruby: 2, amber: 3, leaf: 4, violet: 5, milk: 6, coal: 7, skin: 8, halo: 9 } as const;
interface Region { poly: P2[]; color: number; /** which part of the spectrum lights it */ band: (x: number, y: number) => number }
const at = (b: number) => () => b, turn = (cx: number, cy: number) => (x: number, y: number) => ((Math.atan2(x - cx, y - cy) / Math.PI + 1) / 2) * 23.9;
const C = COLORS;

export const FIGURES = ['CAT', 'ROBOT', 'DRAGON'] as const;
const border: Region = { poly: arch(0.42), color: C.deep, band: (_x, y) => (y / HIGH) * 23 };
const DRAWN: Region[][] = [
  [
    border,
    { poly: oval(0, 6.9, 3.45), color: C.halo, band: turn(0, 6.9) }, { poly: oval(0, 6.9, 2.85), color: C.sky, band: at(4) },
    // robe and stole
    { poly: [[-3, 0.42], [3, 0.42], [2.5, 3.2], [1.5, 4.9], [-1.5, 4.9], [-2.5, 3.2]], color: C.ruby, band: at(1) }, ...both([[0.35, 0.42], [1.15, 0.42], [1.2, 4.8], [0.5, 4.9]]).map((poly) => ({ poly, color: C.amber, band: at(8) })),
    // the record it holds
    { poly: oval(0, 2.45, 1.25), color: C.coal, band: at(0) }, { poly: oval(0, 2.45, 0.5), color: C.amber, band: at(0) },
    ...both(oval(1.15, 1.85, 0.4, 0.36, 14)).map((poly) => ({ poly, color: C.skin, band: at(3) })),
    // ears, face, headphones
    ...both([[0.5, 8.0], [2.15, 7.0], [2.05, 9.9]]).map((poly) => ({ poly, color: C.skin, band: at(6) })), ...both([[1.05, 8.2], [1.8, 7.7], [1.78, 9.1]]).map((poly) => ({ poly, color: C.ruby, band: at(6) })),
    { poly: oval(0, 6.6, 2.15, 1.75), color: C.skin, band: at(5) },
    { poly: snake([[-2.25, 6.8], [-1.7, 8.3], [0, 8.95], [1.7, 8.3], [2.25, 6.8]], () => 0.2), color: C.violet, band: at(2) }, ...both(oval(2.3, 6.45, 0.45, 0.85, 18)).map((poly) => ({ poly, color: C.violet, band: at(2) })),
    ...both(oval(0.88, 6.95, 0.62, 0.62, 18)).map((poly) => ({ poly, color: C.milk, band: at(12) })), ...both(oval(0.88, 6.95, 0.24, 0.48, 10)).map((poly) => ({ poly, color: C.coal, band: at(12) })),
    { poly: [[-0.3, 6.2], [0.3, 6.2], [0, 5.85]], color: C.ruby, band: at(9) }, { poly: oval(0, 5.4, 0.55, 0.3, 12), color: C.ruby, band: at(9) },
  ],
  [
    border,
    ...Array.from({ length: 12 }, (_, i): Region => {
      const a = (i / 12) * Math.PI * 2, b = a + Math.PI / 12;
      return { poly: [[0, 6.4], [Math.sin(a) * 9, 6.4 + Math.cos(a) * 9], [Math.sin(b) * 9, 6.4 + Math.cos(b) * 9]], color: i % 2 ? C.sky : C.leaf, band: at(i * 2) };
    }),
    { poly: [[0, 3.1], [3.2, 6.9], [0, 10.7], [-3.2, 6.9]], color: C.halo, band: turn(0, 6.9) },
    ...both([[1.7, 4.9], [2.7, 4.5], [2.9, 1.7], [2.2, 1.7], [1.9, 3.7]]).map((poly) => ({ poly, color: C.violet, band: at(3) })), ...both(oval(2.55, 1.4, 0.42, 0.42, 14)).map((poly) => ({ poly, color: C.amber, band: at(3) })),
    { poly: [[-1.4, 0.42], [1.4, 0.42], [1.9, 5.1], [-1.9, 5.1]], color: C.violet, band: at(1) },
    ...Array.from({ length: 6 }, (_, i): Region => ({ poly: rect(-1.26 + i * 0.42, 1.3, 0.42, 2.1), color: i % 2 ? C.leaf : C.amber, band: (_x, y) => i * 4 + (y > 2.4 ? 2 : 0) })),
    { poly: [[0, 3.6], [0.6, 4.25], [0.45, 4.7], [0.15, 4.72], [0, 4.5], [-0.15, 4.72], [-0.45, 4.7], [-0.6, 4.25]], color: C.ruby, band: at(0) },
    { poly: rect(-0.4, 5.1, 0.8, 0.5), color: C.coal, band: at(2) }, { poly: rect(-1.45, 5.6, 2.9, 2.4), color: C.milk, band: at(5) }, { poly: rect(-0.08, 8, 0.16, 0.9), color: C.coal, band: at(18) }, { poly: oval(0, 9.1, 0.3, 0.3, 12), color: C.ruby, band: at(0) },
    ...both(oval(0.65, 7.1, 0.46, 0.46, 16)).map((poly) => ({ poly, color: C.ruby, band: at(14) })), ...both(oval(0.65, 7.1, 0.2, 0.2, 10)).map((poly) => ({ poly, color: C.amber, band: at(14) })),
    ...Array.from({ length: 5 }, (_, i): Region => ({ poly: rect(-0.9 + i * 0.36, 5.9, 0.36, 0.45), color: i % 2 ? C.coal : C.amber, band: at(8 + i) })),
  ],
  [
    border,
    { poly: oval(0.5, 8.3, 2.3), color: C.halo, band: turn(0.5, 8.3) }, { poly: oval(0.5, 8.3, 1.5), color: C.amber, band: at(0) },
    ...[0, 1, 2].map((i): Region => ({ poly: snake([[-3.6, 1.1 + i * 0.75], [-1.8, 1.55 + i * 0.75], [0, 1.1 + i * 0.75], [1.8, 1.55 + i * 0.75], [3.6, 1.1 + i * 0.75]], () => 0.36), color: i % 2 ? C.sky : C.violet, band: (x) => (x + 4) * 2.9 })),
    ...both([[0.4, 5.3], [3.3, 7.8], [3.3, 6.1], [2.7, 6.2], [2.5, 5.2], [1.8, 5.4], [1.5, 4.5]]).map((poly) => ({ poly, color: C.violet, band: at(7) })),
    { poly: snake([[2.9, 3.2], [1.2, 2.6], [-1.6, 3.2], [-1.9, 4.6], [0.6, 5.2], [1.5, 6.3], [0.2, 7.3], [-1.1, 7.9]], (t) => 0.1 + 0.42 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62) ** 0.8), color: C.ruby, band: (x, y) => (y - 2) * 3 + x * 0.3 },
    { poly: [[-0.4, 8.7], [-1.2, 8.75], [-2.7, 8.05], [-2.6, 7.75], [-1.6, 7.75], [-2.5, 7.2], [-2.3, 7.0], [-0.9, 7.3], [-0.3, 7.7]], color: C.ruby, band: at(10) }, ...[0, 0.35].map((d): Region => ({ poly: [[-0.6 + d, 8.6], [-0.3 + d, 8.6], [0.5 + d, 9.7]], color: C.milk, band: at(16) })),
    { poly: oval(-1.35, 8.3, 0.17, 0.15, 8), color: C.amber, band: at(16) }, { poly: [[-2.6, 7.65], [-3.55, 8.4], [-3.45, 7.6], [-3.6, 6.7]], color: C.amber, band: at(20) },
  ],
];

const inside = (p: P2[], x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
  return hit;
};
/** what is left of a convex shape on one side of a line */
function cut(p: P2[], mx: number, my: number, nx: number, ny: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], da = (a[0] - mx) * nx + (a[1] - my) * ny, db = (b[0] - mx) * nx + (b[1] - my) * ny;
    if (da <= 0) out.push(a);
    if (da < 0 !== db < 0 && da !== db) out.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]);
  }
  return out;
}

export interface Shard { x: number; y: number; poly: P2[]; color: number; band: number; /** per edge: does the colour change here? there the lead is thick */ edge: boolean[] }
/**
 * Cuts a picture into shards. Seeds stand in pairs on both sides of every outline, so the cut
 * between them follows the drawing the way lead does.
 */
export function cutGlass(figure: number): Shard[] {
  const regions = DRAWN[figure], frame = arch(), seeds: P2[] = [];
  let r = 7 + figure;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, near = (x: number, y: number, d: number) => seeds.some(([a, b]) => (a - x) ** 2 + (b - y) ** 2 < d * d);
  rnd();
  for (const { poly } of [...regions].reverse()) {
    const len = poly.reduce((s, p, i) => s + Math.hypot(p[0] - poly[(i + 1) % poly.length][0], p[1] - poly[(i + 1) % poly.length][1]), 0), n = Math.max(6, Math.round(len / 0.44)), step = len / n, off = Math.min(0.13, step * 0.32);
    let left = step / 2;
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; left < l; left += step) {
        const x = a[0] + ((b[0] - a[0]) * left) / l, y = a[1] + ((b[1] - a[1]) * left) / l, nx = (b[1] - a[1]) / l, ny = (a[0] - b[0]) / l, pair: P2[] = [[x + nx * off, y + ny * off], [x - nx * off, y - ny * off]];
        if (pair.every(([u, v]) => inside(frame, u, v) && !near(u, v, off * 1.7))) seeds.push(...pair);
      }
      left -= l;
    });
  }
  for (let i = 0; i < 5000; i++) {
    const x = (rnd() - 0.5) * WIDE, y = rnd() * HIGH;
    if (inside(frame, x, y) && !near(x, y, 0.4)) seeds.push([x, y]);
  }
  const shards = seeds.map(([x, y]) => {
    let poly = frame;
    for (const [a, b] of seeds.filter((s) => s[0] !== x || s[1] !== y).map((s) => [s, (s[0] - x) ** 2 + (s[1] - y) ** 2] as const).filter((s) => s[1] < 4).sort((p, q) => p[1] - q[1]).map((s) => s[0])) {
      if (Math.max(...poly.map((p) => Math.hypot(p[0] - x, p[1] - y))) * 2 < Math.hypot(a - x, b - y)) break;
      poly = cut(poly, (a + x) / 2, (b + y) / 2, a - x, b - y);
    }
    // the last shape drawn over this place gives the colour; outside the border it is a red and gold band
    let color: number = Math.floor((x + y) / 0.6) % 2 ? C.ruby : C.amber, band = (y / HIGH) * 23;
    for (const g of regions) if (inside(g.poly, x, y)) {
      color = g.color;
      band = g.band(x, y);
    }
    return { x, y, poly, color, band: Math.min(23, Math.max(0, band)), edge: [] as boolean[] };
  });
  for (const s of shards) s.edge = s.poly.map((a, i) => {
    const b = s.poly[(i + 1) % s.poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (a[0] + b[0]) / 2 + ((b[1] - a[1]) / l) * 0.02, y = (a[1] + b[1]) / 2 + ((a[0] - b[0]) / l) * 0.02;
    let next = s, best = 1e9;
    for (const q of shards) {
      const d = (q.x - x) ** 2 + (q.y - y) ** 2;
      if (d < best) [best, next] = [d, q];
    }
    return next === s || next.color !== s.color;
  });
  return shards;
}

/** all shards of one window in one mesh; aCell = middle, number (0..1), chance; aGlass = colour, band, distance to the lead */
export function glassGeometry(shards: Shard[], thick = 0.07) {
  const pos: number[] = [], nor: number[] = [], cell: number[] = [], glass: number[] = [];
  shards.forEach(({ x, y, poly, color, band, edge }, k) => {
    const id = (k + 0.5) / shards.length, chance = ((k + 1) * 0.61803) % 1, put = (px: number, py: number, pz: number, n: number[], lead: number) => {
      pos.push(px, py, pz);
      nor.push(n[0], n[1], n[2]);
      cell.push(x, y, id, chance);
      glass.push(color, band, lead);
    };
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1e-4) return;
      const n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l, 0], d = Math.abs((a[0] - cx) * n[0] + (a[1] - cy) * n[1]) * (edge[i] ? 0.62 : 2.6);
      for (const s of [1, -1]) {
        put(cx - x, cy - y, (s * thick) / 2, [0, 0, s], d);
        for (const p of s > 0 ? [a, b] : [b, a]) put(p[0] - x, p[1] - y, (s * thick) / 2, [0, 0, s], 0);
      }
      for (const [p, s] of [[a, 1], [a, -1], [b, 1], [b, 1], [a, -1], [b, -1]] as const) put(p[0] - x, p[1] - y, (s * thick) / 2, n, -1);
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aCell', new THREE.Float32BufferAttribute(cell, 4));
  g.setAttribute('aGlass', new THREE.Float32BufferAttribute(glass, 3));
  return g;
}
