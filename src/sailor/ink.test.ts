import { describe, expect, it } from 'vitest';
import { arms, flight, kraken, love } from './ink';

describe('tattoos', () => {
  it('draw only real numbers and leave the canvas as they found it', () => {
    let deep = 0, calls = 0;
    const g = new Proxy({} as Record<string, unknown>, {
      get: (_, k) => (...v: unknown[]) => {
        calls++;
        if (k === 'save') deep++;
        if (k === 'restore') deep--;
        for (const x of v) if (typeof x === 'number') expect(Number.isFinite(x), String(k)).toBe(true);
        return { addColorStop() {} };
      },
      set: (_, k, v) => {
        if (typeof v === 'number') expect(Number.isFinite(v), String(k)).toBe(true);
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    for (const beats of [0, 7.3, 211.9]) {
      const m = { beats, kick: 1, bands: new Float32Array(24).fill(0.6), pump: [0.1, 1.5] as [number, number] };
      for (const draw of [arms, kraken, love]) draw(g, m);
      flight(g, m, 0.5);
      expect(deep).toBe(0);
    }
    expect(calls).toBeGreaterThan(1000);
  });
});
