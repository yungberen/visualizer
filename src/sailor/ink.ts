/** Old school tattoos: thick black line, few flat colours, and all of them alive. Every motif is about 1 unit big around 0,0. */
type G = CanvasRenderingContext2D;
export const W = 1536, H = 1024;
const RED = '#c4161c', GREEN = '#1f7a4a', YELLOW = '#e9a820', BLUE = '#1d5c94', BLACK = '#14100f', PAPER = '#f3e2c0';

const at = (g: G, x: number, y: number, s: number, turn: number, draw: () => void) => {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(s, s);
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = BLACK;
  draw();
  g.restore();
};
const ink = (g: G, fill: string | null, line = 0.055) => {
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  g.lineWidth = line;
  g.stroke();
};
const loop = (g: G, pts: number[], close = true) => {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 6) g.bezierCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], pts[i + 4], pts[i + 5]);
  if (close) g.closePath();
};

export function banner(g: G, x: number, y: number, s: number, word: string, wave: number) {
  at(g, x, y, s, 0, () => {
    const b = 0.08 * wave;
    for (const k of [-1, 1]) {
      loop(g, [k * 0.62, -0.02, k * 0.8, 0.02, k * 0.9, 0.1 + b, k * 1.05, 0.04, k * 0.98, 0.14, k * 0.98, 0.2, k * 1.04, 0.3, k * 0.88, 0.32, k * 0.75, 0.28, k * 0.6, 0.22]);
      ink(g, '#d9b97c');
    }
    loop(g, [-0.72, -0.12, -0.4, 0.06 + b, 0.4, 0.06 - b, 0.72, -0.12, 0.72, 0, 0.72, 0.1, 0.72, 0.17, 0.4, 0.35 - b, -0.4, 0.35 + b, -0.72, 0.17]);
    ink(g, PAPER);
    g.fillStyle = BLACK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `900 ${Math.min(0.24, 1.25 / word.length)}px Georgia, serif`;
    g.fillText(word, 0, 0.14);
  });
}
export function heart(g: G, x: number, y: number, s: number, beat: number, word = '', dagger = false) {
  at(g, x, y, s * (1 + 0.16 * beat), 0, () => {
    if (dagger) {
      g.beginPath();
      g.moveTo(0.42, -0.95);
      g.lineTo(-0.5, 0.98);
      g.lineTo(-0.38, 0.62);
      g.closePath();
      ink(g, null);
      at(g, 0, 0, 1, 0.44, () => {
        g.beginPath();
        g.moveTo(-0.09, -0.75);
        g.lineTo(0.09, -0.75);
        g.lineTo(0.07, 0.95);
        g.lineTo(0, 1.15);
        g.lineTo(-0.07, 0.95);
        g.closePath();
        ink(g, '#aeb9bd', 0.04);
        g.beginPath();
        g.roundRect(-0.28, -0.82, 0.56, 0.1, 0.05);
        ink(g, YELLOW, 0.04);
        g.beginPath();
        g.roundRect(-0.07, -1.18, 0.14, 0.36, 0.05);
        ink(g, GREEN, 0.04);
      });
    }
    loop(g, [0, 0.72, -0.35, 0.42, -0.82, 0.1, -0.72, -0.32, -0.62, -0.68, -0.16, -0.68, 0, -0.3, 0.16, -0.68, 0.62, -0.68, 0.72, -0.32, 0.82, 0.1, 0.35, 0.42, 0, 0.72]);
    ink(g, RED);
    g.save();
    g.clip();
    const v = g.createRadialGradient(-0.15, -0.2, 0.2, 0, 0, 0.95);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(10,0,0,0.75)');
    g.fillStyle = v;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
    g.beginPath();
    g.ellipse(-0.42, -0.3, 0.09, 0.17, 0.6, 0, 7);
    g.fillStyle = 'rgba(255,235,220,0.85)';
    g.fill();
  });
  if (word) banner(g, x, y + s * 0.02, s * 1.02, word, Math.sin(beat * 3));
}
export function swallow(g: G, x: number, y: number, s: number, flap: number, turn = 0, face = 1) {
  at(g, x, y, s, turn, () => {
    g.scale(face, 1);
    for (const k of [1, 0]) {
      const up = (k ? 0.75 : 1) * flap;
      loop(g, [0.1, -0.05, k ? 0.35 : -0.05, -0.35 * up, k ? 0.55 : -0.35, -0.75 * up, k ? 0.5 : -0.75, -0.95 * up, k ? 0.2 : -0.62, -0.6 * up, k ? 0.02 : -0.45, -0.25 * up, -0.2, 0.12]);
      ink(g, BLUE);
      for (let i = 1; i < 4; i++) {
        g.beginPath();
        g.moveTo(-0.05 - 0.02 * i, 0);
        g.lineTo((k ? 0.42 : -0.62) + 0.06 * i, (-0.8 + 0.17 * i) * up);
        g.lineWidth = 0.025;
        g.stroke();
      }
    }
    loop(g, [0.62, -0.02, 0.5, -0.2, 0.25, -0.2, 0.05, -0.08, -0.2, 0.0, -0.5, 0.1, -0.95, 0.12, -0.7, 0.2, -0.6, 0.22, -0.5, 0.24, -0.7, 0.32, -0.8, 0.4, -0.9, 0.5, -0.5, 0.44, 0.35, 0.42, 0.62, -0.02]);
    ink(g, BLUE);
    loop(g, [0.52, 0.05, 0.4, 0.02, 0.2, 0.12, -0.15, 0.26, 0.1, 0.34, 0.4, 0.28, 0.52, 0.05]);
    g.fillStyle = PAPER;
    g.fill();
    loop(g, [0.6, -0.02, 0.52, 0.0, 0.44, 0.02, 0.36, 0.12, 0.48, 0.14, 0.56, 0.08, 0.6, -0.02]);
    g.fillStyle = RED;
    g.fill();
    g.beginPath();
    g.moveTo(0.6, -0.07);
    g.lineTo(0.76, 0.0);
    g.lineTo(0.6, 0.03);
    ink(g, YELLOW, 0.03);
    g.beginPath();
    g.arc(0.46, -0.07, 0.035, 0, 7);
    g.fillStyle = BLACK;
    g.fill();
  });
}
export function anchor(g: G, x: number, y: number, s: number, turn: number) {
  at(g, x, y, s, turn, () => {
    const draw = (color: string, w: number) => {
      g.strokeStyle = color;
      g.lineWidth = w;
      g.beginPath();
      g.arc(0, -0.72, 0.14, 0, 7);
      g.moveTo(0, -0.56);
      g.lineTo(0, 0.72);
      g.moveTo(-0.32, -0.36);
      g.lineTo(0.32, -0.36);
      g.moveTo(-0.62, 0.2);
      g.bezierCurveTo(-0.52, 0.62, -0.2, 0.74, 0, 0.78);
      g.bezierCurveTo(0.2, 0.74, 0.52, 0.62, 0.62, 0.2);
      g.moveTo(-0.74, 0.34);
      g.lineTo(-0.62, 0.18);
      g.lineTo(-0.46, 0.32);
      g.moveTo(0.74, 0.34);
      g.lineTo(0.62, 0.18);
      g.lineTo(0.46, 0.32);
      g.stroke();
    };
    draw(BLACK, 0.21);
    draw('#4a6a86', 0.1);
    // the rope
    for (const [c, w] of [[BLACK, 0.12], [YELLOW, 0.06]] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(0.1, -0.74);
      g.bezierCurveTo(0.75, -0.6, -0.65, -0.1, 0.1, 0.05);
      g.bezierCurveTo(0.6, 0.2, -0.3, 0.45, -0.3, 0.62);
      g.stroke();
    }
  });
}
export function rose(g: G, x: number, y: number, s: number, open: number) {
  at(g, x, y, s, 0, () => {
    for (let i = 0; i < 3; i++) at(g, 0, 0, 1, 0.5 + i * 2.1, () => {
      loop(g, [0.35, 0, 0.6, -0.3, 0.9, -0.25, 1.05, 0, 0.9, 0.25, 0.6, 0.3, 0.35, 0]);
      ink(g, GREEN);
      g.beginPath();
      g.moveTo(0.4, 0);
      g.lineTo(0.95, 0);
      g.lineWidth = 0.03;
      g.stroke();
    });
    for (let r = 3; r > 0; r--) for (let i = 0; i < 5; i++) at(g, 0, 0, 1, i * 1.257 + r * 0.6 + 0.15 * open, () => {
      g.beginPath();
      g.ellipse(0.17 * r * (0.7 + 0.45 * open), 0, 0.135 * r + 0.05, 0.13 * r + 0.07, 0, 0, 7);
      ink(g, r === 2 ? '#8f0d18' : RED, 0.045);
    });
    g.beginPath();
    g.arc(0, 0, 0.1, 0, 5);
    ink(g, YELLOW, 0.04);
  });
}
export function star(g: G, x: number, y: number, s: number, turn: number) {
  at(g, x, y, s, turn, () => {
    for (let i = 0; i < 10; i++) {
      const p = (k: number) => [Math.sin((k * Math.PI) / 5) * (k % 2 ? 0.42 : 1), -Math.cos((k * Math.PI) / 5) * (k % 2 ? 0.42 : 1)];
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(...(p(i) as [number, number]));
      g.lineTo(...(p(i + 1) as [number, number]));
      g.closePath();
      ink(g, i % 2 ? BLACK : RED, 0.05);
    }
  });
}
export function ship(g: G, x: number, y: number, s: number, rock: number, wind: number) {
  at(g, x, y, s, 0.16 * rock, () => {
    for (const [mx, h] of [[-0.45, 0.95], [0.02, 1.25], [0.45, 0.95]]) {
      g.beginPath();
      g.moveTo(mx, 0.35);
      g.lineTo(mx, -h);
      g.lineWidth = 0.05;
      g.stroke();
      for (let i = 0; i < 3; i++) {
        const y0 = -h + 0.12 + i * h * 0.4, w = 0.15 + 0.045 * i, b = 0.1 + 0.1 * wind, d = h * 0.34;
        loop(g, [mx - w, y0, mx - w + b, y0 + d * 0.3, mx - w + b, y0 + d * 0.7, mx - w, y0 + d, mx - w * 0.3, y0 + d * 0.9, mx + w * 0.6, y0 + d * 0.9, mx + w + 0.03, y0 + d, mx + w + b, y0 + d * 0.7, mx + w + b, y0 + d * 0.3, mx + w, y0]);
        ink(g, PAPER, 0.035);
      }
      loop(g, [mx, -h, mx + 0.1, -h - 0.1, mx + 0.16, -h + 0.04 * rock, mx + 0.28, -h - 0.05, mx + 0.2, -h + 0.06, mx + 0.1, -h + 0.04, mx, -h + 0.09]);
      ink(g, RED, 0.03);
    }
    loop(g, [-0.92, 0.22, -0.6, 0.38, 0.5, 0.4, 0.98, 0.12, 0.92, 0.42, 0.75, 0.72, 0.5, 0.78, 0.0, 0.82, -0.4, 0.8, -0.66, 0.74, -0.82, 0.6, -0.9, 0.4, -0.92, 0.22]);
    ink(g, '#7a3b1c');
    g.beginPath();
    g.moveTo(-0.86, 0.42);
    g.bezierCurveTo(-0.4, 0.58, 0.5, 0.56, 0.9, 0.34);
    g.strokeStyle = YELLOW;
    g.lineWidth = 0.06;
    g.stroke();
    g.fillStyle = BLACK;
    for (let i = 0; i < 6; i++) g.fillRect(-0.6 + i * 0.22, 0.6, 0.09, 0.09);
  });
}
/** a tapering arm along a function 0..1, with its suckers */
export function tentacle(g: G, path: (t: number) => [number, number], thick: number, fill = '#a8242c') {
  const L: [number, number][] = [], R: [number, number][] = [], n = 36, dots: [number, number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, [x, y] = path(t), [u, v] = path(t + 0.01), d = Math.hypot(u - x, v - y) || 1, nx = -(v - y) / d, ny = (u - x) / d, w = thick * (1 - t) ** 0.8 + 1.5;
    L.push([x + nx * w, y + ny * w]);
    R.push([x - nx * w, y - ny * w]);
    if (i % 2 && i < n - 2) dots.push([x + nx * w * 0.55, y + ny * w * 0.55, w * 0.3]);
  }
  g.beginPath();
  [...L, ...R.reverse()].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.lineJoin = 'round';
  g.strokeStyle = BLACK;
  ink(g, fill, 9);
  for (const [x, y, r] of dots) {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    ink(g, PAPER, 3.5);
  }
}

export interface Mood { beats: number; kick: number; bands: ArrayLike<number>; /** biceps left and right on the screen, 0..1.6 */ pump: [number, number]; /** he sleeps, and the pictures are out */ away?: boolean }
const swing = (b: number) => Math.sin(b * Math.PI);

/** both arms as seen from the front: 768 px are 1.8 units, starting at -2.7 and at +0.9; y from -0.9 up to 1.5 */
export function arms(g: G, m: Mood) {
  g.clearRect(0, 0, W, H);
  const U = 768 / 1.8, X = (x: number) => (x < 0 ? (x + 2.7) * U : (x - 0.9) * U + 768), Y = (y: number) => (1.5 - y) * U, s = swing(m.beats), half = swing(m.beats / 2);
  for (const k of [0, 1]) {
    const d = k ? 1 : -1, p = m.pump[k];
    g.save();
    g.beginPath();
    g.rect(k * 768, 0, 768, H);
    g.clip();
    const bx = X(d * 1.62), by = Y(-0.08 + 0.2 * p), size = U * (0.19 + 0.15 * p);
    if (m.away) star(g, bx, by, U * 0.04, 0);
    else if (k) ship(g, bx, by, size * 0.95, half, 0.5 + 0.5 * m.kick);
    else heart(g, bx, by, size, m.kick, 'ANNE');
    // forearms: an anchor, and a snake that crawls round and round
    if (k) {
      for (const [w, c] of [[40, BLACK], [27, GREEN]] as const) {
        g.beginPath();
        for (let i = 0; i <= 60; i++) {
          const t = i / 60, y = -0.12 + 1.0 * t;
          g.lineTo(X(2.1 - 0.12 * t + 0.13 * Math.sin(t * 15 - m.beats * Math.PI)), Y(y));
        }
        g.strokeStyle = c;
        g.lineWidth = w;
        g.lineCap = 'round';
        g.stroke();
      }
      for (let i = 2; i < 58; i += 2) {
        const t = i / 60;
        g.beginPath();
        g.arc(X(2.1 - 0.12 * t + 0.13 * Math.sin(t * 15 - m.beats * Math.PI)), Y(-0.12 + t), 6, 0, 7);
        g.fillStyle = i % 4 ? YELLOW : BLACK;
        g.fill();
      }
      const hx = X(1.98 + 0.13 * Math.sin(15 - m.beats * Math.PI)), hy = Y(0.9);
      at(g, hx, hy, 46, 0.4 * s, () => {
        loop(g, [-0.5, 0.4, -0.75, -0.3, -0.3, -0.9, 0, -0.95, 0.3, -0.9, 0.75, -0.3, 0.5, 0.4]);
        ink(g, GREEN, 0.14);
        for (const e of [-1, 1]) {
          g.beginPath();
          g.arc(e * 0.27, -0.3, 0.15, 0, 7);
          ink(g, YELLOW, 0.08);
        }
        g.beginPath();
        g.moveTo(0, -0.95);
        g.lineTo(0, -1.4 - 0.3 * m.kick);
        g.lineTo(-0.18, -1.65 - 0.3 * m.kick);
        g.moveTo(0, -1.4 - 0.3 * m.kick);
        g.lineTo(0.18, -1.65 - 0.3 * m.kick);
        g.strokeStyle = RED;
        g.lineWidth = 0.1;
        g.stroke();
      });
    } else {
      if (!m.away) anchor(g, X(-2.1), Y(0.32), U * 0.27, 0.22 * half);
      star(g, X(-2.0), Y(0.82), U * 0.1, m.beats * 0.4);
    }
    // the swallows sit on the shoulders and beat their wings
    if (!m.away) swallow(g, X(d * 1.16), Y(-0.24), U * 0.2, 0.55 + 0.5 * s, -0.15 * d, -d);
    star(g, X(d * 1.42), Y(-0.56), U * 0.07, -m.beats * 0.5);
    g.font = '900 50px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = BLACK;
    [...(k ? 'DROP' : 'BASS')].forEach((c, i) => g.fillText(c, X(d * 1.96 + (i - 1.5) * 0.115), Y(1.27)));
    g.restore();
  }
}
/** the whole canvas is sea: a kraken takes the ship */
export function kraken(g: G, m: Mood) {
  g.clearRect(0, 0, W, H);
  const b = m.beats;
  at(g, 270, 230, 120 * (1 + 0.08 * m.kick), 0, () => {
    for (let i = 0; i < 16; i++) at(g, 0, 0, 1, i * 0.3927 + b * 0.1, () => {
      const l = 1.45 + 0.7 * m.bands[i];
      g.beginPath();
      g.moveTo(1.05, -0.15);
      g.lineTo(l, 0);
      g.lineTo(1.05, 0.15);
      g.closePath();
      ink(g, i % 2 ? RED : YELLOW, 0.05);
    });
    g.beginPath();
    g.arc(0, 0, 0.95, 0, 7);
    ink(g, YELLOW, 0.06);
    for (const e of [-1, 1]) {
      g.beginPath();
      g.ellipse(e * 0.32, -0.15, 0.1, 0.16, 0, 0, 7);
      g.fillStyle = BLACK;
      g.fill();
    }
    g.beginPath();
    g.ellipse(0, 0.35, 0.22, 0.05 + 0.22 * m.kick, 0, 0, 7);
    ink(g, RED, 0.05);
  });
  for (let i = 0; i < 3; i++) swallow(g, ((b * 60 + i * 210) % 1900) - 150, 130 + 70 * i + 25 * Math.sin(b + i), 70, 0.5 + 0.55 * swing(b + i * 0.6), -0.1);
  const sea = (x: number, k: number) => 640 + k * 95 + 34 * Math.sin(x * 0.006 + b * 0.8 + k * 1.7) - 60 * m.bands[Math.floor((x / W) * 23.9)] * (1 - k * 0.2);
  const arm = (x: number, tall: number, i: number) => tentacle(g, (t) => [x + 150 * t * Math.sin(b * 0.7854 + i * 1.9) + 95 * t * t * Math.sin(t * 6 + b * Math.PI * 0.5 + i), 960 - tall * t * (1 + 0.1 * m.kick)], 58);
  arm(330, 660, 0);
  arm(1330, 720, 1);
  ship(g, 800, 470 + 40 * swing(b / 2), 330, swing(b / 2 + 0.5), 0.5 + 0.7 * m.kick);
  // his head comes up behind the first wave
  at(g, 1120, 585 - 40 * m.kick, 175, 0.06 * swing(b), () => {
    loop(g, [-0.8, 0.9, -1.2, -0.2, -0.8, -1.25, 0, -1.3, 0.8, -1.25, 1.2, -0.2, 0.8, 0.9]);
    ink(g, '#a8242c', 0.06);
    for (const e of [-1, 1]) {
      g.beginPath();
      g.ellipse(e * 0.38, -0.25, 0.25, 0.3, 0, 0, 7);
      ink(g, YELLOW, 0.05);
      g.beginPath();
      g.ellipse(e * 0.38 - 0.08, -0.25, 0.07, 0.24, 0, 0, 7);
      g.fillStyle = BLACK;
      g.fill();
      g.beginPath();
      g.moveTo(e * 0.1, -0.5);
      g.lineTo(e * 0.68, -0.72);
      g.lineWidth = 0.1;
      g.stroke();
    }
  });
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    g.moveTo(-20, H + 20);
    for (let x = -20; x <= W + 20; x += 16) g.lineTo(x, sea(clamp01(x / W) * (W - 1), k));
    g.lineTo(W + 20, H + 20);
    g.closePath();
    g.strokeStyle = BLACK;
    ink(g, ['#123f66', BLUE, '#2f86a8', '#1f7a7a'][k], 10);
    for (let x = 40 + k * 60; x < W; x += 170) at(g, x - ((b * 14 * (k + 1)) % 170), sea(clamp01(x / W) * (W - 1), k) + 34, 34, 0, () => {
      g.beginPath();
      g.arc(0, 0, 0.8, Math.PI, 5.6);
      g.arc(0.1, 0, 0.35, 5.2, 9);
      g.strokeStyle = PAPER;
      g.lineWidth = 0.22;
      g.stroke();
    });
    if (k === 1) {
      arm(620, 420, 2);
      arm(1020, 380, 3);
    }
  }
  banner(g, W / 2, 862, 350, 'DENİZ BENİM', swing(b / 2));
}
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** a heart with a dagger, roses that open, and swallows round and round */
export function love(g: G, m: Mood) {
  g.clearRect(0, 0, W, H);
  const b = m.beats, cx = W / 2, cy = 500;
  for (let i = 0; i < 24; i++) at(g, cx, cy, 1, (i / 24) * Math.PI * 2, () => {
    const l = 440 + 270 * m.bands[i];
    loop(g, [380, -38, 430, -30, l * 0.9, 20 * Math.sin(b * 3 + i), l + 40, 0, l * 0.9, 45, 430, 40, 380, 38]);
    ink(g, i % 2 ? RED : YELLOW, 8);
  });
  for (let i = 0; i < 10; i++) {
    const w = (i / 10) * Math.PI * 2 + b * 0.2;
    swallow(g, cx + Math.cos(w) * 640, cy + Math.sin(w) * 390, 88, 0.5 + 0.55 * swing(b + i * 0.3), w + Math.PI / 2);
  }
  [[-430, 190], [430, 190], [-330, 350], [330, 350], [-470, -10], [470, -10]].forEach(([x, y], i) => rose(g, cx + x, cy + y, 105 + 40 * m.bands[i * 4], m.bands[i * 4 + 1]));
  heart(g, cx, cy - 10, 400, m.kick, '', true);
  banner(g, cx, cy + 10, 440, ['BAS', 'AŞK', 'ANNE', 'KADER'][Math.floor(b / 2) % 4], swing(b));
  for (const k of [-1, 1]) star(g, cx + k * 660, 110, 62, k * b * 0.4);
}
/** the room at night, W x H is the screen: what lived on his arms flies about; `out` 0..1 is how far it has gone */
export function flight(g: G, m: Mood, out: number) {
  g.clearRect(0, 0, W, H);
  const b = m.beats, go = (x: number, y: number, u: number, v: number): [number, number] => [x + (u - x) * out, y + (v - y) * out], s = 0.35 + 0.65 * out;
  for (let i = 0; i < 9; i++) star(g, 80 + ((i * 397) % 1400), 90 + ((i * 211) % 330) + 12 * Math.sin(b + i), (14 + 16 * m.bands[i * 2]) * out, b * 0.2 + i);
  const sail = go(1180, 560, 768 + 560 * Math.sin(b * 0.12), 250 + 26 * swing(b / 4));
  ship(g, ...sail, 170 * s, swing(b / 4), 0.7);
  for (let i = 0; i < 6; i++) {
    const w = b * 0.33 + i * 0.55, p = go(i % 2 ? 1080 : 470, 600, 768 + 600 * Math.cos(w), 480 + 270 * Math.sin(w * 2));
    swallow(g, ...p, 85 * s, 0.5 + 0.55 * swing(b + i * 0.4), 0.3 * Math.cos(w * 2) * (Math.sin(w) < 0 ? 1 : -1), Math.sin(w) < 0 ? 1 : -1);
  }
  const p = go(360, 560, 330 + 60 * swing(b / 8), 300 + 40 * swing(b / 4));
  heart(g, ...p, 105 * s, 0.4 + 0.4 * Math.max(0, swing(b)), 'ANNE');
  anchor(g, ...go(310, 440, 1290, 640 + 50 * swing(b / 4)), 110 * s, 0.3 * swing(b / 4));
}
/** the wall of the shop: sheets to choose from */
export function wall(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1c5a5c';
  g.fillRect(0, 0, 2048, 1024);
  for (let i = 0; i < 12; i++) {
    const x = 170 + (i % 6) * 342, y = 265 + Math.floor(i / 6) * 500;
    at(g, x, y, 1, 0.05 * Math.sin(i * 7.7), () => {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(-142, -212, 300, 440);
      g.fillStyle = '#e6d3a8';
      g.fillRect(-150, -220, 300, 440);
      g.lineWidth = 5;
      g.strokeRect(-136, -206, 272, 412);
      const k = i % 6;
      if (k === 0) { heart(g, 0, -70, 92, 0, 'BAS', true); rose(g, -60, 130, 52, 0.5); rose(g, 66, 130, 52, 0.8); }
      else if (k === 1) { ship(g, 0, -40, 110, 0, 0.6); star(g, -80, 150, 34, 0); star(g, 80, 150, 34, 0); }
      else if (k === 2) { swallow(g, 0, -90, 105, 1, 0); swallow(g, 0, 110, 105, 1, 0, -1); }
      else if (k === 3) { anchor(g, 0, -20, 150, 0); banner(g, 0, 130, 120, 'LİMAN', 0); }
      else if (k === 4) { rose(g, 0, -80, 105, 0.8); banner(g, 0, 105, 120, 'KADER', 0); }
      else { star(g, 0, -70, 100, 0); swallow(g, 0, 120, 80, 1); }
    });
  }
  return c;
}
