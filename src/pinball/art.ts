import { rng } from '../util/math';
import { HALF, LONG } from './table';

export interface Insert { x: number; y: number; r: number; /** hue 0..1 */ hue: number; arrow: number; band: number }
/** lamps in the wood: the spectrum round the cat, three lanes, a bonus row and arrows */
export const INSERTS: Insert[] = [
  ...Array.from({ length: 24 }, (_, i) => {
    const w = ((205 - (i / 23) * 230) * Math.PI) / 180;
    return { x: Math.cos(w) * 3.05, y: 8.75 + Math.sin(w) * 2.35, r: 0.25, hue: 0.92 - (i / 23) * 0.78, arrow: 0, band: i };
  }),
  ...[-2, 0, 2].map((x, i) => ({ x, y: 17.3, r: 0.36, hue: 0.14, arrow: 0, band: i * 7 + 2 })),
  ...Array.from({ length: 6 }, (_, i) => ({ x: -1.25 + i * 0.5, y: 4.55 - 0.12 * Math.abs(i - 2.5), r: 0.19, hue: 0.33, arrow: 0, band: i * 3 })),
  ...[[-4.4, 8.5], [4.4, 8.5], [-2.6, 12.9], [2.4, 13.3]].map(([x, y], i) => ({ x, y, r: 0.42, hue: i % 2 ? 0.02 : 0.55, arrow: 1, band: i * 5 + 3 })),
];

/** the painted playfield of "KOZMİK KEDİ" */
export function playfield(): HTMLCanvasElement {
  const c = document.createElement('canvas'), k = 102.4;
  c.width = 2 * HALF * k;
  c.height = LONG * k;
  const g = c.getContext('2d')!, X = (x: number) => (x + HALF) * k, Y = (y: number) => (LONG - y) * k;
  const sky = g.createLinearGradient(0, 0, 0, c.height);
  [['#2b0a5a', 0], ['#5a1590', 0.3], ['#c42a7e', 0.55], ['#ff7a3c', 0.78], ['#2a0d52', 1]].forEach(([col, at]) => sky.addColorStop(at as number, col as string));
  g.fillStyle = sky;
  g.fillRect(0, 0, c.width, c.height);
  const poly = (pts: number[][], fill: string, w = 7) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (w) {
      g.lineWidth = w;
      g.strokeStyle = '#12051f';
      g.lineJoin = 'round';
      g.stroke();
    }
  };
  const disc = (x: number, y: number, a: number, b: number, fill: string, w = 7) => {
    g.beginPath();
    g.ellipse(X(x), Y(y), a * k, b * k, 0, 0, 7);
    g.fillStyle = fill;
    g.fill();
    if (w) {
      g.lineWidth = w;
      g.strokeStyle = '#12051f';
      g.stroke();
    }
  };
  // rays from behind the cat
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2, b = a + Math.PI / 28;
    poly([[0, 8.7], [Math.cos(a) * 16, 8.7 + Math.sin(a) * 16], [Math.cos(b) * 16, 8.7 + Math.sin(b) * 16]], i % 2 ? 'rgba(255,214,70,0.20)' : 'rgba(40,220,255,0.13)', 0);
  }
  for (let i = 0; i < 260; i++) {
    const h = Math.sin(i * 127.1) * 43758.5, x = (h - Math.floor(h)) * 10 - 5, q = Math.sin(i * 311.7) * 9631.3, y = (q - Math.floor(q)) * 20;
    disc(x, y, 0.02 + 0.03 * ((i * 7) % 5) * 0.4, 0.02 + 0.03 * ((i * 7) % 5) * 0.4, '#fff6c8', 0);
  }
  // planets
  disc(-3.3, 15.6, 0.95, 0.95, '#ffb627');
  g.save();
  g.translate(X(-3.3), Y(15.6));
  g.rotate(-0.4);
  g.beginPath();
  g.ellipse(0, 0, 1.6 * k, 0.38 * k, 0, -0.35, Math.PI + 0.35);
  g.lineWidth = 26;
  g.strokeStyle = '#12051f';
  g.stroke();
  g.lineWidth = 15;
  g.strokeStyle = '#37e0e6';
  g.stroke();
  g.restore();
  disc(3.5, 17.2, 0.75, 0.75, '#ff4f6d');
  for (const [x, y, r] of [[3.2, 17.4, 0.17], [3.8, 17.0, 0.12], [3.5, 16.8, 0.09]]) disc(x, y, r, r, '#b81f48', 0);
  // lightning down both sides
  for (const s of [-1, 1]) poly([[s * 4.7, 14.6], [s * 3.9, 11.6], [s * 4.35, 11.7], [s * 3.7, 9.0], [s * 4.75, 12.4], [s * 4.35, 12.4]], '#ffe23c');
  // the cat in the bubble of a space helmet
  disc(0, 8.7, 2.45, 1.95, '#17e0d8', 12);
  disc(0, 8.7, 2.25, 1.76, '#1b1140', 7);
  for (const s of [-1, 1]) {
    poly([[s * 0.45, 9.7], [s * 1.5, 10.35], [s * 1.55, 8.9]], '#ff8a1f');
    poly([[s * 0.8, 9.6], [s * 1.35, 9.95], [s * 1.38, 9.2]], '#ff5b8a', 4);
  }
  disc(0, 8.6, 1.6, 1.25, '#ff8a1f');
  disc(0, 8.15, 0.8, 0.52, '#fff3dc');
  for (const s of [-1, 1]) {
    disc(s * 0.62, 8.9, 0.42, 0.36, '#d8ff3a');
    disc(s * 0.62, 8.9, 0.10, 0.33, '#12051f', 0);
    disc(s * 0.56, 9.02, 0.06, 0.06, '#ffffff', 0);
    g.lineWidth = 6;
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      g.moveTo(X(s * 0.75), Y(8.25 - i * 0.12));
      g.lineTo(X(s * 2.0), Y(8.5 - i * 0.28));
    }
    g.stroke();
    for (let i = 0; i < 3; i++) poly([[s * (0.12 + i * 0.32), 9.84 - i * 0.05], [s * (0.24 + i * 0.32), 9.8 - i * 0.05], [s * (0.14 + i * 0.26), 9.4]], '#c2470c', 0);
  }
  poly([[-0.16, 8.42], [0.16, 8.42], [0, 8.24]], '#ff4f7d', 5);
  g.beginPath();
  g.ellipse(X(0), Y(7.98), 0.36 * k, 0.24 * k, 0, 0, Math.PI);
  g.closePath();
  g.fillStyle = '#8a0f35';
  g.fill();
  g.stroke();
  // the name
  g.textAlign = 'center';
  g.lineJoin = 'round';
  const word = (t: string, y: number, px: number, fill: string) => {
    g.font = `italic 900 ${px}px "Arial Black", "Avenir Next", Arial, sans-serif`;
    g.lineWidth = px * 0.30;
    g.strokeStyle = '#12051f';
    g.strokeText(t, X(0), Y(y));
    g.lineWidth = px * 0.12;
    g.strokeStyle = '#17e0d8';
    g.strokeText(t, X(0), Y(y));
    g.fillStyle = fill;
    g.fillText(t, X(0), Y(y));
  };
  word('KOZMİK', 6.05, 128, '#ffe23c');
  word('KEDİ', 5.0, 150, '#ff4f7d');
  // sockets of the lamps
  for (const i of INSERTS) {
    if (i.arrow) poly([[i.x, i.y + 0.62], [i.x - 0.44, i.y - 0.1], [i.x - 0.2, i.y - 0.1], [i.x - 0.2, i.y - 0.55], [i.x + 0.2, i.y - 0.55], [i.x + 0.2, i.y - 0.1], [i.x + 0.44, i.y - 0.1]], '#fff3dc', 8);
    else disc(i.x, i.y, i.r + 0.07, i.r + 0.07, '#fff3dc', 6);
  }
  return c;
}

/** other machines and neon in the dark hall, all blurred */
export function arcade(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 512;
  const g = c.getContext('2d')!, r = rng(77);
  g.fillStyle = '#0b0418';
  g.fillRect(0, 0, 2048, 512);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 230; i++) {
    const x = r() * 2048, low = r() < 0.6, y = low ? 235 + r() * 70 : 60 + r() * 150, q = low ? 8 + r() * 16 : 14 + r() * 26;
    g.fillStyle = `hsla(${[320, 190, 40, 275, 15][Math.floor(r() * 5)]}, 100%, 55%, ${0.22 + 0.35 * r()})`;
    g.beginPath();
    g.arc(x, y, q, 0, 7);
    g.fill();
  }
  return c;
}

/** The orange dot matrix, 128 x 32, drawn small on purpose. */
export function display(g: CanvasRenderingContext2D, what: string, score: number, beats: number, bands: ArrayLike<number>, kick: number) {
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 32);
  g.fillStyle = g.strokeStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const text = (t: string, x: number, y: number, px: number) => {
    g.font = `900 ${px}px "Arial Black", Arial, sans-serif`;
    g.fillText(t, x, y);
  };
  const cat = (x: number, y: number, leg: number) => {
    g.fillRect(x, y, 16, 6);
    g.fillRect(x + 14, y - 5, 8, 7);
    g.fillRect(x + 14, y - 8, 2, 3);
    g.fillRect(x + 20, y - 8, 2, 3);
    for (const [i, o] of [[1, leg], [4, -leg], [11, -leg], [14, leg]]) g.fillRect(x + i + o, y + 6, 2, 4);
    for (let i = 0; i < 7; i++) g.fillRect(x - i, y - Math.round(i * 0.8 + 1.5 * Math.sin(i * 0.8 + beats * 3)), 2, 2);
    g.fillStyle = '#000';
    g.fillRect(x + 18, y - 3, 1, 2);
    g.fillStyle = '#fff';
  };
  if (what === 'score') {
    text(score.toLocaleString('tr-TR'), 64, 12, 17);
    for (let i = 0; i < 32; i++) {
      const v = Math.round(9 * bands[Math.floor(i * 0.75)]);
      g.fillRect(i * 4, 31 - v, 3, v + 1);
    }
  } else if (what === 'run') {
    const x = ((beats * 24) % 170) - 25;
    g.fillStyle = '#666';
    for (let i = 0; i < 14; i++) g.fillRect((((i * 37 - beats * 40) % 128) + 128) % 128, (i * 11) % 24, 4, 1);
    g.fillStyle = '#fff';
    cat(Math.round(x), 17 - Math.round(3 * Math.abs(Math.sin(beats * Math.PI))), Math.sin(beats * Math.PI * 2) > 0 ? 1 : -1);
    g.fillRect(0, 29, 128, 1);
    text('MİYAV', 128 - x * 0.6, 7, 9);
  } else if (what === 'tilt') {
    if (beats % 8 < 4) text('TILT', 64 + (beats % 1 < 0.1 ? 2 : 0), 17, 27);
    else if (beats % 1 < 0.7) text('JETON ATIN', 64, 17, 15);
  } else {
    const on = Math.floor(beats * 2) % 2, big = 1 + 0.12 * kick;
    if (on) {
      g.fillRect(0, 0, 128, 32);
      g.fillStyle = '#000';
    }
    text(what, 64, 17, Math.min(25, 152 / what.length) * big);
  }
}
