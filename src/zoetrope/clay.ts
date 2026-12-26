import * as THREE from 'three';

/** A tapered capsule: the only thing the figures are modelled from. */
export type Limb = [ax: number, ay: number, az: number, bx: number, by: number, bz: number, ra: number, rb: number];

const limbDist = (l: Limb, x: number, y: number, z: number) => {
  const bx = l[3] - l[0], by = l[4] - l[1], bz = l[5] - l[2], px = x - l[0], py = y - l[1], pz = z - l[2];
  const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9)));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (l[6] + (l[7] - l[6]) * h);
};

/** Melt the limbs together (radius `k`) and skin them with surface nets of cell size `cell`. */
export function clay(limbs: Limb[], k: number, cell: number): THREE.BufferGeometry {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const l of limbs)
    for (let e = 0; e < 2; e++)
      for (let c = 0; c < 3; c++) {
        lo[c] = Math.min(lo[c], l[e * 3 + c] - l[6 + e]);
        hi[c] = Math.max(hi[c], l[e * 3 + c] + l[6 + e]);
      }
  const pad = cell * 2 + k * 0.25;
  const n = lo.map((v, c) => Math.ceil((hi[c] - v + pad * 2) / cell) + 1);
  const at = (i: number, c: number) => lo[c] - pad + i * cell;
  const [nx, ny, nz] = n, id = (x: number, y: number, z: number) => x + nx * (y + ny * z);
  const f = new Float32Array(nx * ny * nz).fill(1), cellVert = new Int32Array(nx * ny * nz).fill(-1);
  // each limb only touches the cells it can reach
  for (const l of limbs) {
    const from = [0, 1, 2].map((c) => Math.max(0, Math.floor((Math.min(l[c] - l[6], l[c + 3] - l[7]) - k - lo[c] + pad) / cell) - 2));
    const to = [0, 1, 2].map((c) => Math.min(n[c] - 1, Math.ceil((Math.max(l[c] + l[6], l[c + 3] + l[7]) + k - lo[c] + pad) / cell) + 2));
    for (let z = from[2]; z <= to[2]; z++) for (let y = from[1]; y <= to[1]; y++) for (let x = from[0]; x <= to[0]; x++) {
      const i = id(x, y, z), d = f[i], e = limbDist(l, at(x, 0), at(y, 1), at(z, 2)), h = Math.max(k - Math.abs(d - e), 0) / k;
      f[i] = Math.min(d, e) - h * h * k * 0.25;
    }
  }

  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    let cx = 0, cy = 0, cz = 0, hits = 0;
    for (let a = 0; a < 8; a++)
      for (let axis = 0; axis < 3; axis++) {
        const bit = 1 << axis;
        if (a & bit) continue;
        const ax = a & 1, ay = (a >> 1) & 1, az = a >> 2, b = a | bit;
        const fa = f[id(x + ax, y + ay, z + az)], fb = f[id(x + (b & 1), y + ((b >> 1) & 1), z + (b >> 2))];
        if (fa < 0 === fb < 0) continue;
        const t = fa / (fa - fb);
        cx += ax + (axis === 0 ? t : 0);
        cy += ay + (axis === 1 ? t : 0);
        cz += az + (axis === 2 ? t : 0);
        hits++;
      }
    if (!hits) continue;
    const g = new THREE.Vector3();
    for (let a = 0; a < 8; a++) {
      const v = f[id(x + (a & 1), y + ((a >> 1) & 1), z + (a >> 2))];
      g.x += a & 1 ? v : -v;
      g.y += (a >> 1) & 1 ? v : -v;
      g.z += a >> 2 ? v : -v;
    }
    g.normalize();
    cellVert[id(x, y, z)] = pos.length / 3;
    pos.push(at(x + cx / hits, 0), at(y + cy / hits, 1), at(z + cz / hits, 2));
    nor.push(g.x, g.y, g.z);
  }
  // one quad around every grid edge that crosses the surface
  const step = [1, nx, nx * ny];
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const o = id(x, y, z);
    for (let axis = 0; axis < 3; axis++) {
      const inside = f[o] < 0;
      if (inside === f[o + step[axis]] < 0) continue;
      const u = step[(axis + 1) % 3], v = step[(axis + 2) % 3];
      const q = [cellVert[o], cellVert[o - u], cellVert[o - u - v], cellVert[o - v]];
      if (!inside) q.reverse();
      idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}
