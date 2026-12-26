import { approach, smoothstep } from '../util/math';

export const ABYSS = {
  period: 40,
  halfWidth: 6,
  swayX: 2.5,
  swayY: 0.6,
  diverY: 1.8,
  corridor: 2.2,
  lampDeg: 24,
  sigma: [0.42, 0.085, 0.06],
  fogCalm: 1,
  fogBuild: 1.7,
  fogClear: 0.3,
  minFishGap: 0.9,
  minEelGap: 3,
} as const;

const K = (2 * Math.PI) / ABYSS.period;

export const axisX = (z: number) => ABYSS.swayX * Math.sin(K * z);
export const axisY = (z: number) => ABYSS.diverY + ABYSS.swayY * Math.sin(2 * K * z + 1);

// GLSL twin in src/abyss/shaders.ts must stay identical.
export const floorY = (x: number, z: number) =>
  0.25 * Math.sin(0.9 * x + 3 * K * z) * Math.cos(0.6 * x - 2 * K * z) +
  7 * smoothstep(ABYSS.halfWidth - 1.5, ABYSS.halfWidth + 1, Math.abs(x - axisX(z)));

export interface SwimInput {
  level: number;
  bass: number;
  kick: number;
  buildup: number;
  drop: number;
}

/** Diver kicks forward against a music-driven current; s is distance along the canyon. */
export class Swim {
  s = 0;
  speed = 0;
  effort = 0;
  current = 0;
  peakLap = 0;

  get lap() {
    return Math.floor(this.s / ABYSS.period);
  }

  // Ratchets on the furthest lap ever reached, so being pushed back never calms the scene.
  get weird() {
    return Math.min(1, this.peakLap / 6);
  }

  update(a: SwimInput, dt: number) {
    dt = Math.min(dt, 0.1);
    this.effort = 0.55 + 0.45 * a.level + 0.3 * a.kick;
    // Drop flips the current into a tailwind.
    this.current = a.drop > 0.05 ? -3.5 * a.drop : 0.55 + 0.7 * a.bass + 0.5 * a.buildup;
    this.speed = approach(this.speed, 1.5 * this.effort - this.current, dt, 0.6);
    this.s += this.speed * dt;
    this.peakLap = Math.max(this.peakLap, this.lap);
  }
}
