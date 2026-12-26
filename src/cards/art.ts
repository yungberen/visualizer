/** The pack, drawn on a canvas: 52 cards, 2 jokers, and the 14 with a face once more with an open mouth. */
export const COLS = 10, ROWS = 7, CW = 256, CH = 358, JOKER = 52;
export const singing = (card: number) => (card >= JOKER ? card + 14 : card % 13 > 9 ? 54 + Math.floor(card / 13) * 3 + (card % 13) - 10 : card);
const RED = '#c8161d', INK = '#14141c', GOLD = '#f0b21c', BLUE = '#1d4fa3', SKIN = '#f8e3c4', PAPER = '#fbf6ea', RANKS = 'A23456789'.split('').concat('10', 'J', 'Q', 'K');
type G = CanvasRenderingContext2D;

/** 0 spade, 1 heart, 2 club, 3 diamond; s is half its height */
function suit(g: G, k: number, x: number, y: number, s: number, flip = false) {
  g.save();
  g.translate(x, y);
  g.scale(s, flip ? -s : s);
  g.fillStyle = k % 2 ? RED : INK;
  g.beginPath();
  if (k === 3) {
    g.moveTo(0, -1);
    g.quadraticCurveTo(0.25, -0.35, 0.72, 0);
    g.quadraticCurveTo(0.25, 0.35, 0, 1);
    g.quadraticCurveTo(-0.25, 0.35, -0.72, 0);
    g.quadraticCurveTo(-0.25, -0.35, 0, -1);
  } else if (k === 2) {
    for (const [a, b] of [[0, -0.5], [-0.45, 0.15], [0.45, 0.15]]) {
      g.moveTo(a + 0.42, b);
      g.arc(a, b, 0.42, 0, 7);
    }
    g.rect(-0.12, -0.3, 0.24, 0.6);
  } else {
    const d = k ? 1 : -1;
    g.moveTo(0, 0.95 * d);
    g.bezierCurveTo(-0.4, 0.4 * d, -0.95, 0.15 * d, -0.88, -0.4 * d);
    g.bezierCurveTo(-0.8, -0.98 * d, -0.12, -0.95 * d, 0, -0.38 * d);
    g.bezierCurveTo(0.12, -0.95 * d, 0.8, -0.98 * d, 0.88, -0.4 * d);
    g.bezierCurveTo(0.95, 0.15 * d, 0.4, 0.4 * d, 0, 0.95 * d);
  }
  g.fill();
  if (k % 2 === 0) {
    g.beginPath();
    g.moveTo(-0.08, 0.1);
    g.quadraticCurveTo(-0.05, 0.8, -0.38, 0.98);
    g.lineTo(0.38, 0.98);
    g.quadraticCurveTo(0.05, 0.8, 0.08, 0.1);
    g.fill();
  }
  g.restore();
}

const shape = (g: G, pts: number[][], fill: string) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.stroke();
};
const oval = (g: G, x: number, y: number, a: number, b: number, fill?: string) => {
  g.beginPath();
  g.ellipse(x, y, a, b, 0, 0, 7);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  g.stroke();
};

/** upper half of a court card; the middle of the card is 0, 0 */
function court(g: G, rank: number, k: number, open: boolean) {
  const joker = rank < 0, A = joker ? ['#7a1fa2', GOLD] : k % 2 ? [RED, BLUE] : [BLUE, RED], turn = k % 2 ? 1 : -1;
  g.lineWidth = 2.2;
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  g.save();
  g.scale(turn, 1);
  // weapon or flower, behind the shoulder
  if (rank === 12) {
    shape(g, [[58, 0], [62, -132], [67, -146], [72, -132], [76, 0]], '#dfe6ee');
    shape(g, [[48, -44], [86, -44], [86, -36], [48, -36]], GOLD);
  } else if (rank === 10) {
    shape(g, [[64, 0], [64, -140], [70, -140], [70, 0]], '#8a4a1c');
    shape(g, [[70, -140], [92, -126], [86, -100], [70, -104], [58, -100], [60, -126]], '#dfe6ee');
  }
  // robe
  shape(g, [[-96, 4], [-88, -44], [-34, -84], [34, -84], [88, -44], [96, 4]], A[0]);
  for (const s of [-1, 1]) {
    shape(g, [[s * 96, 4], [s * 88, -44], [s * 60, -65], [s * 44, 4]], A[1]);
    for (let i = 0; i < 4; i++) shape(g, [[s * (50 + i * 0), -6 - i * 13], [s * 94, -14 - i * 10], [s * 94, -20 - i * 10], [s * 52, -12 - i * 13]], i % 2 ? PAPER : GOLD);
  }
  shape(g, [[-20, 4], [-16, -84], [16, -84], [20, 4]], GOLD);
  for (let i = 0; i < 5; i++) shape(g, [[0, -80 + i * 17], [11, -71 + i * 17], [0, -62 + i * 17], [-11, -71 + i * 17]], i % 2 ? A[0] : INK);
  for (let i = -3; i <= 3; i++) oval(g, i * 12, -84 + Math.abs(i) * 3.5, 8, 10, joker ? (i % 2 ? RED : GOLD) : PAPER);
  // hair, head
  if (rank === 11) {
    shape(g, [[-40, -80], [-44, -130], [-20, -160], [20, -160], [44, -130], [40, -80]], '#e8a020');
    g.beginPath();
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      g.moveTo(s * (26 + i * 4), -146 + i * 4);
      g.quadraticCurveTo(s * (34 + i * 5), -112, s * (25 + i * 4), -84);
    }
    g.stroke();
  } else if (!joker) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) oval(g, s * 33, -128 + i * 15, 10, 10, rank === 12 ? '#d8d2c6' : '#d9891c');
  if (joker) {
    // the joker is a cat
    for (const s of [-1, 1]) {
      shape(g, [[s * 8, -146], [s * 36, -172], [s * 38, -128]], '#f08a24');
      shape(g, [[s * 17, -146], [s * 32, -160], [s * 33, -136]], '#f7b0a0');
    }
    oval(g, 0, -118, 38, 33, '#f08a24');
    oval(g, 0, -105, 20, 14, PAPER);
    for (const s of [-1, 1]) {
      shape(g, [[0, -140], [s * 14, -158], [s * 50, -160], [s * 62, -134], [s * 34, -144]], s < 0 ? RED : '#1f8a4c');
      oval(g, s * 63, -130, 6, 6, GOLD);
      g.beginPath();
      for (let i = 0; i < 3; i++) {
        g.moveTo(s * 18, -106 + i * 4);
        g.lineTo(s * 54, -112 + i * 9);
      }
      g.stroke();
    }
  } else {
    oval(g, 0, -114, 26, 33, SKIN);
    if (rank === 12) {
      g.beginPath();
      g.moveTo(-26, -112);
      g.quadraticCurveTo(-28, -66, 0, -58);
      g.quadraticCurveTo(28, -66, 26, -112);
      g.quadraticCurveTo(14, -98, 0, -99);
      g.quadraticCurveTo(-14, -98, -26, -112);
      g.fillStyle = '#d8d2c6';
      g.fill();
      g.stroke();
      for (let i = -2; i <= 2; i++) {
        g.beginPath();
        g.moveTo(i * 8, -94);
        g.quadraticCurveTo(i * 9, -76, i * 5, -65);
        g.stroke();
      }
    }
    // crown or cap
    if (rank === 10) {
      shape(g, [[-34, -136], [-30, -158], [30, -158], [34, -136]], A[0]);
      shape(g, [[-36, -138], [36, -138], [36, -130], [-36, -130]], GOLD);
      shape(g, [[-20, -156], [-44, -172], [-52, -150], [-34, -140]], PAPER);
    } else {
      shape(g, [[-32, -136], [-40, -168], [-20, -152], [0, -176], [20, -152], [40, -168], [32, -136]], GOLD);
      shape(g, [[-32, -138], [32, -138], [32, -130], [-32, -130]], A[0]);
      for (const x of [-20, 0, 20]) oval(g, x, -146, 4, 4, x ? BLUE : RED);
      for (const [x, y] of [[-40, -169], [0, -176], [40, -169]]) oval(g, x, y, 4, 4, PAPER);
    }
  }
  // the look, always a little sideways
  for (const s of [-1, 1]) {
    oval(g, s * 11, -120, 7.5, joker ? 8 : 5, joker ? '#c8e63c' : '#fff');
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(s * 11 + 2, -120, joker ? 2.4 : 3.2, joker ? 7 : 4.4, 0, 0, 7);
    g.fill();
    g.beginPath();
    g.moveTo(s * 4, -130 - (open ? 3 : 0));
    g.quadraticCurveTo(s * 12, -135 - (open ? 4 : 0), s * 20, -129);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(1, -120);
  g.lineTo(joker ? 0 : 5, -107);
  g.lineTo(-1, -106);
  g.stroke();
  if (open) {
    oval(g, 0, -92, 9.5, 9, '#5a0a10');
    g.fillStyle = '#e8584c';
    g.fillRect(-5, -89, 10, 4);
  } else {
    g.strokeStyle = RED;
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(-8, -97);
    g.quadraticCurveTo(0, joker ? -88 : -93, 8, -97);
    g.stroke();
    g.strokeStyle = INK;
    g.lineWidth = 2.2;
  }
  // hand
  oval(g, 66, -42, 11, 9, SKIN);
  if (rank === 11) {
    shape(g, [[64, -46], [62, -84], [66, -84], [68, -46]], '#1f8a4c');
    for (let i = 0; i < 6; i++) oval(g, 64 + 10 * Math.cos(i * 1.047), -94 + 10 * Math.sin(i * 1.047), 6.5, 6.5, RED);
    oval(g, 64, -94, 6, 6, GOLD);
  }
  g.restore();
}

const PIPS: Record<number, number[][]> = (() => {
  const L = -46, R = 46, sides = (ys: number[]) => ys.flatMap((y) => [[L, y], [R, y]]), four = [-105, -35, 35, 105], three = [-105, 0, 105];
  return { 1: [[0, 0]], 2: [[0, -105], [0, 105]], 3: [[0, -105], [0, 0], [0, 105]], 4: sides([-105, 105]), 5: [...sides([-105, 105]), [0, 0]], 6: sides(three), 7: [...sides(three), [0, -53]], 8: [...sides(three), [0, -53], [0, 53]], 9: [...sides(four), [0, 0]], 10: [...sides(four), [0, -70], [0, 70]] };
})();

export function drawPack(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = COLS * CW;
  c.height = ROWS * CH;
  const g = c.getContext('2d')!;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, c.width, c.height);
  const face = (cell: number, rank: number, k: number, open: boolean) => {
    g.save();
    g.beginPath();
    g.rect((cell % COLS) * CW, Math.floor(cell / COLS) * CH, CW, CH);
    g.clip();
    g.translate((cell % COLS) * CW + CW / 2, Math.floor(cell / COLS) * CH + CH / 2);
    const big = rank < 0 || rank > 9;
    for (const half of [0, 1]) {
      g.save();
      g.rotate(half * Math.PI);
      g.fillStyle = rank < 0 ? '#7a1fa2' : k % 2 ? RED : INK;
      g.textAlign = 'center';
      if (rank < 0) {
        g.font = '700 21px Georgia, serif';
        [...'JOKER'].forEach((t, i) => g.fillText(t, -CW / 2 + 20, -CH / 2 + 36 + i * 21));
      } else {
        g.font = `700 ${rank === 9 ? 38 : 44}px Georgia, serif`;
        g.fillText(RANKS[rank], -CW / 2 + 25, -CH / 2 + 46);
        suit(g, k, -CW / 2 + 25, -CH / 2 + 70, 15);
      }
      if (big) {
        g.beginPath();
        g.rect(-84, -148, 168, 148);
        g.clip();
        g.save();
        g.scale(0.84, 0.84);
        court(g, rank, k, open);
        g.restore();
        if (rank > 0) suit(g, k, -66, -126, 15);
      }
      g.restore();
    }
    if (big) {
      g.strokeStyle = BLUE;
      g.lineWidth = 2.5;
      g.strokeRect(-84, -148, 168, 296);
      g.beginPath();
      g.moveTo(-84, 0);
      g.lineTo(84, 0);
      g.stroke();
    } else for (const [x, y] of PIPS[rank + 1]) suit(g, k, x, y, rank ? 26 : 74, y > 0);
    g.restore();
  };
  for (let i = 0; i < 52; i++) face(i, i % 13, Math.floor(i / 13), false);
  for (let i = 0; i < 12; i++) face(54 + i, 10 + (i % 3), Math.floor(i / 3), true);
  for (let i = 0; i < 2; i++) {
    face(52 + i, -1, i, false);
    face(66 + i, -1, i, true);
  }
  return c;
}
