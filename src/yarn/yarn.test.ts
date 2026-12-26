import { describe, expect, it } from 'vitest';
import { Knitter, WALES } from './knit';
import { RELIEF, SHEET_H, SHEET_W, Sheet, reliefs } from './relief';

describe('knitting', () => {
  it('makes denser motifs where the music is louder', () => {
    const k = new Knitter(), s = new Float32Array(128), out = new Uint8Array(WALES);
    s.fill(1, 0, 12);
    let mid = 0, side = 0;
    for (let i = 0; i < 16; i++) {
      k.listen(s);
      k.course(out, 0);
      if (i % 16 === 0) continue;
      const ground = 0;
      for (let c = 0; c < 8; c++) {
        if (out[WALES / 2 + c] !== ground) mid++;
        if (out[c] !== ground) side++;
      }
    }
    expect(mid).toBeGreaterThan(40);
    expect(side).toBe(0);
  });
  it('reliefs are flat at the border, so the cloth has no step', () => {
    const d = reliefs();
    expect(d.every((m) => m.every(Number.isFinite))).toBe(true);
    for (let i = 0; i < RELIEF; i++) for (const o of [i, (RELIEF - 1) * RELIEF + i, i * RELIEF, i * RELIEF + RELIEF - 1]) for (const c of [0, 1]) expect(d[c][o]).toBeLessThan(0.02);
  });
  it('puts a face and a hand into one sheet', () => {
    const s = new Sheet(), base = { size: 20, push: 1, roll: 0, turn: 0, open: 0 };
    s.update([{ ...base, kind: 0, x: -30, y: 0 }, { ...base, kind: 1, x: 30, y: 0 }], 0, 0);
    const at = (x: number) => s.data[(Math.floor(SHEET_H / 2) * SHEET_W + Math.floor(((x + 66) / 132) * SHEET_W)) * 4 + 3];
    expect(at(-30)).toBeGreaterThan(10);
    expect(at(30)).toBeGreaterThan(4);
    expect(at(0)).toBe(0);
    expect(s.data.every(Number.isFinite)).toBe(true);
  });
});
