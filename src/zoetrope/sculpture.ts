import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clay, type Limb } from './clay';
import { ballHeight, bird, fish, hand, horse } from './figures';

const TAU = Math.PI * 2;
export const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export interface Tier {
  name: 'HORSES' | 'FISH' | 'HANDS' | 'BIRDS' | 'BLOOM';
  /** turn between two flashes; every figure lands where its neighbour stood */
  slot: number;
  y: number;
  r: number;
  clay: THREE.BufferGeometry;
  /** the coloured parts */
  ink: THREE.BufferGeometry;
}

/** stand a local figure (x forward) on the ring, heading along it */
const seat = (g: THREE.BufferGeometry, an: number, r: number) => g.applyMatrix4(new THREE.Matrix4().makeRotationY(-an).multiply(new THREE.Matrix4().makeTranslation(0, 0, r)));
const bare = (g: THREE.BufferGeometry) => {
  g.deleteAttribute('uv');
  return g;
};
const disc = (r: number, h: number, y: number) => bare(new THREE.CylinderGeometry(r, r, h, 96).translate(0, y, 0));

/** `n` slots, `loop` poses: neighbours are one pose apart, so one flash later each slot shows the next pose */
function* ring(n: number, loop: number, r: number, figure: (p: number) => Limb[], k: number, cell: number, y = 0): Generator<void, THREE.BufferGeometry[]> {
  const poses: (THREE.BufferGeometry | null)[] = [];
  for (let i = 0; i < loop; i++) {
    const l = figure(i / loop);
    poses.push(l.length ? clay(l, k, cell).translate(0, y, 0) : null);
    yield;
  }
  const out: THREE.BufferGeometry[] = [];
  // the ring turns forward by one slot, so the pose in a slot comes from the slot behind it
  for (let i = 0; i < n; i++) {
    const g = poses[(((-i % loop) + loop) % loop)];
    if (g) out.push(seat(g.clone(), (i / n) * TAU, r));
  }
  return out;
}

/** a ring of water: two swells that travel because the ring turns */
function waves(r: number, n: number, loop: number) {
  const pts = 192, rows = 9, pos: number[] = [], idx: number[] = [], crests = n / loop;
  for (let i = 0; i <= pts; i++)
    for (let j = 0; j < rows; j++) {
      const an = (i / pts) * TAU, u = j / (rows - 1), edge = Math.sin(u * Math.PI);
      const h = 0.14 + edge * (0.14 + 0.13 * Math.sin(an * crests + u * 2)) + edge * 0.05 * Math.sin(an * 24 + u * 9);
      const rr = r - 0.55 + u * 1.1;
      pos.push(Math.sin(an) * rr, h, Math.cos(an) * rr);
    }
  for (let i = 0; i < pts; i++) for (let j = 0; j < rows - 1; j++) {
    const a = i * rows + j, b = a + rows;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** golden-angle dome (after John Edmark): turned by the golden angle, scale i moves to where i+1 was, and it blooms */
function bloom(count: number) {
  const white: THREE.BufferGeometry[] = [], ink: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const u = i / count, an = i * GOLDEN, tilt = 1.62 * Math.sqrt(u), s = 0.06 + 0.34 * Math.sin(Math.min(1, u * 1.25) * Math.PI * 0.62), R = 1.25;
    const m = new THREE.Matrix4().makeRotationY(an).multiply(new THREE.Matrix4().makeRotationX(tilt)).multiply(new THREE.Matrix4().makeTranslation(0, R, 0));
    const open = 0.55 - u * 0.95;
    const petal = bare(new THREE.SphereGeometry(1, 10, 8)).scale(s * 0.52, s * 0.17, s).translate(0, 0, s * 0.45).rotateX(-open - 0.35).applyMatrix4(m);
    const seed = bare(new THREE.SphereGeometry(s * 0.2, 8, 6)).translate(0, s * 0.62 * Math.sin(open + 0.35) + 0.03, s * 1.1).applyMatrix4(m);
    white.push(petal);
    ink.push(seed);
  }
  white.push(bare(new THREE.SphereGeometry(1.2, 48, 32)));
  return { clay: merge(white), ink: merge(ink) };
}

const merge = (g: THREE.BufferGeometry[]) => mergeGeometries(g)!;

export const FLASHES = 12; // per beat
export const STOREY = 9.4;

/** Takes about a second in all, so it yields after every figure: run one step per frame. */
export function* sculpt(): Generator<void, Tier[]> {
  const base = [disc(5.0, 0.16, -0.08), bare(new THREE.CylinderGeometry(0.34, 0.34, 7.2, 32).translate(0, 3.6, 0))];
  // strobe dots on the rim, as on a turntable: they stand still while the lock holds
  const dots = [0, 1].flatMap((row) => Array.from({ length: 96 - row * 24 }, (_, i) => bare(new THREE.SphereGeometry(0.045, 8, 6)).applyMatrix4(new THREE.Matrix4().makeRotationY((i / (96 - row * 24)) * TAU).multiply(new THREE.Matrix4().makeTranslation(0, -0.05 - row * 0.12 + 0.03, 5.02)))));
  const balls = Array.from({ length: 20 }, (_, i) => seat(bare(new THREE.SphereGeometry(0.13, 20, 14)).translate(0, ballHeight(((20 - i) % 20) / 20), 0), (i / 20) * TAU, 2.35));
  const dome = bloom(220);
  const horses = yield* ring(24, 12, 4.25, horse, 0.055, 0.031);
  const shoal = yield* ring(24, 12, 3.25, fish, 0.09, 0.028, 0.15);
  const hands = yield* ring(20, 20, 2.35, hand, 0.05, 0.027);
  const flock = yield* ring(12, 12, 1.95, bird, 0.035, 0.021);
  return [
    { name: 'HORSES', slot: TAU / 24, y: 0, r: 4.25, clay: merge([...base, ...horses]), ink: merge(dots) },
    { name: 'FISH', slot: TAU / 24, y: 2.25, r: 3.25, clay: merge([disc(3.85, 0.12, 0), ...shoal]), ink: waves(3.25, 24, 12) },
    { name: 'HANDS', slot: TAU / 20, y: 4.25, r: 2.35, clay: merge([disc(2.7, 0.12, 0), ...hands]), ink: merge(balls) },
    { name: 'BIRDS', slot: TAU / 12, y: 6.2, r: 1.95, clay: merge([disc(0.75, 0.1, -0.1), ...flock]), ink: disc(0.6, 0.12, 0) },
    { name: 'BLOOM', slot: GOLDEN, y: 7.35, r: 1.25, clay: dome.clay, ink: dome.ink },
  ];
}
