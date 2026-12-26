import { describe, expect, it } from 'vitest';
import { H, Kilim, W, WOOL } from './kilim';

describe('kilim', () => {
  it('knows only its wool, grows its combs with the music, and moves on the beat', () => {
    const k = new Kilim(), quiet = new Float32Array(24), loud = new Float32Array(24).fill(1), blue = () => k.cells.slice(15 * W, 45 * W).filter((c) => c === 3).length;
    k.draw(0, quiet, 0);
    expect(Math.max(...k.cells)).toBeLessThan(WOOL.length);
    const a = blue(), first = k.cells.slice();
    k.draw(0.1, quiet, 0);
    expect(k.cells).toEqual(first);
    k.draw(0, loud, 0);
    expect(blue()).toBeLessThan(a * 0.6);
    k.draw(1, quiet, 0);
    expect(k.cells).not.toEqual(first);
    expect(k.cells.length).toBe(W * H);
  });
});
