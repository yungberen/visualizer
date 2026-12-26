import { approach, rng } from '../util/math';
import { ABYSS, axisX, axisY, floorY } from './swim';

export interface Fish {
  x: number; y: number; z: number;
  dx: number; dy: number; dz: number;
  size: number;
  school: 0 | 1 | 2;
}

const N = 360;
const V = [2.2, 3.0, 2.6];
const AVOID = 1.8;

export class Schools {
  readonly fish: Fish[] = [];
  active = 200;
  private off: number[];
  private cz = [0, 0, 0];
  private prevRel = [0, 0, 0];
  private ready = false;
  private wrapped = [false, false, false];
  private cx = [0, 0, 0];
  private cy = [0, 0, 0];
  private ell: number[][] = []; // per-fish ellipsoid offset (unit ball * radii)

  constructor(seed: number) {
    const r = rng(seed);
    this.off = [r() * 60, r() * 60, r() * 60];
    for (let i = 0; i < N; i++) {
      this.fish.push({ x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: -1, size: 0.12 + r() * 0.23, school: (i % 3) as 0 | 1 | 2 });
      let a = 0, b = 0, c = 0;
      do { a = r() * 2 - 1; b = r() * 2 - 1; c = r() * 2 - 1; } while (a * a + b * b + c * c > 1);
      this.ell.push([a * 2.5, b * 1.2, c * 3]);
    }
  }

  centerZ(k: number) {
    return this.cz[k];
  }

  update(t: number, dt: number, diver: { x: number; y: number; z: number }, weird: number) {
    dt = Math.min(dt, 0.1);
    const prevActive = this.ready ? this.active : 0;
    this.active = Math.round(200 + 160 * Math.min(1, Math.max(0, weird)));
    const { wrapped, cx, cy } = this;
    for (let k = 0; k < 3; k++) {
      const m = (((t * V[k] + this.off[k]) % 60) + 60) % 60;
      this.cz[k] = diver.z + 30 - m;
      cx[k] = axisX(this.cz[k]) + 1.2 * Math.sin(0.3 * t + k);
      cy[k] = axisY(this.cz[k]) + 0.8 * Math.sin(0.21 * t + 2 * k);
      const rel = this.cz[k] - diver.z;
      wrapped[k] = rel - this.prevRel[k] > 30; // school respawned far ahead
      this.prevRel[k] = rel;
    }
    const ca = Math.cos(0.15 * t), sa = Math.sin(0.15 * t);
    for (let i = 0; i < this.active; i++) {
      const f = this.fish[i], k = f.school, e = this.ell[i];
      let tx = cx[k] + e[0] * ca + e[2] * sa;
      let ty = cy[k] + e[1];
      let tz = this.cz[k] - e[0] * sa + e[2] * ca;
      let ax = tx - diver.x, ay = ty - diver.y, az = tz - diver.z;
      let d = Math.hypot(ax, ay, az);
      if (d < AVOID) {
        const p = d > 1e-6 ? ((AVOID - d) * 1.6) / d : 0;
        if (d > 1e-6) { tx += ax * p; ty += ay * p; tz += az * p; } else tx += AVOID;
      }
      const ox = f.x, oy = f.y, oz = f.z;
      const snap = wrapped[k] || i >= prevActive; // respawned school or newly activated fish
      f.x = snap ? tx : approach(f.x, tx, dt, 0.25);
      f.y = snap ? ty : approach(f.y, ty, dt, 0.25);
      f.z = snap ? tz : approach(f.z, tz, dt, 0.25);
      // trench clamp, then the diver-gap projection has the last word
      const hx = ABYSS.halfWidth - 0.6, ax0 = axisX(f.z);
      f.x = Math.min(ax0 + hx, Math.max(ax0 - hx, f.x));
      f.y = Math.min(6.9, Math.max(floorY(f.x, f.z) + 0.35, f.y));
      ax = f.x - diver.x; ay = f.y - diver.y; az = f.z - diver.z;
      d = Math.hypot(ax, ay, az);
      if (d < ABYSS.minFishGap) {
        const s = d > 1e-6 ? ABYSS.minFishGap / d : 0;
        f.x = diver.x + (d > 1e-6 ? ax * s : ABYSS.minFishGap);
        f.y = diver.y + ay * s;
        f.z = diver.z + az * s;
        // diver low in the canyon: slide sideways instead of sinking into the floor
        const ymin = floorY(f.x, f.z) + 0.35;
        if (f.y < ymin) {
          f.y = ymin;
          const h0 = Math.hypot(ax, az), h = h0 || 1, ux = h0 ? ax / h : 1, uz = h0 ? az / h : 0, r = Math.sqrt(Math.max(0, ABYSS.minFishGap ** 2 - (ymin - diver.y) ** 2));
          f.x = diver.x + ux * r;
          f.z = diver.z + uz * r;
        }
      }
      const vx = f.x - ox, vy = f.y - oy, vz = f.z - oz, v = Math.hypot(vx, vy, vz);
      if (!snap) { // snap keeps the previous heading
        if (v < 1e-5) { f.dx = 0; f.dy = 0; f.dz = -1; }
        else { f.dx = vx / v; f.dy = vy / v; f.dz = vz / v; }
      }
    }
    this.ready = true;
  }
}
