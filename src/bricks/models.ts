/** One brick: middle of its footprint, layer, length 1..4 along x (turn 0) or z (turn 1), colour, moving part. */
export interface Brick { x: number; y: number; z: number; len: number; turn: number; color: number; part: number }
export const COLORS = { green: 0, yellow: 1, orange: 2, white: 3, black: 4, red: 5, blue: 6, grey: 7, dark: 8, pink: 9 } as const;
export const HEX = ['#0a9a3a', '#ffc800', '#ff6a00', '#f4f4f2', '#17181c', '#d8101a', '#0a5fd0', '#9aa3ab', '#04642c', '#ff8fb0'];
/** parts that move on their own, with the point they turn around */
export const PART = { body: 0, head: 1, jaw: 2, armL: 3, armR: 4, tail: 5 } as const;
export const LAYER = 1.2;
export interface Model { name: string; bricks: Brick[]; pivot: Record<number, [number, number, number]>; top: number }

type Cell = [color: number, part?: number] | null;
type Shape = (x: number, y: number, z: number) => Cell;
const C = COLORS, P = PART;
const ball = (x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry = rx, rz = rx) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 < 1;
const box = (x: number, y: number, z: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && z >= z0 && z <= z1;
const speck = (x: number, y: number, z: number) => Math.abs(Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 43758.5) % 1;

/** looks along +x */
const rex: Shape = (x, y, z) => {
  const a = Math.abs(z), skin = speck(Math.floor(x / 2), y, Math.floor(z / 2)) > 0.84 ? C.dark : C.green;
  if (box(x, y, a, 6, 15, 15, 16, 0, 2)) return y === 16 && (a === 2 || x === 15) && x > 8 ? (x + z) % 2 === 0 ? [C.white, P.jaw] : null : [y === 16 ? C.red : C.green, P.jaw];
  if (box(x, y, a, 5, 15, 17, 17, 0, 3) && x > 8 && (a === 3 || x === 15)) return (x + z) % 2 ? [C.white, P.head] : null;
  if (box(x, y, a, 5, 15, 18, 20, 0, 3) || box(x, y, a, 4, 11, 17, 23, 0, 3)) {
    if (a === 3 && (x === 8 || x === 9) && (y === 21 || y === 22)) return [x === 9 && y === 21 ? C.black : C.white, P.head];
    return [x > 13 && y === 20 && a === 1 ? C.black : skin, P.head];
  }
  if (box(x, y, a, 5, 9, 24, 24, 2, 3)) return [C.dark, P.head];
  const spike = Math.round(12 + 5 * Math.exp(-((x - 1) ** 2) / 60) + (x < -6 ? (x + 6) * 0.45 : 0));
  if (z === 0 && x > -15 && x < 5 && ((x + 40) % 3) < 2 && y > spike - 1 && y <= spike + ((x + 40) % 3 === 0 ? 2 : 1)) return [C.orange, x < -5 ? P.tail : P.body];
  if (x < -5 && ball(0, y, z, 0, 11 + (x + 5) * 0.32, 0, 1, 1.1 + (x + 17) * 0.34, 0.9 + (x + 17) * 0.27) && x > -17) return [y < 8 + (x + 5) * 0.3 ? C.yellow : skin, P.tail];
  if (ball(x, y, z, 0, 11.5, 0, 6.6, 6, 4.4) || ball(x, y, z, 5, 15.5, 0, 3.4, 5, 3)) return [x > 3 && y < 15 || y < 7.5 ? C.yellow : skin];
  if (ball(x, y, a, -0.5, 7, 4, 3.4, 4.6, 2) || box(x, y, a, -2, 0, 1, 4, 3, 5)) return [skin];
  if (box(x, y, a, -2, 4, 0, 0, 3, 5)) return [x > 3 ? C.white : C.dark];
  if (box(x, y, a, 7, 10, 12, 12, 4, 4) || box(x, y, a, 10, 10, 11, 12, 4, 4)) return [x > 9 && y < 12 ? C.white : C.green, z > 0 ? P.armL : P.armR];
  return null;
};
/** looks along +z */
const robot: Shape = (x, y, z) => {
  const a = Math.abs(x);
  if (box(a, y, z, 2, 4, 0, 1, -3, 4)) return [C.red];
  if (box(a, y, z, 2, 4, 2, 6, -2, 1)) return [y % 2 ? C.grey : C.black];
  if (box(a, y, z, 0, 7, 7, 16, -4, 4)) {
    const r = Math.hypot(a - 3.6, (y - 11.5) * 1.2);
    if (z === 4 && y > 8 && r < 3.7) return [r < 1.2 ? C.yellow : r < 2.6 ? C.black : C.grey];
    return [y === 7 || y === 16 ? C.black : z === 4 && a < 1 ? C.yellow : C.blue];
  }
  if (box(a, y, z, 0, 1, 17, 17, -1, 1)) return [C.grey, P.head];
  if (box(a, y, z, 0, 5, 18, 23, -3, 3)) {
    if (z === 3 && y > 19 && y < 23 && a > 1 && a < 5) return [y === 21 && a === 3 ? C.black : C.yellow, P.head];
    return [z === 3 && y === 18 ? a % 2 ? C.white : C.black : C.grey, P.head];
  }
  if (box(a, y, z, 6, 7, 19, 22, -2, 2)) return [C.red, P.head];
  if (box(a, y, z, 0, 7, 24, 24, 0, 0) || (a === 7 && box(a, y, z, 7, 7, 23, 24, 0, 0))) return [C.red, P.head];
  if (box(a, y, z, 8, 10, 13, 15, -1, 1)) return [C.yellow, x > 0 ? P.armL : P.armR];
  if (box(a, y, z, 9, 10, 6, 12, 0, 1)) return [y % 2 ? C.grey : C.black, x > 0 ? P.armL : P.armR];
  if (box(a, y, z, 8, 11, 4, 5, -1, 2)) return [C.red, x > 0 ? P.armL : P.armR];
  return null;
};
const rocket: Shape = (x, y, z) => {
  const r = Math.hypot(x, z), body = y < 6 ? 4.6 : y < 19 ? 5.4 - Math.max(0, 10 - y) * 0.12 : 5.4 * Math.sqrt(Math.max(0, (29 - y) / 10));
  if (y < 5) return r < 1.2 + y * 0.55 + (speck(x, y, z) > 0.6 ? 0.8 : 0) ? [y < 2 ? C.red : r < 1.6 ? C.yellow : C.orange, P.jaw] : null;
  if (y < 29 && r < body) {
    const w = Math.hypot(x, (y - 15) * 1.2);
    if (z > 0 && w < 3.6) return [w < 2.4 ? C.blue : C.grey];
    return [y > 21 ? C.red : y === 12 || y === 20 ? C.black : y < 7 ? C.grey : C.white];
  }
  const fin = Math.min(Math.abs(x), Math.abs(z));
  if (fin < 1 && y >= 3 && y < 14 && r < 10.5 - Math.max(0, y - 7) * 0.8 && r > 4) return [C.red];
  return r < 0.6 && y < 31 ? [C.yellow] : null;
};
/** a cat that sits; looks along +z */
const cat: Shape = (x, y, z) => {
  const a = Math.abs(x), fur = (y % 4 === 0 && a > 1 && z < 3) || (y > 20 && a < 4 && x % 2 === 0) ? C.red : C.orange;
  if (y > 14 && y < 28) {
    if (y > 23 && a > 2 && a < 7 && a - 4.5 < 27 - y - 1 && 4.5 - a < 27 - y - 1 && z > -1 && z < 2) return [z === 1 && a > 3 && a < 6 && y < 26 ? C.pink : C.orange, P.head];
    if (ball(x, y, z, 0, 19, 1, 7.4, 5.4, 5.6)) {
      if (z > 3 && y > 18 && y < 22 && a > 1 && a < 5) return [a === 3 && y < 21 ? C.black : C.green, P.head];
      if (z > 4 && y < 18 && a < 4) return [y === 17 && a < 1 ? C.pink : C.white, P.head];
      return [fur, P.head];
    }
  }
  if (a < 3 && y < 7 && z > 3 && z < 7 && a > 0) return [y < 1 ? C.white : C.orange];
  if (y >= 0 && ball(x, y, z, 0, 5, -0.5, 6.6, 11, 5.6)) return [z > 3 && a < 3 ? C.white : fur];
  if (y >= 0 && y < 5 && ball(x, y, z, a > 0 ? Math.sign(x) * 5 : 9, 1, 0, 3.2, 4, 5)) return [fur];
  // the tail goes up beside it
  const t = 9.5 + 1.6 * Math.sin(y * 0.5);
  if (y >= 0 && y < 15 && Math.abs(x - t) < 1.4 && z > -4 && z < -1) return [y > 11 ? C.white : fur, P.tail];
  return null;
};

/** Only cells that one can see, joined into bricks of up to 4, layer by layer in turning directions. */
export function assemble(name: string, shape: Shape, pivot: Model['pivot']): Model {
  const X = 20, Y = 32, Z = 12, W = 2 * X + 1, D = 2 * Z + 1, grid: Cell[] = [], at = (x: number, y: number, z: number): Cell => (Math.abs(x) > X || y < 0 || y >= Y || Math.abs(z) > Z ? null : grid[(y * D + z + Z) * W + x + X]);
  for (let y = 0; y < Y; y++) for (let z = -Z; z <= Z; z++) for (let x = -X; x <= X; x++) grid.push(shape(x, y, z));
  const part = (c: Cell) => (c ? (c[1] ?? 0) : -1), bricks: Brick[] = [], done = new Set<number>();
  const shown = (x: number, y: number, z: number) => {
    const c = at(x, y, z);
    return !!c && [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([i, j, k]) => part(at(x + i, y + j, z + k)) !== part(c));
  };
  let top = 0;
  for (let y = 0; y < Y; y++) for (let z = -Z; z <= Z; z++) for (let x = -X; x <= X; x++) {
    const id = (y * D + z + Z) * W + x + X, c = at(x, y, z);
    if (!c || done.has(id) || !shown(x, y, z)) continue;
    top = y;
    const turn = y % 2;
    let len = 1;
    for (; len < 4; len++) {
      const u = x + (turn ? 0 : len), v = z + (turn ? len : 0), n = at(u, y, v);
      if (!n || n[0] !== c[0] || part(n) !== part(c) || !shown(u, y, v) || done.has((y * D + v + Z) * W + u + X)) break;
    }
    for (let k = 0; k < len; k++) done.add((y * D + z + (turn ? k : 0) + Z) * W + x + (turn ? 0 : k) + X);
    bricks.push({ x: x + (turn ? 0 : (len - 1) / 2), y, z: z + (turn ? (len - 1) / 2 : 0), len, turn, color: c[0], part: part(c) });
  }
  return { name, bricks, pivot, top };
}
export const buildModels = () => [
  assemble('REX', rex, { [P.head]: [4, 18, 0], [P.jaw]: [5, 17, 0], [P.armL]: [6, 13, 4], [P.armR]: [6, 13, -4], [P.tail]: [-5, 11, 0] }),
  assemble('ROBOT', robot, { [P.head]: [0, 17, 0], [P.armL]: [8, 14, 0], [P.armR]: [-8, 14, 0] }),
  assemble('ROCKET', rocket, { [P.jaw]: [0, 5, 0] }),
  assemble('CAT', cat, { [P.head]: [0, 15, 1], [P.tail]: [9, 0, -2] }),
];
