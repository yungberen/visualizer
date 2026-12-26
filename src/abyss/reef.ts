import { rng } from '../util/math';
import { ABYSS, axisX, axisY, floorY } from './swim';

export const KIND_HEIGHT = [1.4, 1.6, 0.6, 1.1]; // branching, fan, brain, tube; × scale

export interface Coral { kind: 0 | 1 | 2 | 3; x: number; y: number; z: number; scale: number; rot: number; hue: number; seed: number }
export interface Kelp { x: number; y: number; z: number; height: number; phase: number }
export interface Rock { x: number; y: number; z: number; r: number; seed: number }

/** One period of reef, rejection-sampled so the swim corridor stays clear. */
export function buildReef(seed: number) {
  const rand = rng(seed);
  const out = <T>(n: number, make: (x: number, y: number, z: number) => T, ok: (x: number, y: number, z: number, o: T) => boolean) => {
    const list: T[] = [];
    for (let tries = 0; list.length < n; tries++) {
      if (tries > 20000) throw new Error('buildReef: rejection sampling exhausted');
      const z = rand() * ABYSS.period;
      const side = rand() < 0.5 ? -1 : 1;
      const x = axisX(z) + side * (1 + rand() * (ABYSS.halfWidth - 0.5));
      const y = floorY(x, z);
      const o = make(x, y, z);
      if (ok(x, y, z, o)) list.push(o);
    }
    return list;
  };
  const clear = (x: number, z: number) => Math.abs(x - axisX(z)) > ABYSS.corridor + 0.4;
  const corals = out<Coral>(
    90,
    (x, y, z) => ({ kind: Math.floor(rand() * 4) as Coral['kind'], x, y, z, scale: 0.5 + rand() * 1.1, rot: rand() * Math.PI * 2, hue: rand(), seed: Math.floor(rand() * 1e6) }),
    (x, y, z, c) => Math.abs(x - axisX(z)) > ABYSS.corridor || y + c.scale * KIND_HEIGHT[c.kind] < axisY(z) - 0.9,
  );
  const kelp = out<Kelp>(40, (x, y, z) => ({ x, y, z, height: 2.5 + rand() * 2.5, phase: rand() * Math.PI * 2 }), (x, _y, z) => clear(x, z));
  const rocks = out<Rock>(24, (x, y, z) => ({ x, y, z, r: 0.6 + rand() * 1.6, seed: Math.floor(rand() * 1e6) }), (x, _y, z, k) => Math.abs(x - axisX(z)) - k.r > ABYSS.corridor + 0.4);
  return { corals, kelp, rocks };
}
