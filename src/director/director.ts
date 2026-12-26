import type { AudioFeatures } from '../audio/audioEngine';
import { DISCRETE_PARAMS, type LivingState, type SceneParams } from '../state';
import { PALETTES } from './palettes';
import { BASE, SCENES, sceneParams, type Energy, type SceneDef } from './scenes';
import { pickWeighted, rng, smoothstep, type Rng } from '../util/math';

export type Transition = 'cut' | 'living';

/** opacities jump at a living transition: the post mask does the blending, a tween would stack two half-transparent scenes */
const LAYER_PARAMS: (keyof SceneParams)[] = ['particles', 'fluid', 'terrain', 'scope', 'cloud', 'camera', 'echo', 'chase', 'weave', 'abyss', 'vacuum', 'choir', 'groove', 'neighbors', 'marrow', 'popup', 'zoetrope', 'iris', 'airhead', 'domino', 'yarn', 'jello', 'ricochet', 'starlings', 'penrose', 'umbra', 'xray', 'crash', 'vitray', 'ebru', 'globe', 'popcorn', 'metro', 'zen', 'bricks', 'chalk', 'doner', 'tribun', 'laundry', 'amphora', 'matryoshka', 'carpet', 'cards', 'museum', 'pinball', 'sailor', 'mitosis', 'mouth'];

/**
 * Automatic director: bar-quantized scene / palette / style changes driven by the music state.
 * Drops force a high-energy cut exactly on the hit; manual picks restart the phrase.
 */
export class Director {
  locked = false;
  current: SceneDef = SCENES[0];
  params: SceneParams = { ...BASE };
  paletteIndex = 0;
  autoAscii = false;
  autoDither = false;
  autoText = false;
  cut = 0;
  lastTransition: Transition = 'cut';
  living: LivingState | null = null;
  private livingPending = false;
  private from: SceneParams = { ...BASE };
  private to: SceneParams = { ...BASE };
  private tStart = 0;
  private dur = 0;
  private bars = 0;
  private history: string[] = [];
  private r: Rng = rng(Date.now() & 0xffff);
  private styleBars = 0;
  hasWords = false;
  /** rolled per scene: fossils in a non-camera scene during calm / breakdown */
  fossilExtra = 0;
  private lastDrop = -1e9;
  /** the scene on screen has already played its own drop */
  private dropped = false;

  constructor() {
    this.go(SCENES[0], 'cut', 0, 120);
  }

  select(i: number, t: number, bpm: number) {
    const def = SCENES[i];
    if (def) this.go(def, 'living', t, bpm, 2);
  }

  next(t: number, bpm: number, cameraOn: boolean) {
    this.go(this.pick('mid', cameraOn), 'cut', t, bpm);
  }

  nextPalette() {
    this.paletteIndex = (this.paletteIndex + 1) % PALETTES.length;
  }

  get palette() {
    return PALETTES[this.paletteIndex];
  }

  private pick(energy: Energy, cameraOn: boolean): SceneDef {
    return (
      pickWeighted(
        SCENES,
        (s) => {
          if (s === this.current || this.history.includes(s.id)) return 0;
          if (s.camera && !cameraOn) return 0;
          return (s.energy.includes(energy) ? 3 : 0.5) * (s.camera ? 2 : 1);
        },
        this.r,
      ) ?? SCENES[0]
    );
  }

  private go(def: SceneDef, tr: Transition, t: number, bpm: number, beats = 4) {
    this.current = def;
    this.history.push(def.id);
    if (this.history.length > 12) this.history.shift();
    this.bars = 0;
    this.dropped = false;
    this.from = { ...this.params };
    this.to = sceneParams(def, this.r, this.hasWords);
    for (const k of DISCRETE_PARAMS) this.params[k] = this.to[k];
    this.tStart = t;
    this.lastTransition = tr;
    this.dur = tr === 'living' ? (60 / bpm) * beats : 0.0001;
    this.cut = tr === 'cut' ? 1 : 0;
    if (tr === 'living') {
      for (const k of LAYER_PARAMS) this.from[k] = this.params[k] = this.to[k];
      this.living = { p: 0, start: false, seed: this.r() };
    } else this.living = null;
    this.livingPending = tr === 'living';
    this.fossilExtra = this.r() < 0.4 ? 1 : 0;
  }

  update(t: number, dt: number, a: AudioFeatures, cameraOn: boolean) {
    this.cut = Math.max(0, this.cut - dt * 2.5);
    const bpm = a.bpm || 120;

    if (a.dropHit) {
      // one payoff per visit; a second hit within seconds still belongs to the same drop
      const stay = this.current.ownDrop && (!this.dropped || t - this.lastDrop < 8);
      this.lastDrop = t;
      this.living = null;
      if (!this.locked && !stay) this.go(this.pick('high', cameraOn), 'cut', t, bpm);
      else {
        this.cut = 1;
        this.bars = 0; // give the payoff its full phrase
        this.dropped = true;
      }
      this.nextPalette();
      if (!stay && this.r() < 0.3) {
        this.autoAscii = this.r() < 0.5;
        this.autoDither = !this.autoAscii;
        this.styleBars = 8;
      }
    } else if (a.barHit) {
      this.bars++;
      if (this.styleBars > 0 && --this.styleBars === 0) this.autoAscii = this.autoDither = false;
      const phrase = a.state === 'calm' ? 16 : 8;
      // ride the tension during a build-up: the drop will cut
      if (!this.locked && a.state !== 'build' && this.bars >= phrase) {
        const energy: Energy = a.state === 'drop' ? 'high' : a.state === 'breakdown' ? 'low' : a.level > 0.55 ? 'high' : 'mid';
        const tr: Transition = a.state === 'drop' || this.r() < 0.25 ? 'cut' : 'living';
        this.go(this.pick(energy, cameraOn), tr, t, bpm);
        if (this.r() < 0.4) this.nextPalette();
        const s = this.r();
        this.autoAscii = s < 0.1;
        this.autoDither = s >= 0.1 && s < 0.2;
        this.styleBars = this.autoAscii || this.autoDither ? 8 : 0;
        this.autoText = this.hasWords && this.r() < 0.35;
      }
      // morph scene: new shape every 2 bars
      if (this.current.id === 'morph' && this.bars % 2 === 0) {
        this.params.shape = this.hasWords && this.r() < 0.4 ? 4 : Math.floor(this.r() * 4);
        this.to.shape = this.params.shape;
      }
    }

    const p = smoothstep(0, 1, (t - this.tStart) / this.dur);
    for (const k of Object.keys(this.to) as (keyof SceneParams)[]) {
      if (DISCRETE_PARAMS.includes(k) || k === 'fossil') continue;
      this.params[k] = this.from[k] + (this.to[k] - this.from[k]) * p;
    }
    this.updateFossil(t, dt, a, cameraOn);

    if (this.living) {
      const lp = (t - this.tStart) / this.dur;
      if (lp >= 1) this.living = null;
      else {
        this.living.p = Math.max(0, lp);
        this.living.start = this.livingPending;
      }
    }
    this.livingPending = false;
  }

  private updateFossil(t: number, dt: number, a: AudioFeatures, cameraOn: boolean) {
    // hold through the drop shatter, then stay hidden for the rest of the drop section
    if (t - this.lastDrop < 0.8) return;
    const quiet = a.state === 'calm' || a.state === 'breakdown';
    const target = !cameraOn || a.state === 'drop' ? 0 : Math.max(this.to.fossil, quiet ? this.fossilExtra : 0);
    this.params.fossil += (target - this.params.fossil) * (1 - Math.exp(-dt / 0.5));
  }
}
