import * as THREE from 'three';
import type { AudioFeatures } from '../audio/audioEngine';

/** inks of the two-colour print */
export const INKS = ['paper', 'accent', 'accent2', 'dark', 'tint'] as const;
export type Ink = (typeof INKS)[number];

export interface Live { a: AudioFeatures; t: number; beat: number; rise: number }
export interface Card {
  shape: THREE.Shape | THREE.Shape[];
  ink: Ink;
  x: number;
  z: number;
  /** order of standing up, 0..1 */
  late: number;
  /** turn around the vertical */
  yaw?: number;
  /** keeps the card moving once it stands */
  act?: (o: THREE.Object3D, l: Live) => void;
}
export interface Spread { name: string; cards: Card[] }

const poly = (p: number[][]) => new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)));
const rect = (x: number, y: number, w: number, h: number) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
const disc = (x: number, y: number, r: number) => new THREE.Shape().absarc(x, y, r, 0, Math.PI * 2, false) as THREE.Shape;
const spline = (p: number[][]) => new THREE.Shape().splineThru(p.map(([x, y]) => new THREE.Vector2(x, y))) as THREE.Shape;
const mulberry = (s: number) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const band = (l: Live, k: number) => l.a.spectrum[Math.min(127, Math.max(0, Math.round(k)))];

function city(): Spread {
  const r = mulberry(7), cards: Card[] = [];
  const rows = [-2.7, -1.6, -0.5, 0.7];
  rows.forEach((z, row) => {
    for (let i = 0; i < 8; i++) {
      const x = -4.3 + i * 1.23 + (row % 2) * 0.35;
      if (Math.abs(x) < 0.25 || Math.abs(x) > 4.6) continue;
      const w = 0.75 + r() * 0.35, h = (2.5 - row * 0.45) * (0.65 + r() * 0.5), roof = r();
      const s = roof < 0.35 ? poly([[-w / 2, 0], [w / 2, 0], [w / 2, h], [0, h + 0.35], [-w / 2, h]]) : roof < 0.7 ? rect(-w / 2, 0, w, h) : poly([[-w / 2, 0], [w / 2, 0], [w / 2, h * 0.8], [w / 4, h * 0.8], [w / 4, h], [0.03, h], [0.03, h + 0.4], [-0.03, h + 0.4], [-0.03, h], [-w / 4, h], [-w / 4, h * 0.8], [-w / 2, h * 0.8]]);
      const cols = 3, n = Math.floor(h / 0.34);
      for (let c = 0; c < cols; c++) for (let f = 0; f < n - 1; f++) if (r() < 0.75) s.holes.push(new THREE.Path([[0, 0], [0.12, 0], [0.12, 0.17], [0, 0.17]].map(([a, b]) => new THREE.Vector2(-w / 2 + (w / cols) * (c + 0.5) - 0.06 + a, 0.18 + f * 0.33 + b))));
      const bin = 6 + ((x + 4.6) / 9.2) * 100;
      cards.push({ shape: s, ink: (['accent', 'paper', 'tint', 'dark', 'accent2'] as Ink[])[Math.floor(r() * 5)], x, z, late: 0.12 * row + r() * 0.35, act: (o, l) => o.scale.set(1, 0.55 + 0.75 * band(l, bin), 1) });
    }
  });
  cards.push({ shape: disc(0, 3.3, 0.85), ink: 'accent', x: 2.3, z: -3.2, late: 0.5, act: (o, l) => o.scale.setScalar(1 + l.a.kick * 0.12) });
  for (let i = 0; i < 4; i++) {
    const car = spline([[-0.3, 0.08], [-0.28, 0.24], [-0.12, 0.27], [-0.05, 0.4], [0.16, 0.4], [0.24, 0.26], [0.33, 0.2], [0.33, 0.08]]);
    cards.push({ shape: [car, disc(-0.16, 0.08, 0.08), disc(0.2, 0.08, 0.08)], ink: i % 2 ? 'dark' : 'accent2', x: i < 2 ? -2.4 : 2.4, z: 1.7 + (i % 2) * 0.7, late: 0.7 + i * 0.05, act: (o, l) => { o.position.x = Math.sin(l.t * (0.5 + i * 0.13) + i * 1.7) * 1.8; o.position.y = Math.abs(Math.sin(l.beat * Math.PI)) * 0.06; o.scale.x = Math.cos(l.t * (0.5 + i * 0.13) + i * 1.7) > 0 ? 1 : -1; } });
  }
  return { name: 'CITY', cards };
}

function forest(): Spread {
  const r = mulberry(21), cards: Card[] = [];
  for (let row = 0; row < 5; row++)
    for (let i = 0; i < 6; i++) {
      const x = -4.1 + i * 1.65 + (row % 2) * 0.55 + (r() - 0.5) * 0.4;
      if (Math.abs(x) < 0.3 || Math.abs(x) > 4.5) continue;
      if (row > 2 && Math.abs(x) < 2.6) continue; // clearing for the deer
      const h = 2.2 + r() * 1.3, pine = r() < 0.6, pts: number[][] = [[-0.07, 0], [0.07, 0], [0.07, 0.4]];
      let s: THREE.Shape;
      if (pine) {
        for (let k = 0; k < 4; k++) pts.push([0.62 - k * 0.13, 0.4 + (k * (h - 0.4)) / 4], [0.24 - k * 0.05, 0.4 + ((k + 0.95) * (h - 0.4)) / 4]);
        pts.push([0, h + 0.1]);
        for (let k = 3; k >= 0; k--) pts.push([-(0.24 - k * 0.05), 0.4 + ((k + 0.95) * (h - 0.4)) / 4], [-(0.62 - k * 0.13), 0.4 + (k * (h - 0.4)) / 4]);
        pts.push([-0.07, 0.4]);
        s = poly(pts);
      } else s = spline([[-0.08, 0], [-0.06, h * 0.45], [-0.6, h * 0.55], [-0.62, h * 0.85], [0, h], [0.62, h * 0.85], [0.6, h * 0.55], [0.06, h * 0.45], [0.08, 0]]);
      const bin = 10 + r() * 90, ph = r() * 6;
      cards.push({ shape: s, ink: (['dark', 'accent', 'tint', 'accent'] as Ink[])[(row + i) % 4], x, z: -3 + row * 1.15, late: row * 0.1 + r() * 0.25, act: (o, l) => { o.rotation.z = Math.sin(l.beat * Math.PI * 0.5 + ph) * 0.07 * (0.4 + l.a.level) ; o.scale.set(1 + band(l, bin) * 0.18, 0.88 + band(l, bin) * 0.3, 1); } });
    }
  cards.push({ shape: disc(0, 3.4, 0.7), ink: 'paper', x: -2.2, z: -3.3, late: 0.4, act: (o, l) => void (o.position.y = Math.sin(l.t * 0.4) * 0.12) });
  const deer = poly([[-0.55, 0], [-0.47, 0], [-0.42, 0.55], [0.2, 0.55], [0.24, 0], [0.32, 0], [0.36, 0.7], [0.5, 1.05], [0.72, 1.02], [0.76, 1.12], [0.55, 1.27], [0.62, 1.5], [0.78, 1.62], [0.74, 1.67], [0.58, 1.58], [0.6, 1.8], [0.54, 1.8], [0.48, 1.45], [0.42, 1.8], [0.36, 1.78], [0.4, 1.5], [0.22, 1.62], [0.2, 1.55], [0.4, 1.38], [0.36, 1.2], [0.15, 0.85], [-0.5, 0.88], [-0.66, 1.0], [-0.62, 0.8]]);
  for (const [i, x] of [-1.35, 1.3].entries()) cards.push({ shape: deer, ink: i ? 'accent2' : 'dark', x, z: 1.5 + i * 0.5, late: 0.65 + i * 0.12, act: (o, l) => { o.scale.x = i ? -1 : 1; o.position.y = Math.max(0, Math.sin(l.beat * Math.PI + i * Math.PI)) * 0.28 * (0.3 + l.a.bass); o.rotation.z = Math.sin(l.beat * Math.PI + i * Math.PI) * 0.07; } });
  for (let i = 0; i < 6; i++) cards.push({ shape: poly([[0, 0], [0.32, 0.17], [0.1, 0.05], [0, -0.06], [-0.1, 0.05], [-0.32, 0.17]]), ink: i % 2 ? 'accent' : 'dark', x: i < 3 ? -1.6 : 1.6, z: -0.5 + (i % 3) * 0.5, late: 0.8, act: (o, l) => { const k = l.t * 0.55 + i * 1.05; o.position.set(Math.cos(k) * 1.4, 2.9 + Math.sin(k * 1.7) * 0.35, Math.sin(k) * 0.8); o.scale.set(1.2, 0.6 + Math.sin(l.beat * Math.PI * 4 + i) * 0.9, 1); } });
  return { name: 'FOREST', cards };
}

function sea(): Spread {
  const cards: Card[] = [];
  for (let row = 0; row < 7; row++)
    for (const side of [-1, 1]) {
      const n = 7, h = 0.95 - row * 0.09;
      const s = new THREE.Shape();
      s.moveTo(-2.3, 0);
      s.lineTo(-2.3, h * 0.7);
      for (let i = 0; i < n; i++) {
        const x0 = -2.3 + (4.6 * i) / n, w = 4.6 / n;
        s.quadraticCurveTo(x0 + w * 0.55, h * 0.55, x0 + w * 0.72, h);
        s.quadraticCurveTo(x0 + w * 0.8, h * 0.62, x0 + w, h * 0.7);
      }
      s.lineTo(2.3, 0);
      cards.push({ shape: s, ink: (['dark', 'accent', 'tint', 'accent2'] as Ink[])[row % 4], x: side * 2.45, z: -2.9 + row * 0.95, late: row * 0.09, act: (o, l) => { o.position.x = Math.sin(l.beat * Math.PI * 0.5 + row * 1.3) * 0.17; o.scale.y = 0.75 + 0.9 * band(l, 4 + row * 9) + 0.2 * Math.sin(l.t * 1.5 + row); } });
    }
  const whale = spline([[-1.5, 0.35], [-1.25, 0.85], [-0.4, 1.12], [0.6, 0.98], [1.2, 0.62], [1.55, 0.72], [1.9, 1.12], [1.98, 0.75], [1.8, 0.5], [2.0, 0.2], [1.6, 0.36], [1.1, 0.25], [0.2, 0.02], [-1.1, 0.05]]);
  whale.holes.push(new THREE.Path().absarc(-1.02, 0.5, 0.06, 0, Math.PI * 2, true) as THREE.Path);
  // leaps out of the waves once every two bars
  cards.push({ shape: whale, ink: 'paper', x: 1.9, z: -0.45, late: 0.6, act: (o, l) => { const p = (l.beat / 8) % 1, j = Math.sin(Math.min(1, p * 2) * Math.PI); o.position.set(1.8 - p * 2 * 3.4, -1.3 + j * 3.1, 0); o.rotation.z = Math.cos(Math.min(1, p * 2) * Math.PI) * -0.75; } });
  for (let i = 0; i < 3; i++) {
    const boat = [poly([[-0.5, 0.35], [0.5, 0.35], [0.36, 0.05], [-0.36, 0.05]]), poly([[-0.03, 0.4], [-0.03, 1.4], [-0.5, 0.45]]), poly([[0.04, 0.4], [0.04, 1.25], [0.42, 0.45]])];
    cards.push({ shape: boat, ink: i === 1 ? 'accent2' : 'paper', x: [-2.9, 3.1, -1.4][i], z: [-1.45, 1.4, 1.4][i], late: 0.75, act: (o, l) => { o.position.y = 0.3 + 0.5 * band(l, 8 + i * 12); o.rotation.z = Math.sin(l.beat * Math.PI * 0.5 + i * 2) * 0.22; } });
  }
  cards.push({ shape: disc(0, 2.9, 0.95), ink: 'accent', x: -2.0, z: -3.3, late: 0.4, act: (o, l) => o.scale.setScalar(1 + l.a.kick * 0.12) });
  return { name: 'SEA', cards };
}

function dragon(): Spread {
  const r = mulberry(5), cards: Card[] = [], N = 22;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1), rad = 0.34 + 0.5 * Math.sin(Math.min(1, k * 1.5 + 0.08) * Math.PI * 0.62), x = 4.2 - k * 8.0;
    const s: THREE.Shape = poly(Array.from({ length: 18 }, (_, j) => { const an = (j / 18) * Math.PI * 2, spike = j === 4 || j === 5 ? 1.75 : 1; return [Math.cos(an) * rad, Math.sin(an) * rad * spike]; }));
    if (Math.abs(x) < 0.1) continue;
    cards.push({ shape: s, ink: (['accent', 'accent2', 'accent', 'dark'] as Ink[])[i % 4], x, z: 0, yaw: 0.95, late: k * 0.7, act: (o, l) => { o.position.y = 1.35 + 0.75 * Math.sin(l.beat * Math.PI * 0.5 - i * 0.42) + band(l, 6 + i * 4) * 0.55; o.position.z = Math.sin(l.t * 0.8 - i * 0.3) * 1.1; } });
  }
  const headAt = (o: THREE.Object3D, l: Live) => { o.position.y = 1.0 + 0.75 * Math.sin(l.beat * Math.PI * 0.5 - N * 0.42) + band(l, 90) * 0.4; o.position.z = Math.sin(l.t * 0.8 - N * 0.3) * 1.1; };
  const skull = poly([[1.0, 0.1], [1.05, 0.95], [1.45, 1.35], [0.75, 1.15], [0.95, 1.6], [0.35, 1.1], [-0.2, 0.95], [-0.75, 0.8], [-0.95, 0.95], [-1.0, 0.62], [-0.8, 0.5], [0.1, 0.45], [0.3, 0.1]]);
  skull.holes.push(new THREE.Path().absarc(0.12, 0.76, 0.09, 0, Math.PI * 2, true) as THREE.Path);
  cards.push({ shape: skull, ink: 'accent', x: -3.75, z: 0.02, late: 0.85, act: headAt });
  cards.push({ shape: poly([[0.9, 0.3], [0.1, 0.32], [-0.75, 0.12], [-0.72, 0.28], [-0.6, 0.18], [-0.5, 0.33], [-0.35, 0.22], [-0.25, 0.37], [0.3, 0.4]].map(([a, b]) => [a, b - 0.05])), ink: 'accent2', x: -3.75, z: -0.06, late: 0.86, act: (o, l) => { headAt(o, l); o.rotation.z = 0.08 + l.a.mid * 0.5; } });
  for (let i = 0; i < 3; i++) cards.push({ shape: spline([[0, 0.3], [-0.6, 0.55], [-0.45, 0.32], [-1.15, 0.3], [-0.5, 0.18], [-0.7, 0], [0, 0.2]]), ink: (['accent', 'paper', 'accent2'] as Ink[])[i], x: -4.55, z: -0.1 + i * 0.1, late: 0.95, act: (o, l) => { headAt(o, l); o.position.y += 0.35; o.scale.setScalar(0.01 + l.a.snare * (1.5 - i * 0.35)); } });
  for (let i = 0; i < 12; i++) {
    const x = (i % 6) * 1.6 - 4 + r() * 0.4;
    if (Math.abs(x) < 0.6) continue;
    cards.push({ shape: spline([[-0.8, 0.15], [-0.55, 0.42], [-0.2, 0.45], [0, 0.68], [0.35, 0.48], [0.6, 0.45], [0.8, 0.15], [0.3, 0.05], [-0.3, 0.05]]), ink: i % 3 ? 'paper' : 'tint', x, z: i < 6 ? -2.6 : 2.4, late: 0.2 + r() * 0.3, act: (o, l) => { o.position.y = (i < 6 ? 1.7 : 0.1) + Math.sin(l.t * 0.6 + i) * 0.2; o.position.x = Math.sin(l.t * 0.25 + i * 2) * 0.35; } });
  }
  return { name: 'DRAGON', cards };
}

export const SPREADS: Spread[] = [city(), sea(), forest(), dragon()];
