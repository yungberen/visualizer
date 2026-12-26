import { describe, expect, it } from 'vitest';
import { Avoider, CITY, OBSTACLE, Route } from './route';
import { rng } from '../util/math';

const nearGrid = (v: number) => Math.abs(v - Math.round(v / CITY.block) * CITY.block);

describe('Route', () => {
  it('is a continuous unit-speed path with a continuous heading', () => {
    const r = new Route(7);
    r.ensure(2000);
    let prev = r.pose(0);
    for (let s = 0.1; s < 2000; s += 0.1) {
      const p = r.pose(s);
      expect(Math.hypot(p.x - prev.x, p.z - prev.z)).toBeLessThan(0.1 + 1e-6);
      expect(p.hx * prev.hx + p.hz * prev.hz).toBeGreaterThan(0.99);
      prev = p;
    }
  });

  it('stays on streets: always on a grid line, or inside an intersection while turning', () => {
    const r = new Route(3);
    r.ensure(3000);
    for (let s = 0; s < 3000; s += 0.5) {
      const p = r.pose(s);
      expect(Math.min(nearGrid(p.x), nearGrid(p.z))).toBeLessThan(CITY.radius + 1e-6);
    }
  });

  it('turns both left and right', () => {
    const r = new Route(11);
    r.ensure(4000);
    const turns = r.turns();
    expect(turns.filter((t) => t > 0).length).toBeGreaterThan(3);
    expect(turns.filter((t) => t < 0).length).toBeGreaterThan(3);
  });

  it('keeps obstacles off intersections and spaced apart', () => {
    const r = new Route(5);
    r.ensure(3000);
    expect(r.obstacles.length).toBeGreaterThan(30);
    for (const o of r.obstacles) {
      const p = r.pose(o.s);
      expect(Math.max(nearGrid(p.x), nearGrid(p.z))).toBeGreaterThanOrEqual(9 - 1e-6); // the cross-axis distance to the nearest node
      expect(p.curve).toBe(0);
    }
    for (let i = 1; i < r.obstacles.length; i++) expect(r.obstacles[i].s - r.obstacles[i - 1].s).toBeGreaterThanOrEqual(10);
  });

  it('prune keeps memory bounded on a long run', () => {
    const r = new Route(1);
    for (let s = 0; s < 20000; s += 50) {
      r.ensure(s + 200);
      r.prune(s - 60);
    }
    expect(r.pieceCount).toBeLessThan(40);
    expect(r.obstacles.length).toBeLessThan(40);
  });

  it('is deterministic per seed', () => {
    const a = new Route(9), b = new Route(9);
    a.ensure(800);
    b.ensure(800);
    expect(a.pose(777)).toEqual(b.pose(777));
  });
});

describe('Avoider', () => {
  function run(speed: number, seed: number) {
    const route = new Route(seed);
    const kid = new Avoider(rng(seed));
    let hits = 0, passed = 0;
    let s = 0;
    const dt = 1 / 60;
    let next = 0;
    while (s < 3000) {
      route.ensure(s + 120);
      kid.update(s, speed, dt, route.obstacles);
      s += speed * dt;
      while (next < route.obstacles.length && route.obstacles[next].s < s) {
        const o = route.obstacles[next++];
        passed++;
        const inLane = Math.abs(kid.lat - o.lane * CITY.lane) < OBSTACLE.halfWidth + 0.4;
        const cleared = o.kind === 'low' && kid.y > OBSTACLE.lowHeight;
        if (inLane && !cleared) hits++;
      }
    }
    return { hits, passed };
  }

  it('clears every obstacle at cruising speed', () => {
    const { hits, passed } = run(14, 4);
    expect(passed).toBeGreaterThan(50);
    expect(hits).toBe(0);
  });

  it('clears every obstacle at drop speed', () => {
    const { hits, passed } = run(24, 8);
    expect(passed).toBeGreaterThan(50);
    expect(hits).toBe(0);
  });

  it('clears back-to-back obstacles in one lane at drop speed (still airborne from the first)', () => {
    expect(run(24, 1).hits).toBe(0);
  });

  it('weaving never leaves the street', () => {
    const route = new Route(2);
    const kid = new Avoider(rng(2));
    for (let i = 0, s = 0; i < 5000; i++, s += 0.25) {
      route.ensure(s + 120);
      if (i % 30 === 0) kid.weave(s, route.obstacles);
      kid.update(s, 15, 1 / 60, route.obstacles);
      expect(Math.abs(kid.lat)).toBeLessThanOrEqual(CITY.lane + 1e-6);
    }
  });
});

describe('Route driven by the music', () => {
  it('in manual mode waits at each junction until told which way, and stays continuous', () => {
    const r = new Route(4);
    r.ensure(1000, false);
    const stops: number[] = [];
    const dirs = [1, 0, -1, -1, 0, 1, 1, -1] as const;
    for (const d of dirs) {
      expect(r.junction).not.toBeNull();
      stops.push(r.junction!);
      r.decide(d);
      r.ensure(1000, false);
    }
    expect(r.turns().slice(-dirs.length)).toEqual([...dirs]);
    for (let i = 1; i < stops.length; i++) expect(stops[i]).toBeGreaterThan(stops[i - 1]);
    let prev = r.pose(0);
    for (let s = 0.1; s < stops[stops.length - 1]; s += 0.1) {
      const p = r.pose(s);
      expect(Math.hypot(p.x - prev.x, p.z - prev.z)).toBeLessThan(0.1 + 1e-6);
      expect(p.hx * prev.hx + p.hz * prev.hz).toBeGreaterThan(0.99);
      expect(Math.min(nearGrid(p.x), nearGrid(p.z))).toBeLessThan(CITY.radius + 1e-6);
      prev = p;
    }
  });

  it('spawned obstacles stay off intersections, apart from the others and sorted', () => {
    const r = new Route(6);
    r.ensure(2000);
    const R = rng(3);
    let ok = 0;
    for (let i = 0; i < 4000; i++) {
      const o = r.spawn(R() * 2000, (Math.floor(R() * 3) - 1) as -1 | 0 | 1, R() < 0.5 ? 'low' : 'tall');
      if (o) ok++;
    }
    expect(ok).toBeGreaterThan(20);
    for (const o of r.obstacles) {
      const p = r.pose(o.s);
      expect(p.curve).toBe(0);
      expect(Math.max(nearGrid(p.x), nearGrid(p.z))).toBeGreaterThanOrEqual(9 - 1e-6);
    }
    for (let i = 1; i < r.obstacles.length; i++) expect(r.obstacles[i].s - r.obstacles[i - 1].s).toBeGreaterThanOrEqual(10);
  });

  /** runner + pursuer on a lazily decided route, obstacles popping up on the beat in the runner's lane, random hops */
  function musicRun(speed: number, seed: number) {
    const route = new Route(seed);
    const R = rng(seed + 50);
    const kid = new Avoider(rng(seed)), cop = new Avoider(rng(seed + 1), 7);
    let s = 0, sP = -9, hits = 0, passed = 0, spawned = 0, hops = 0;
    const dt = 1 / 60, beat = 60 / 128;
    let t = 0, nextBeat = beat;
    const check = (a: number, b: number, av: Avoider) => {
      for (const o of route.obstacles) {
        if (!(o.s > a && o.s <= b)) continue;
        passed++;
        const inLane = Math.abs(av.lat - o.lane * CITY.lane) < OBSTACLE.halfWidth + 0.4;
        if (inLane && !(o.kind === 'low' && av.y > OBSTACLE.lowHeight)) hits++;
      }
    };
    while (s < 3000) {
      t += dt;
      route.ensure(s + 32, false);
      const j = route.junction;
      if (j !== null && j - s < Math.max(12, speed * beat)) route.decide((Math.floor(R() * 3) - 1) as -1 | 0 | 1);
      if (t >= nextBeat) {
        nextBeat += beat;
        const n = Math.ceil(15 / (speed * beat));
        if (R() < 0.6 && route.spawn(s + n * speed * beat, kid.lane as -1 | 0 | 1, R() < 0.7 ? 'low' : 'tall')) spawned++;
        else if (R() < 0.4 && kid.hop(s, speed, route.obstacles)) hops++;
        if (R() < 0.3) kid.weave(s, route.obstacles);
      }
      kid.update(s, speed, dt, route.obstacles);
      const s0 = s;
      s += speed * dt;
      check(s0, s, kid);
      const gap = 4 + 12 * (0.5 + 0.5 * Math.sin(t * 0.3));
      const vP = Math.max(0, Math.min(24, speed + (s - sP - gap) * 0.8));
      cop.update(sP, vP, dt, route.obstacles);
      const p0 = sP;
      sP += vP * dt;
      check(p0, sP, cop);
      route.prune(sP - 40);
    }
    return { hits, passed, spawned, hops };
  }

  for (const [speed, seed] of [[14, 2], [14, 9], [24, 3], [24, 11]] as const) {
    it(`runner and pursuer clear obstacles that pop up on the beat, with hops (speed ${speed}, seed ${seed})`, () => {
      const r = musicRun(speed, seed);
      expect(r.spawned).toBeGreaterThan(25); // 3 km is ~125 s at 24 m/s: fewer beats per metre
      expect(r.hops).toBeGreaterThan(10);
      expect(r.hits).toBe(0);
    });
  }

  it('hop refuses when a low obstacle is close enough that the runner would still be in the air', () => {
    const route = new Route(1);
    route.ensure(400);
    const kid = new Avoider(rng(1));
    const o = route.obstacles.find((q) => q.kind === 'low')!;
    expect(kid.hop(o.s - 6, 20, route.obstacles)).toBe(false);
    expect(kid.airborne).toBe(false);
  });
});

