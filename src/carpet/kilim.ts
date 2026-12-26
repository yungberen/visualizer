import { clamp } from '../util/math';

/** knots across and along */
export const W = 96, H = 160;
/** the seven wool colours of the dye pots, linear */
export const WOOL: [number, number, number][] = [[0.045, 0.02, 0.03], [0.80, 0.70, 0.50], [0.62, 0.035, 0.03], [0.02, 0.07, 0.27], [0.90, 0.42, 0.03], [0.03, 0.25, 0.17], [0.86, 0.22, 0.16], [0.10, 0.42, 0.52]];
const DARK = 0, CREAM = 1, RED = 2, BLUE = 3, GOLD = 4, GREEN = 5, PINK = 6, SKY = 7;

/** "hands on hips", the oldest figure of Anatolian kilims; here she dances */
const WOMAN = [['....###....', '....###....', '.....#.....', '..#######..', '.#..###..#.', '#...###...#', '.#..###..#.', '..#.###.#..', '...#####...', '..#######..', '.#########.', '...#...#...', '..##...##..'],
  ['#...###...#', '#...###...#', '.#...#...#.', '..#######..', '....###....', '....###....', '....###....', '....###....', '...#####...', '..#######..', '.#########.', '..#.....#..', '.##.....##.']];
const CAMEL = [['..........###', '..........#.#', '...##.##..#..', '..#######.#..', '.##########..', '#.########...', '#.#.#..#.#...', '..#.#..#.#...', '..#..##..#...'], ['..........###', '..........#.#', '...##.##..#..', '..#######.#..', '.##########..', '#.########...', '#..##..##....', '..#..##..#...', '.#...##...#..']];
const BIRD = [['#......', '.##..##', '..####.', '...##..'], ['.......', '....###', '.#####.', '#.###..']];
const HORN = ['..###.###..', '.#...#...#.', '.#.#.#.#.#.', '..##.#.##..', '.....#.....', '....###....'];
const HOOK = ['######....', '#....#....', '#.##.#....', '#..#.#...#', '####.#####'];

export class Kilim {
  cells = new Uint8Array(W * H);

  private stamp(art: string[], x: number, y: number, c: number, flip = false) {
    art.forEach((line, j) => {
      for (let i = 0; i < line.length; i++) if (line[flip ? line.length - 1 - i : i] === '#') this.dot(x + i, y + art.length - 1 - j, c);
    });
  }
  private dot(x: number, y: number, c: number) {
    if (x >= 0 && y >= 0 && x < W && y < H) this.cells[y * W + x] = c;
  }

  /** The whole pattern again. Everything moves in whole knots, because wool knows nothing in between. */
  draw(beats: number, bands: ArrayLike<number>, kick: number) {
    const step = Math.floor(beats * 4), half = Math.floor(beats * 2), b = Math.floor(beats), L = 15, R = W - 16;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const e = Math.min(x, y, W - 1 - x, H - 1 - y);
      let c = RED;
      if (e < 2) c = DARK;
      else if (e < 4) c = GOLD;
      else if (e < 11) {
        // running hooks, once round the edge
        const side = e === x || e === W - 1 - x, along = side ? (e === x ? y : H - y) : e === y ? W - x : x, u = (((along + step) % 10) + 10) % 10;
        c = e > 4 && e < 10 && HOOK[e - 5][u] === '#' ? (Math.floor((along + step + 1000) / 10) % 2 ? RED : BLUE) : CREAM;
      } else if (e < 13) c = DARK;
      else if (e < 15) c = (x + y + step) % 4 < 2 ? GOLD : BLUE;
      this.cells[y * W + x] = c;
    }
    // combs: the spectrum, from both ends
    for (let y = 0; y < 30; y++) for (let x = L; x <= R; x++) {
      const i = Math.floor((x - L) / 4), u = (x - L) % 4, k = Math.abs(i - 7.75), v = 2 + 27 * clamp(bands[Math.min(23, Math.floor(k * 2.9))]), on = u < 3 && y < v - (u === 1 ? 0 : 2);
      const c = on ? (y > v - 5 ? CREAM : Math.floor(y / 4 + i) % 2 ? GOLD : PINK) : BLUE;
      this.cells[(L + y) * W + x] = c;
      this.cells[(H - 1 - L - y) * W + x] = c;
    }
    for (const y of [45, 46, 113, 114]) for (let x = L; x <= R; x++) this.cells[y * W + x] = (x + step) % 6 < 3 ? CREAM : DARK;
    // caravan and birds
    for (let y = 47; y < 58; y++) for (let x = L; x <= R; x++) this.cells[y * W + x] = GREEN;
    for (let y = 102; y < 113; y++) for (let x = L; x <= R; x++) this.cells[y * W + x] = SKY;
    const inside = (art: string[], at: number, y: number, c: number, flip: boolean) => {
      const span = R - L + 1, w = art[0].length;
      art.forEach((line, j) => {
        for (let i = 0; i < w; i++) if (line[flip ? w - 1 - i : i] === '#') this.dot(L + ((((at + i) % span) + span) % span), y + art.length - 1 - j, c);
      });
    };
    for (let i = 0; i < 4; i++) inside(CAMEL[(half + i) % 2], step + i * 16, 48, i % 2 ? CREAM : GOLD, false);
    for (let i = 0; i < 6; i++) inside(BIRD[(half + i) % 2], -step + i * 11, 104 + ((b + i) % 2) * 3, i % 2 ? CREAM : RED, true);
    // the medallion: rings walk outwards
    const mid = 79, size = 20 + Math.round(2 * kick);
    for (let y = -size; y <= size; y++) for (let x = -size; x <= size; x++) {
      const d = Math.floor(Math.abs(x) / 2) * 2 + Math.abs(y);
      if (d > size) continue;
      const ring = Math.floor((d - half + 4000) / 3) % 5;
      this.dot(47 + x, mid + y, d > size - 2 ? DARK : d < 5 ? (d < 2 ? DARK : CREAM) : [CREAM, BLUE, GOLD, GREEN, PINK][ring]);
    }
    for (const [x, y] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) this.stamp(y > 0 ? HORN : [...HORN].reverse(), 42 + x * 13, mid - 3 + y * 17, x * y > 0 ? CREAM : GOLD);
    for (let i = 0; i < 2; i++) for (const s of [0, 1]) this.stamp(WOMAN[(b + i + s) % 2], s ? R - 11 : L + 1, 64 + i * 18, (i + s) % 2 ? CREAM : GOLD);
  }
}

/** height of the flying carpet at x, z; the same words are in the shader */
export const wave = (x: number, z: number, t: number, amp: number) => amp * (0.17 * Math.sin(z * 1.5 - t * 5) + 0.07 * Math.sin(z * 2.7 + x * 1.1 - t * 7.3) + 0.11 * (x / 1.5) ** 2 * Math.sin(z * 2 - t * 6 + x) + 0.05 * (z / 2.5) ** 2);
