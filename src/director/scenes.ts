import type { SceneParams } from '../state';

export type Energy = 'low' | 'mid' | 'high';

export interface SceneDef {
  id: string;
  name: string;
  energy: Energy[];
  camera?: boolean;
  /** builds up to and stages its own drop: the director must not cut away from it or cover it with ASCII / dither */
  ownDrop?: boolean;
  params: Partial<SceneParams>;
  /** per-entry variation */
  vary?: (p: SceneParams, r: () => number, hasWords: boolean) => void;
}

export const BASE: SceneParams = {
  particles: 1, fluid: 0, terrain: 0, scope: 0, cloud: 0, camera: 0, echo: 0, fossil: 0, chase: 0, weave: 0, abyss: 0, vacuum: 0, choir: 0, groove: 0, neighbors: 0, marrow: 0, popup: 0, zoetrope: 0, iris: 0, airhead: 0, domino: 0, yarn: 0, jello: 0, ricochet: 0, starlings: 0, penrose: 0, umbra: 0, xray: 0, crash: 0, vitray: 0, ebru: 0, globe: 0, popcorn: 0, metro: 0, zen: 0, bricks: 0, chalk: 0, doner: 0, tribun: 0, laundry: 0, amphora: 0, matryoshka: 0, carpet: 0, cards: 0, museum: 0, pinball: 0, sailor: 0, mitosis: 0, mouth: 0, hud: 1,
  curl: 1, attractor: 0, attractorType: 0, morph: 0, shape: 0, silhouette: 0, hand: 0.6, flow: 0.6, fluidPush: 0,
  pSize: 1.3, pSpeed: 1, pSpread: 1.1, pBright: 1,
  radius: 4.2, height: 0.6, orbit: 0.12, fov: 50, frontal: 0, shake: 0.5,
  feedback: 0.82, fbZoom: 0.25, fbRotate: 0.05, fbWarp: 0.3, bloom: 0.9,
};

const sign = (r: () => number) => (r() < 0.5 ? -1 : 1);

export const SCENES: SceneDef[] = [
  {
    id: 'flux', name: 'FLUX', energy: ['mid', 'high'],
    params: { curl: 1.2, feedback: 0.86, orbit: 0.15 },
    vary: (p, r) => { p.orbit *= sign(r); p.height = -0.4 + r() * 1.6; p.fbRotate = (r() - 0.5) * 0.3; },
  },
  {
    id: 'attractor', name: 'ATTRACTOR', energy: ['low', 'mid'],
    params: { curl: 0.08, attractor: 1, radius: 2.7, feedback: 0.9, fbZoom: 0.08, pSpread: 0.6, pSize: 1.1, pBright: 0.45 },
    vary: (p, r) => { p.attractorType = Math.floor(r() * 4); p.orbit = 0.1 * sign(r); },
  },
  {
    id: 'silhouette', name: 'SILHOUETTE', energy: ['low', 'mid', 'high'], camera: true,
    params: { frontal: 1, camera: 0.5, echo: 0.8, fossil: 1, silhouette: 1, curl: 0.35, flow: 1.2, hand: 1, pSpread: 0.4, feedback: 0.8, fbZoom: 0.04, shake: 0.15, pSize: 1.1 },
  },
  {
    id: 'cloud', name: 'POINTCLOUD', energy: ['mid', 'high'],
    params: { cloud: 1, fossil: 1, particles: 0.35, radius: 2.9, height: 0.25, orbit: 0.22, feedback: 0.72, fbZoom: 0.0, fbWarp: 0.1 },
    vary: (p, r) => { p.orbit *= sign(r); p.height = r() * 0.9 - 0.2; },
  },
  {
    id: 'fluid', name: 'FLUID', energy: ['low', 'mid', 'high'],
    params: { fluid: 1, particles: 0.6, fluidPush: 1, curl: 0.15, frontal: 1, feedback: 0.55, fbZoom: 0.0, fbWarp: 0.0, bloom: 0.75, shake: 0.1, pSpread: 1.6 },
  },
  {
    id: 'terrain', name: 'TERRAIN', energy: ['mid', 'high'],
    params: { terrain: 1, particles: 0.25, feedback: 0.76, fbZoom: 0.35, bloom: 1.1, pSpread: 2.2 },
  },
  {
    id: 'scope', name: 'SCOPE', energy: ['low', 'mid'],
    params: { scope: 1, particles: 0.3, curl: 0.5, radius: 2.6, height: 0.2, feedback: 0.93, fbZoom: 0.3, fbRotate: 0.25, bloom: 0.9 },
    vary: (p, r) => { p.fbRotate *= sign(r); },
  },
  {
    id: 'morph', name: 'MORPH', energy: ['high', 'mid'],
    params: { morph: 1, curl: 0.15, radius: 3.2, orbit: 0.2, feedback: 0.8, fbZoom: 0.15, pSize: 1.0, pBright: 0.6 },
    vary: (p, r, words) => { p.shape = words && r() < 0.35 ? 4 : Math.floor(r() * 4); p.orbit *= sign(r); },
  },
  {
    // own camera and world; low feedback keeps the speed smear without ghosting the city
    id: 'chase', name: 'CHASE', energy: ['mid', 'high'],
    params: { chase: 1, particles: 0, feedback: 0.45, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 1.0, shake: 0 },
  },
  {
    // own camera and world; feedback rotation smears the silk into a slow spiral
    id: 'weave', name: 'WEAVE', energy: ['low', 'mid', 'high'],
    params: { weave: 1, particles: 0, feedback: 0.7, fbZoom: 0.05, fbRotate: 0.08, fbWarp: 0.15, bloom: 1.2, shake: 0 },
    vary: (p, r) => { p.fbRotate *= sign(r); },
  },
  {
    // own camera, target and water FX; mild feedback reads as suspended silt trails
    id: 'abyss', name: 'ABYSS', energy: ['low', 'mid'],
    params: { abyss: 1, particles: 0, feedback: 0.55, fbZoom: 0, fbRotate: 0, fbWarp: 0.12, bloom: 1.15, shake: 0 },
  },
  {
    // own raymarched room, camera and trip effects; feedback stays low: with moving cameras it ghosts the walls
    id: 'vacuum', name: 'SUCTION', energy: ['mid', 'high'],
    params: { vacuum: 1, particles: 0, feedback: 0.15, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 1.1, shake: 0 },
  },
  {
    // own raymarched sea and camera; a little feedback lets the voices linger
    id: 'choir', name: 'CHOIR', ownDrop: true, energy: ['low', 'mid', 'high'],
    params: { choir: 1, particles: 0, feedback: 0.3, fbZoom: 0.1, fbRotate: 0, fbWarp: 0, bloom: 1.0, shake: 0 },
  },
  {
    // own raymarched groove, disc and camera
    id: 'groove', name: 'GROOVE', ownDrop: true, energy: ['mid', 'high'],
    params: { groove: 1, particles: 0, feedback: 0.25, fbZoom: 0.1, fbRotate: 0, fbWarp: 0, bloom: 1.0, shake: 0.2 },
  },
  {
    // own block, street and camera; no feedback: small windows must stay readable
    id: 'neighbors', name: 'NEIGHBORS', ownDrop: true, energy: ['low', 'mid', 'high'],
    params: { neighbors: 1, particles: 0, feedback: 0.12, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.9, shake: 0 },
  },
  {
    // own skeleton, light table and camera; feedback leaves ghost exposures of the last poses
    id: 'marrow', name: 'MARROW', ownDrop: true, energy: ['low', 'mid', 'high'],
    params: { marrow: 1, particles: 0, feedback: 0.6, fbZoom: 0.05, fbRotate: 0, fbWarp: 0, bloom: 1.0, shake: 0.1 },
  },
  {
    // own book, desk and camera; paper is bright and matte: almost no bloom, no feedback
    id: 'popup', name: 'POPUP', ownDrop: true, energy: ['low', 'mid', 'high'],
    params: { popup: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.12, shake: 0, hud: 0 },
  },
  {
    // own light, own persistence: feedback would smear what the strobe freezes
    id: 'zoetrope', name: 'ZOETROPE', ownDrop: true, energy: ['low', 'mid', 'high'],
    params: { zoetrope: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.45, shake: 0 },
  },
  {
    id: 'iris', name: 'IRIS', ownDrop: true, energy: ['low', 'mid', 'high'],
    params: { iris: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.6, shake: 0 },
  },
  {
    // daylight: matte colours, so no feedback and hardly any bloom
    id: 'airhead', name: 'AIRHEAD', ownDrop: true, energy: ['mid', 'high'],
    params: { airhead: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.12, shake: 0, hud: 0 },
  },
  {
    id: 'domino', name: 'DOMINO', ownDrop: true, energy: ['mid', 'high'],
    params: { domino: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.1, shake: 0, hud: 0 },
  },
  {
    id: 'yarn', name: 'YARN', ownDrop: true, energy: ['mid', 'high'],
    params: { yarn: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.15, shake: 0, hud: 0 },
  },
  {
    id: 'jello', name: 'JELLO', ownDrop: true, energy: ['mid', 'high'],
    params: { jello: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.2, shake: 0, hud: 0 },
  },
  {
    id: 'ricochet', name: 'RICOCHET', ownDrop: true, energy: ['mid', 'high'],
    params: { ricochet: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.2, shake: 0, hud: 0 },
  },
  {
    id: 'starlings', name: 'STARLINGS', ownDrop: true, energy: ['mid', 'high'],
    params: { starlings: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.2, shake: 0, hud: 0 },
  },
  {
    id: 'penrose', name: 'PENROSE', ownDrop: true, energy: ['mid', 'high'],
    params: { penrose: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.1, shake: 0, hud: 0 },
  },
  {
    id: 'umbra', name: 'UMBRA', ownDrop: true, energy: ['mid', 'high'],
    params: { umbra: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.2, shake: 0, hud: 0 },
  },
  {
    id: 'xray', name: 'XRAY', ownDrop: true, energy: ['mid', 'high'],
    params: { xray: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.1, shake: 0, hud: 0 },
  },
  {
    id: 'crash', name: 'CRASH', ownDrop: true, energy: ['mid', 'high'],
    params: { crash: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.16, shake: 0, hud: 0 },
  },
  {
    id: 'vitray', name: 'VITRAY', ownDrop: true, energy: ['mid', 'high'],
    params: { vitray: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.3, shake: 0, hud: 0 },
  },
  {
    id: 'ebru', name: 'EBRU', ownDrop: true, energy: ['mid', 'high'],
    params: { ebru: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.06, shake: 0, hud: 0 },
  },
  {
    id: 'globe', name: 'GLOBE', ownDrop: true, energy: ['mid', 'high'],
    params: { globe: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.14, shake: 0, hud: 0 },
  },
  {
    id: 'popcorn', name: 'POPCORN', ownDrop: true, energy: ['mid', 'high'],
    params: { popcorn: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.12, shake: 0, hud: 0 },
  },
  {
    id: 'metro', name: 'METRO', ownDrop: true, energy: ['mid', 'high'],
    params: { metro: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.06, shake: 0, hud: 0 },
  },
  {
    id: 'zen', name: 'ZEN', ownDrop: true, energy: ['mid', 'high'],
    params: { zen: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.08, shake: 0, hud: 0 },
  },
  {
    id: 'bricks', name: 'BRICKS', ownDrop: true, energy: ['mid', 'high'],
    params: { bricks: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.05, shake: 0, hud: 0 },
  },
  {
    id: 'chalk', name: 'CHALK', ownDrop: true, energy: ['mid', 'high'],
    params: { chalk: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.05, shake: 0, hud: 0 },
  },
  {
    id: 'doner', name: 'DONER', ownDrop: true, energy: ['mid', 'high'],
    params: { doner: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.25, shake: 0, hud: 0 },
  },
  {
    id: 'tribun', name: 'TRIBUN', ownDrop: true, energy: ['mid', 'high'],
    params: { tribun: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.3, shake: 0, hud: 0 },
  },
  {
    id: 'laundry', name: 'LAUNDRY', ownDrop: true, energy: ['mid', 'high'],
    params: { laundry: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.05, shake: 0, hud: 0 },
  },
  {
    id: 'amphora', name: 'AMPHORA', ownDrop: true, energy: ['mid', 'high'],
    params: { amphora: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.15, shake: 0, hud: 0 },
  },
  {
    id: 'matryoshka', name: 'MATRYOSHKA', ownDrop: true, energy: ['mid', 'high'],
    params: { matryoshka: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.08, shake: 0, hud: 0 },
  },
  {
    id: 'carpet', name: 'CARPET', ownDrop: true, energy: ['mid', 'high'],
    params: { carpet: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.12, shake: 0, hud: 0 },
  },
  {
    id: 'cards', name: 'CARDS', ownDrop: true, energy: ['mid', 'high'],
    params: { cards: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.08, shake: 0, hud: 0 },
  },
  {
    id: 'museum', name: 'MUSEUM', ownDrop: true, energy: ['mid', 'high'],
    params: { museum: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.05, shake: 0, hud: 0 },
  },
  {
    id: 'pinball', name: 'PINBALL', ownDrop: true, energy: ['mid', 'high'],
    params: { pinball: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.2, shake: 0, hud: 0 },
  },
  {
    id: 'sailor', name: 'SAILOR', ownDrop: true, energy: ['mid', 'high'],
    params: { sailor: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.05, shake: 0, hud: 0 },
  },
  {
    id: 'mitosis', name: 'MITOSIS', ownDrop: true, energy: ['mid', 'high'],
    params: { mitosis: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.2, shake: 0, hud: 0 },
  },
  {
    id: 'mouth', name: 'MOUTH', ownDrop: true, energy: ['mid', 'high'],
    params: { mouth: 1, particles: 0, feedback: 0, fbZoom: 0, fbRotate: 0, fbWarp: 0, bloom: 0.15, shake: 0, hud: 0 },
  },
];

export function sceneParams(def: SceneDef, r: () => number, hasWords: boolean): SceneParams {
  const p: SceneParams = { ...BASE, ...def.params };
  def.vary?.(p, r, hasWords);
  if (p.shape === 4) { p.frontal = 0.85; p.orbit = 0.04; }
  return p;
}
