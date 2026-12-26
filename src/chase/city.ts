import { CITY } from './route';

/**
 * Deterministic night-city generator: every block and every street segment is a pure function of its grid index,
 * so the city rebuilt around the runner is always the same city. Lamp positions are shared with the lighting shader.
 */

const B = CITY.block;
/** curb line, distance from a street centre line */
export const CURB = CITY.street / 2;
/** building line: sidewalk runs from the curb to here */
export const WALK = 8.5;
/** street lamps: every 20 m, first one 10 m after the intersection, pole on the sidewalk, head over the parking lane */
export const LAMP = { every: 20, first: 10, pole: 6.5, head: 5.0, y: 6.0 };
/** parked car centre line */
export const PARK = 4.9;

/** material ids, read by the box shader */
export const M = {
  GLASS: 0, OFFICE: 1, BRICK: 2, SHOP: 3, ROOF: 4, WALK: 5, LOW: 6, TALL: 7,
  CAR: 8, CABIN: 9, METAL: 10, LAMP: 11, SIGNAL: 12, EMIT: 13, SIGN: 14, TRIM: 15,
} as const;

export interface Box {
  x: number; y: number; z: number;
  sx: number; sy: number; sz: number;
  m: number;
  /** per-box variation 0..1 (emission strength for EMIT) */
  seed: number;
  /** cylinders only: axis of the cylinder */
  axis?: 'x' | 'y' | 'z';
}

export function hash(i: number, j: number, k: number) {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const box = (out: Box[], x: number, y0: number, z: number, sx: number, sy: number, sz: number, m: number, seed: number) =>
  out.push({ x, y: y0 + sy / 2, z, sx, sy, sz, m, seed });

/** block between street lines i, i+1 (x) and j, j+1 (z): sidewalk slab and up to four buildings */
export function blockBoxes(i: number, j: number, out: Box[], cyl: Box[]) {
  const x0 = i * B, z0 = j * B;
  box(out, x0 + B / 2, 0, z0 + B / 2, B - 2 * CURB, 0.15, B - 2 * CURB, M.WALK, hash(i, j, 1));
  const lot = (B - 2 * WALK) / 2;
  for (let row = 0; row < 2; row++) {
    const merged = hash(i, j, 50 + row) < 0.3;
    const lz = z0 + WALK + row * lot;
    if (merged) building(x0 + WALK, lz, lot * 2, lot, hash(i, j, 60 + row), out, cyl);
    else for (let col = 0; col < 2; col++) building(x0 + WALK + col * lot, lz, lot, lot, hash(i, j, 70 + row * 2 + col), out, cyl);
  }
}

/** one building on the lot [x, x+w] × [z, z+d] */
function building(x: number, z: number, w: number, d: number, seed: number, out: Box[], cyl: Box[]) {
  const r = (k: number) => hash(Math.floor(seed * 1e6), k, 7);
  const t = r(0);
  if (t < 0.07) return; // empty lot: a gap in the street wall
  const inset = r(1) * 0.5;
  const cx = x + w / 2, cz = z + d / 2;
  let fw = w - inset * 2, fd = d - inset * 2;
  if (t > 0.8) {
    // low-rise shop
    const h = 5 + r(2) * 4;
    box(out, cx, 0, cz, fw, h, fd, M.SHOP, r(3));
    roofGear(cx, h, cz, fw, fd, r, out, cyl, false);
    if (r(4) < 0.5) {
      // rooftop billboard on two legs
      const bw = Math.min(fw - 2, 6.5);
      box(out, cx - bw / 3, h, cz, 0.2, 2.2, 0.2, M.METAL, 0);
      box(out, cx + bw / 3, h, cz, 0.2, 2.2, 0.2, M.METAL, 0);
      box(out, cx, h + 2.2, cz, bw, 2.6, 0.25, M.SIGN, r(5));
    }
    return;
  }
  const mat = t < 0.32 ? M.BRICK : t < 0.56 ? M.OFFICE : M.GLASS;
  const H = mat === M.BRICK ? 10 + r(2) * 12 : mat === M.OFFICE ? 16 + r(2) * 22 : 28 + Math.pow(r(2), 1.4) * 50;
  const podium = mat === M.GLASS ? 6 : 4.2;
  box(out, cx, 0, cz, fw, podium, fd, M.SHOP, r(3));
  // body with setbacks: tall towers step in toward the top
  const tiers: [number, number][] = [[podium, H]];
  if (mat !== M.BRICK && H > 30 && Math.min(fw, fd) > 8) tiers[0][1] = H * (0.6 + r(6) * 0.15);
  if (tiers[0][1] < H) tiers.push([tiers[0][1], H > 55 ? H * 0.88 : H]);
  if (H > 55 && tiers.length === 2) tiers.push([H * 0.88, H]);
  let top = podium;
  tiers.forEach(([y0, y1], k) => {
    const shrink = k === 0 ? (mat === M.BRICK ? 0 : 0.25) : 1.2 + r(10 + k) * 1.6;
    fw = Math.max(4, fw - shrink * 2);
    fd = Math.max(4, fd - shrink * 2);
    box(out, cx, y0, cz, fw, y1 - y0, fd, mat, r(20 + k));
    top = y1;
  });
  if (mat !== M.GLASS) box(out, cx, top, cz, fw, 0.6, fd, M.TRIM, r(30)); // parapet
  roofGear(cx, top + (mat !== M.GLASS ? 0.6 : 0), cz, fw, fd, r, out, cyl, mat === M.BRICK);
  if (mat === M.GLASS && r(31) < 0.6) {
    const ah = 5 + r(32) * 9;
    box(out, cx, top, cz, 0.25, ah, 0.25, M.METAL, 0);
    box(out, cx, top + ah, cz, 0.4, 0.4, 0.4, M.EMIT, 2); // aircraft warning light
  }
}

function roofGear(cx: number, y: number, cz: number, fw: number, fd: number, r: (k: number) => number, out: Box[], cyl: Box[], tank: boolean) {
  const n = 1 + Math.floor(r(40) * 3);
  for (let k = 0; k < n; k++) {
    const sx = 1.4 + r(41 + k) * 1.2, sz = 1.2 + r(44 + k) * 1.0, sy = 0.9 + r(47 + k) * 0.8;
    const px = cx + (r(50 + k) - 0.5) * Math.max(0, fw - sx - 2), pz = cz + (r(53 + k) - 0.5) * Math.max(0, fd - sz - 2);
    box(out, px, y, pz, sx, sy, sz, M.ROOF, r(56 + k));
  }
  if (tank && fw > 5 && fd > 5) {
    // water tank on four legs
    const tx = cx + (fw / 2 - 2) * (r(60) < 0.5 ? -1 : 1), tz = cz + (fd / 2 - 2) * (r(61) < 0.5 ? -1 : 1);
    for (const [ox, oz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) box(out, tx + ox, y, tz + oz, 0.14, 1.6, 0.14, M.METAL, 0);
    cyl.push({ x: tx, y: y + 1.6 + 1.2, z: tz, sx: 2.6, sy: 2.4, sz: 2.6, m: M.ROOF, seed: r(62), axis: 'y' });
  }
}

/** all lamp head positions [x, z] for street lines inside [lo, hi] (both axes) */
export function lampPositions(lo: number, hi: number) {
  const out: [number, number][] = [];
  for (let line = Math.ceil(lo / B); line <= Math.floor(hi / B); line++)
    for (let a = Math.ceil((lo - LAMP.first) / LAMP.every) * LAMP.every + LAMP.first; a <= hi; a += LAMP.every)
      for (const s of [-1, 1]) {
        out.push([line * B + s * LAMP.head, a]);
        out.push([a, line * B + s * LAMP.head]);
      }
  return out;
}

/** street furniture for the node (i, j) and its two segments (+x and +z): lamps, traffic lights, parked cars, bins */
export function streetBoxes(i: number, j: number, out: Box[], cyl: Box[]) {
  const X = i * B, Z = j * B;
  // traffic lights on two opposite corners
  for (const s of [-1, 1]) {
    const px = X + s * 6.7, pz = Z + s * 6.7;
    box(out, px, 0, pz, 0.16, 4.4, 0.16, M.METAL, 0);
    box(out, px, 3.7, pz, 0.38, 1.05, 0.38, M.SIGNAL, hash(i, j, 3 + s));
  }
  for (const axis of ['x', 'z'] as const) {
    // place along the segment: u along the street, w across it (lateral)
    const at = (u: number, w: number) => (axis === 'x' ? [X + u, Z + w] : [X + w, Z + u]);
    const size = (lu: number, lw: number) => (axis === 'x' ? [lu, lw] : [lw, lu]);
    const k0 = axis === 'x' ? 100 : 200;
    for (const s of [-1, 1]) {
      for (const u of [LAMP.first, LAMP.first + LAMP.every]) {
        const [px, pz] = at(u, s * LAMP.pole);
        box(out, px, 0, pz, 0.18, LAMP.y + 0.1, 0.18, M.METAL, 0);
        const arm = LAMP.pole - LAMP.head;
        const [ax, az] = at(u, s * (LAMP.pole - arm / 2));
        const [asx, asz] = size(0.1, arm);
        box(out, ax, LAMP.y + 0.02, az, asx, 0.08, asz, M.METAL, 0);
        const [hx, hz] = at(u, s * LAMP.head);
        const [hsx, hsz] = size(0.34, 0.72);
        out.push({ x: hx, y: LAMP.y, z: hz, sx: hsx, sy: 0.14, sz: hsz, m: M.LAMP, seed: hash(i, j, k0 + u + s) });
      }
      // parked cars in four slots
      for (let slot = 0; slot < 4; slot++) {
        const h = hash(i, j, k0 + 10 + slot * 2 + (s > 0 ? 1 : 0));
        if (h > 0.42) continue;
        const u = 11.4 + slot * 5.8;
        car(at, size, u, s, h, out, cyl);
      }
      if (hash(i, j, k0 + 40 + s) < 0.5) {
        const [bx, bz] = at(14 + hash(i, j, k0 + 42 + s) * 12, s * 7.2);
        box(out, bx, 0.15, bz, 0.55, 0.95, 0.55, M.METAL, 0.5);
      }
    }
  }
}

type At = (u: number, w: number) => number[];
function car(at: At, size: (lu: number, lw: number) => number[], u: number, s: number, h: number, out: Box[], cyl: Box[]) {
  const dir = s; // parked with the traffic: front points +u on the +side, -u on the -side
  const [cx, cz] = at(u, s * PARK);
  const [bsx, bsz] = size(4.4, 1.8);
  out.push({ x: cx, y: 0.25 + 0.36, z: cz, sx: bsx, sy: 0.72, sz: bsz, m: M.CAR, seed: h * 2.38 });
  const [kx, kz] = at(u - dir * 0.25, s * PARK);
  const [ksx, ksz] = size(2.3, 1.6);
  out.push({ x: kx, y: 0.97 + 0.3, z: kz, sx: ksx, sy: 0.6, sz: ksz, m: M.CABIN, seed: h * 2.38 });
  const lit = h < 0.12 ? 0.9 : 0; // a few with the lights on
  for (const w of [-0.62, 0.62]) {
    const [fx, fz] = at(u + dir * 2.2, s * PARK + w);
    const [lsx, lsz] = size(0.06, 0.34);
    out.push({ x: fx, y: 0.78, z: fz, sx: lsx, sy: 0.12, sz: lsz, m: M.EMIT, seed: lit });
    const [bx, bz] = at(u - dir * 2.2, s * PARK + w);
    out.push({ x: bx, y: 0.78, z: bz, sx: lsx, sy: 0.12, sz: lsz, m: M.EMIT, seed: 1 + lit });
  }
  for (const du of [-1.4, 1.4])
    for (const w of [-0.82, 0.82]) {
      const [wx, wz] = at(u + du, s * PARK + w);
      cyl.push({ x: wx, y: 0.34, z: wz, sx: 0.68, sy: 0.24, sz: 0.68, m: M.METAL, seed: 0.2, axis: at(0, 1)[0] !== at(0, 0)[0] ? 'x' : 'z' });
    }
}
