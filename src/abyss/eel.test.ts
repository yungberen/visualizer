import { describe, expect, it } from 'vitest';
import { EEL_SEGMENTS, eelPoints, eelVisibility } from './eel';
import { ABYSS, Swim, axisX, axisY } from './swim';

const DT = 1 / 60;

/** 120 s of swimming through calm, build and drop: every frame hands the eel's points to `each` */
function run(each: (p: Float32Array, s: number) => void) {
  const sw = new Swim(), out = new Float32Array(EEL_SEGMENTS * 3);
  for (let i = 0; i < 120 * 60; i++) {
    const t = i * DT, ph = t % 30;
    sw.update({ level: 0.6, bass: 0.5, kick: (t * 2) % 1 < 0.1 ? 1 : 0, buildup: ph > 15 && ph < 25 ? (ph - 15) / 10 : 0, drop: ph >= 25 ? Math.exp(-(ph - 25)) : 0 }, DT);
    eelPoints(t, sw.s, out);
    each(out, sw.s);
  }
}

describe('eel', () => {
  it('eel keeps its distance', () => {
    let min = Infinity;
    run((p, s) => {
      for (let i = 0; i < EEL_SEGMENTS; i++) {
        min = Math.min(min, Math.hypot(p[i * 3] - axisX(s), p[i * 3 + 1] - axisY(s), p[i * 3 + 2] - s));
      }
    });
    // diver bobs 0.15 around axisY
    expect(min - 0.15).toBeGreaterThanOrEqual(ABYSS.minEelGap);
  });

  it('eel hugs a wall', () => {
    let worst = Infinity;
    run((p) => {
      for (let i = 0; i < EEL_SEGMENTS; i++) worst = Math.min(worst, Math.abs(p[i * 3] - axisX(p[i * 3 + 2])));
    });
    expect(worst).toBeGreaterThan(ABYSS.halfWidth - 1.5);
  });

  it('switches wall every loop', () => {
    const p = new Float32Array(EEL_SEGMENTS * 3);
    eelPoints(1, 0, p);
    const a = Math.sign(p[0] - axisX(p[2]));
    eelPoints(14.01, 0, p);
    // the whole body changes wall at once, not just the head
    for (let i = 0; i < EEL_SEGMENTS; i++) expect(Math.sign(p[i * 3] - axisX(p[i * 3 + 2]))).toBe(-a);
  });

  it('hidden when calm', () => {
    expect(eelVisibility(0, 0, 'calm')).toBe(0);
    expect(eelVisibility(1, 0, 'build')).toBe(1);
    expect(eelVisibility(0, 1, 'drop')).toBeCloseTo(0.6, 6);
  });
});
