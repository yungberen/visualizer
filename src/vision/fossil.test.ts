import { describe, expect, it } from 'vitest';
import { FossilField } from './fossil';

const W = 256, H = 144;

function block(x0: number, y0: number, size = 10, w = W, h = H) {
  const m = new Float32Array(w * h);
  for (let y = y0; y < y0 + size; y++) for (let x = x0; x < x0 + size; x++) m[y * w + x] = 1;
  return m;
}

const at = (f: FossilField, x: number, y: number) => f.thick[y * f.w + x];

describe('FossilField', () => {
  it('static mask deposits nothing', () => {
    const f = new FossilField(W, H);
    const m = block(50, 50, 40);
    for (let i = 0; i < 10; i++) f.deposit(m, W, H);
    expect(Math.max(...f.thick)).toBe(0);
  });

  it('moving mask deposits along the motion', () => {
    const f = new FossilField(W, H);
    for (let i = 0; i < 8; i++) f.deposit(block(10 + 2 * i, 10), W, H);
    expect(at(f, 12, 15)).toBeGreaterThan(0);
    expect(at(f, 0, 0)).toBe(0);
    expect(at(f, 100, 100)).toBe(0);
  });

  it('ages deposited cells only while stepped', () => {
    const f = new FossilField(W, H);
    for (let i = 0; i < 8; i++) f.deposit(block(10 + 2 * i, 10), W, H);
    const i = 15 * W + 12;
    expect(f.age[i]).toBe(0);
    f.step(10);
    expect(f.age[i]).toBeCloseTo(10, 2);
  });

  it('erodes fossils after 240 s', () => {
    const f = new FossilField(W, H);
    for (let i = 0; i < 8; i++) f.deposit(block(10 + 2 * i, 10), W, H);
    expect(Math.max(...f.thick)).toBeGreaterThan(0);
    f.step(200);
    expect(at(f, 12, 15)).toBeGreaterThan(0); // still a fossil before 240 s
    for (let t = 0; t < 100; t += 0.1) f.step(0.1);
    expect(Math.max(...f.thick)).toBe(0);
  });

  it('coverage cap keeps the frame clear', () => {
    const f = new FossilField(W, H);
    f.thick.fill(1);
    f.age.fill(10);
    f.step(0.01);
    expect(f.coverage).toBeGreaterThan(0.3);
    for (let t = 0; t < 20; t += 0.1) f.step(0.1);
    expect(f.coverage).toBeLessThanOrEqual(0.32);
    expect(f.coverage).toBeGreaterThan(0.1); // trimmed, not wiped
  });

  it('erosion crumbles in patches, not single-cell speckle', () => {
    const f = new FossilField(W, H);
    f.thick.fill(1);
    f.age.fill(10);
    for (let t = 0; t < 3; t += 0.1) f.step(0.1);
    let diff = 0, n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W - 1; x++) { diff += Math.abs(at(f, x, y) - at(f, x + 1, y)); n++; }
    expect(diff / n).toBeLessThan(0.05);
  });

  it('cap counts every visible cell, even thin ones', () => {
    const f = new FossilField(W, H);
    f.thick.fill(0.05); // thin, but drawn
    f.age.fill(10);
    f.step(0.01);
    expect(f.coverage).toBeGreaterThan(0.9);
  });

  it('cap on brand-new trails trims instead of wiping, and dt = 0 stays finite', () => {
    const f = new FossilField(W, H);
    f.thick.fill(1);
    f.age.fill(0); // a crowd moved everywhere this very update
    f.coverage = 1;
    f.step(0);
    expect(Number.isFinite(f.thick[0])).toBe(true);
    f.step(0.1);
    const mean = f.thick.reduce((s, v) => s + v, 0) / f.thick.length;
    expect(mean).toBeGreaterThan(0.5);
  });

  it('cap erodes oldest first', () => {
    const f = new FossilField(W, H);
    f.thick.fill(1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f.age[y * W + x] = x < W / 2 ? 200 : 1;
    for (let t = 0; t < 3; t += 0.1) f.step(0.1);
    let left = 0, right = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) (x < W / 2 ? (left += at(f, x, y)) : (right += at(f, x, y)));
    expect(left).toBeLessThan(right * 0.5);
  });

  it('shatter breaks only young cells', () => {
    const f = new FossilField(W, H);
    const a = 20 * W + 20, b = 40 * W + 40;
    f.thick[a] = 0.8; f.age[a] = 100;
    f.thick[b] = 0.8; f.age[b] = 5;
    expect(f.shatter()).toBe(1);
    expect(f.shatterProgress).toBe(0);
    f.step(0.6);
    expect(f.thick[a]).toBeCloseTo(0.8, 5);
    expect(f.thick[b]).toBe(0);
    expect(f.breaking[b]).toBe(0);
    expect(f.shatterProgress).toBe(-1);
  });

  it('shatter with nothing young does not start', () => {
    const f = new FossilField(W, H);
    f.thick[100] = 0.8; f.age[100] = 100;
    expect(f.shatter()).toBe(0);
    expect(f.shatterProgress).toBe(-1);
  });

  it('pause forgets old masks so reappearing does not stamp a blob', () => {
    const f = new FossilField(W, H);
    for (let i = 0; i < 4; i++) f.deposit(block(10, 10, 20), W, H);
    f.pause();
    f.deposit(block(120, 60, 20), W, H); // person moved while fossils were hidden
    expect(Math.max(...f.thick)).toBe(0);
  });

  it('resizes when mask size changes', () => {
    const f = new FossilField(W, H);
    expect(() => f.deposit(new Float32Array(192 * 144), 192, 144)).not.toThrow();
    expect(f.w).toBe(192);
    expect(f.thick.length).toBe(192 * 144);
  });

  it('packs thick, age and breaking into RGBA', () => {
    const f = new FossilField(4, 4);
    f.thick[5] = 0.5; f.age[5] = 120; f.breaking[5] = 1;
    const out = new Float32Array(16 * 4);
    f.packRGBA(out);
    expect([...out.slice(20, 24)]).toEqual([0.5, 0.5, 1, 0]);
  });
});
