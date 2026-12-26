import type { AudioFeatures } from '../audio/audioEngine';
import type { MusicState } from '../audio/drop';
import type { GlitchUniforms } from '../state';
import { FlashGate } from './flashGate';
import { Ema, pickWeighted, rng, type Rng } from '../util/math';

export type GlitchType = 'tear' | 'swap' | 'block' | 'slit' | 'stutter' | 'mirror' | 'ca' | 'crush' | 'signal' | 'mosh' | 'sort' | 'hud';

interface GEvent {
  type: GlitchType;
  start: number;
  end: number;
  amt: number;
  startFrame: number;
  loop: number;
  grid: number;
  levels: number;
  id: number;
}

const WEIGHTS: Record<MusicState, Partial<Record<GlitchType, number>>> = {
  calm: { tear: 3, ca: 3, swap: 2, hud: 2, block: 1, mirror: 0.5 },
  build: { slit: 3, stutter: 3, block: 2, tear: 2, crush: 1, sort: 1, hud: 1 },
  drop: { crush: 2, swap: 3, stutter: 2, block: 2, mosh: 2, sort: 1.5, mirror: 1, signal: 0.6, ca: 1 },
  breakdown: { slit: 2, mosh: 1.5, ca: 2, tear: 1, sort: 1 },
};
const BUDGET: Record<MusicState, number> = { calm: 0.06, build: 0.16, drop: 0.3, breakdown: 0.07 };
const LONG: GlitchType[] = ['mosh', 'sort', 'slit'];
const GRIDS = [4, 6, 8, 12, 16];

/**
 * Schedules short, beat-quantized glitch events under a frame budget.
 * Effects switch on and off hard (no fades) and their random patterns are held per 16th note.
 */
export class GlitchDirector {
  readonly out: GlitchUniforms = {
    active: false, seed: 0, tear: 0, swap: 0, block: 0, slit: 0, stutter: 0, mirror: 0, ca: 0,
    crush: 0, signal: 0, mosh: 0, sort: 0, sortStart: false, hudScramble: 0, grid: 8,
  };
  private events: GEvent[] = [];
  private busy = new Ema(4, 0);
  private r: Rng = rng(1337);
  private nextId = 1;
  private tick = 0;

  constructor(private gate: FlashGate) {}

  trigger(type: GlitchType, t: number, sixteenths: number, bpm: number, amt = 1) {
    const sx = 60 / bpm / 4;
    if (type === 'signal' && !this.gate.allow(t, this.safe)) return;
    this.events.push({
      type,
      start: t,
      end: t + sixteenths * sx,
      amt,
      startFrame: -1,
      loop: Math.max(3, Math.min(10, Math.round(sx * 60))),
      grid: GRIDS[Math.floor(this.r() * GRIDS.length)],
      levels: 3 + Math.floor(this.r() * 3),
      id: this.nextId++,
    });
  }

  private safe = true;

  update(t: number, dt: number, frame: number, a: AudioFeatures, intensity: number, safe: boolean) {
    this.safe = safe;
    this.events = this.events.filter((e) => e.end > t);
    const bpm = a.bpm || 120;
    if (a.tickHit) this.tick++;

    if (intensity > 0) {
      const busy = this.busy.value;
      const budget = (BUDGET[a.state] + (a.state === 'build' ? a.buildup * 0.15 : 0)) * Math.min(1.5, intensity);
      if (a.dropHit) {
        this.trigger('crush', t, 2, bpm, 1);
        this.trigger('swap', t, 3, bpm, 1);
        this.trigger('stutter', t + (60 / bpm) * 0.5, 4, bpm, 1);
        this.trigger('hud', t, 4, bpm, 1);
        this.trigger('signal', t, 1, bpm, 1);
        this.trigger('mosh', t + 60 / bpm, 8, bpm, 0.8);
      } else if (a.tickHit && busy < budget) {
        const transient = Math.max(a.kick, a.snare * 0.9, a.hat * 0.3);
        const p = intensity * (0.04 + 0.45 * transient) * (a.state === 'drop' ? 1.4 : 1);
        if (this.r() < p) {
          const w = WEIGHTS[a.state];
          const type = pickWeighted(Object.keys(w) as GlitchType[], (k) => w[k] ?? 0, this.r)!;
          const long = LONG.includes(type);
          const n = long ? 2 + Math.floor(this.r() * 6) : 0.5 + Math.floor(this.r() * 4) * 0.5;
          this.trigger(type, t, n, bpm, (0.45 + this.r() * 0.55) * Math.min(1.3, intensity));
          if (this.r() < 0.35 && a.state !== 'calm') this.trigger('ca', t, n, bpm, 0.6);
        }
      }
    }

    const o = this.out;
    o.tear = o.swap = o.block = o.slit = o.stutter = o.mirror = o.ca = o.crush = o.signal = o.mosh = o.sort = o.hudScramble = 0;
    o.sortStart = false;
    for (const e of this.events) {
      if (e.start > t) continue;
      if (e.startFrame < 0) e.startFrame = frame;
      switch (e.type) {
        case 'stutter': {
          const k = frame - e.startFrame;
          o.stutter = Math.min(23, e.loop + k - (k % e.loop));
          break;
        }
        case 'crush':
          o.crush = e.levels;
          break;
        case 'hud':
          o.hudScramble = Math.max(o.hudScramble, e.amt);
          break;
        case 'sort':
          o.sort = Math.max(o.sort, e.amt);
          if (frame === e.startFrame) o.sortStart = true;
          break;
        case 'signal':
          o.signal = 1;
          break;
        default:
          o[e.type] = Math.max(o[e.type], e.amt);
      }
      o.grid = e.grid;
    }
    if (o.swap || o.tear || o.block || o.crush) o.hudScramble = Math.max(o.hudScramble, 0.3);
    o.seed = (this.tick * 7.31) % 997; // pattern held for one 16th note
    o.active = !!(o.tear || o.swap || o.block || o.slit || o.stutter || o.mirror || o.ca || o.crush || o.signal || o.mosh || o.sort);
    this.busy.update(o.active ? 1 : 0, dt);
  }
}
