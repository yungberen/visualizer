/** The cloth: stitches across, courses down, and their size */
export const WALES = 128, COURSES = 90, SX = 1, SY = 0.8, MOTIF = 8;

const TILES = [
  ['........', '........', '........', '........', '........', '........', '........', '........'],
  ['........', '...x....', '..xxx...', '...x....', '........', '.......x', 'x.....xx', '.......x'],
  ['x......x', '.x....x.', '..x..x..', '...xx...', 'x......x', '.x....x.', '..x..x..', '...xx...'],
  ['...xx...', '..xxxx..', '.xx..xx.', 'xx....xx', 'xx....xx', '.xx..xx.', '..xxxx..', '...xx...'],
  ['x..xx..x', '.x.xx.x.', '..xxxx..', 'xxxxxxxx', 'xxxxxxxx', '..xxxx..', '.x.xx.x.', 'x..xx..x'],
  ['xx.xx.xx', 'x.xxxx.x', '.xxxxxx.', 'xxx..xxx', 'xxx..xxx', '.xxxxxx.', 'x.xxxx.x', 'xx.xx.xx'],
];
/** ground, motif: a new pair for every band of courses */
const PAIRS = [[0, 2], [2, 0], [4, 0], [0, 1], [3, 1], [1, 3]] as const;

/** Knits Fair Isle from the spectrum: the louder a band, the denser the motif its stitches make. */
export class Knitter {
  /** courses knitted so far */
  n = 0;
  private heard = new Float32Array(WALES / MOTIF);
  private level = new Uint8Array(WALES / MOTIF);

  listen(spectrum: Float32Array) {
    for (let m = 0; m < this.heard.length; m++) {
      // low notes in the middle of the cloth
      const out = Math.abs(m - (this.heard.length - 1) / 2) - 0.5, bin = Math.round(3 + out * out * 2.1);
      this.heard[m] = Math.max(this.heard[m], spectrum[Math.min(127, bin)] ?? 0);
    }
  }

  /** writes the inks of the next course */
  course(out: Uint8Array, at: number) {
    const r = this.n % MOTIF;
    if (r === 0) {
      this.heard.forEach((v, m) => (this.level[m] = Math.min(5, Math.floor(v * 5.6))));
      this.heard.fill(0);
    }
    const [ground, motif] = PAIRS[Math.floor(this.n / (MOTIF * 2)) % PAIRS.length], line = this.n % (MOTIF * 2) === 0;
    for (let c = 0; c < WALES; c++) out[at + c] = line ? motif : TILES[this.level[Math.floor(c / MOTIF)]][r][c % MOTIF] === 'x' ? motif : ground;
    this.n++;
  }
}
