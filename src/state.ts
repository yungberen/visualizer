import type { AudioFeatures } from './audio/audioEngine';

export type RGB = [number, number, number];

export interface Palette {
  name: string;
  fg: RGB;
  accent: RGB;
  accent2: RGB;
}

/** Every numeric field tweens between scenes; attractorType / shape switch at the cut. */
export interface SceneParams {
  // layer opacities
  particles: number;
  fluid: number;
  terrain: number;
  scope: number;
  cloud: number;
  camera: number;
  echo: number;
  /** Human Fossils layer: driven by the director, not by the scene tween alone */
  fossil: number;
  /** CHASE layer: skateboarder chased through a night city */
  chase: number;
  /** WEAVE layer: spider spinning an orb web */
  weave: number;
  /** ABYSS layer: diver in a looping underwater canyon */
  abyss: number;
  /** SUCTION layer: upright cat vacuuming up mice */
  vacuum: number;
  /** CHOIR layer: liquid-metal heads that sing the spectrum */
  choir: number;
  /** GROOVE layer: a diamond cutting the live song into a record */
  groove: number;
  /** NEIGHBORS layer: an apartment block that is a spectrum analyser */
  neighbors: number;
  /** MARROW layer: X-ray of a dancing skeleton */
  marrow: number;
  /** POPUP layer: a two-ink pop-up book */
  popup: number;
  /** ZOETROPE layer: a spinning sculpture under a strobe */
  zoetrope: number;
  /** IRIS layer: a giant eye */
  iris: number;
  /** AIRHEAD layer: a field of inflatable tube men */
  airhead: number;
  /** DOMINO layer: a picture of 26 000 dominoes that the music knocks over */
  domino: number;
  /** YARN layer: a sweater the music knits and unravels */
  yarn: number;
  /** JELLO layer: a tower of jelly that jumps */
  jello: number;
  /** RICOCHET layer: a ball for which every hit in the music builds a tower */
  ricochet: number;
  /** STARLINGS layer: telephone wires as a stave, birds as notes, a flock at the drop */
  starlings: number;
  /** PENROSE layer: endless Escher stairs as an engraving, the trick is given away at the drop */
  penrose: number;
  /** UMBRA layer: a cloud of junk whose two shadows dance */
  umbra: number;
  /** XRAY layer: an airport scanner with the band in the luggage and a whale at the drop */
  xray: number;
  /** CRASH layer: a desktop of 1995 that falls apart until its error messages climb out of the monitor */
  crash: number;
  /** VITRAY layer: stained glass saints of the disco; the drop turns the window into a dragon */
  vitray: number;
  /** EBRU layer: paper marbling: drums drop the ink, the drop grows tulips from it */
  ebru: number;
  /** GLOBE layer: a snow globe inside a snow globe; the drop falls through all of them */
  globe: number;
  /** POPCORN layer: corn in a copper pan; the build heats it in the dark, the drop pops all of it and hangs it in the air */
  popcorn: number;
  /** METRO layer: a printed metro map; the build arrives at station DROP, the drop lifts the lines into a roller coaster */
  metro: number;
  /** ZEN layer: a raked sand garden with koi inside the sand; the build rakes a spiral, at the drop they jump */
  zen: number;
  /** BRICKS layer: toy bricks: an assembly manual, at the drop the model dances, at night a sock steps on the bricks */
  bricks: number;
  /** CHALK layer: blackboard band drawn in chalk; the drop flies into the singer's mouth, a sponge clears it for the night */
  chalk: number;
  /** DONER layer: rotisserie that records the spectrum; peeled as one ribbon at the drop, disco ball, and a cat at night */
  doner: number;
  /** TRIBUN layer: stadium crowd that holds cards; the pictures move with the music, phone lights at night */
  tribun: number;
  /** LAUNDRY layer: pastel laundromat: washing machines as equaliser, foam party at the drop, a ride inside the drum */
  laundry: number;
  /** AMPHORA layer: Greek vase with dancing painted people; the drop breaks it, the breakdown mends it with gold */
  amphora: number;
  /** MATRYOSHKA layer: nesting dolls that sing, pack themselves and open endlessly at the drop */
  matryoshka: number;
  /** CARPET layer: kilim woven from the music, then flown through Cappadocia by a cat */
  carpet: number;
  /** CARDS layer: a pack of playing cards: singing quartet, house of cards, storm, solitaire, wall, tunnel */
  cards: number;
  /** MUSEUM layer: famous paintings repainted live by thousands of thick strokes */
  museum: number;
  /** PINBALL layer: a pinball machine with real balls; multiball at the drop, tilt in the breakdown */
  pinball: number;
  /** SAILOR layer: a sailor whose biceps are the kick and whose tattoos are alive */
  sailor: number;
  /** MITOSIS layer: a cell under the microscope that doubles on every beat of the drop */
  mitosis: number;
  /** MOUTH layer: a giant mouth whose teeth are piano keys; the drop dives down the throat */
  mouth: number;
  hud: number;
  // particle behaviour
  curl: number;
  attractor: number;
  attractorType: number;
  morph: number;
  shape: number;
  silhouette: number;
  hand: number;
  flow: number;
  fluidPush: number;
  pSize: number;
  pSpeed: number;
  pSpread: number;
  pBright: number;
  // camera rig
  radius: number;
  height: number;
  orbit: number;
  fov: number;
  frontal: number;
  shake: number;
  // fx
  feedback: number;
  fbZoom: number;
  fbRotate: number;
  fbWarp: number;
  bloom: number;
}

export const DISCRETE_PARAMS: (keyof SceneParams)[] = ['attractorType', 'shape'];

export interface Modes {
  hud: boolean;
  ascii: boolean;
  dither: boolean;
  text: boolean;
  /** multiplier on scene feedback amount */
  feedback: number;
  /** glitch intensity multiplier (0 = off) */
  glitch: number;
  /** master audio reactivity */
  intensity: number;
  /** photosensitive flash limiter */
  safe: boolean;
  /** panic black target (0/1) */
  black: boolean;
  brightness: number;
  mirror: boolean;
}

export interface GlitchUniforms {
  active: boolean;
  seed: number;
  tear: number;
  swap: number;
  block: number;
  slit: number;
  stutter: number; // history offset in frames, 0 = off
  mirror: number;
  ca: number;
  crush: number; // 0 = off, else color levels
  signal: number;
  mosh: number;
  sort: number;
  sortStart: boolean;
  hudScramble: number;
  grid: number;
}

export interface Hand {
  /** screen uv (0..1, y up), already mirrored for display */
  x: number;
  y: number;
  open: number; // 0 fist .. 1 open
  side: 'L' | 'R';
}

export interface Track {
  id: number;
  label: string;
  score: number;
  /** screen uv box, y up, display space */
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  age: number;
  history: number[];
}

export interface VisionFrame {
  active: boolean;
  video: HTMLVideoElement | null;
  videoW: number;
  videoH: number;
  mask: Float32Array | null;
  maskW: number;
  maskH: number;
  maskVersion: number;
  hands: Hand[];
  tracks: Track[];
  persons: number;
}

export interface FrameState {
  t: number;
  dt: number;
  frame: number;
  audio: AudioFeatures;
  vision: VisionFrame;
  scene: SceneParams;
  sceneName: string;
  palette: Palette;
  modes: Modes;
  glitch: GlitchUniforms;
  /** words morph target changes bump this */
  textTarget: { word: string; version: number };
  directorState: string;
  /** camera whip / punch impulse 0..1 */
  cut: number;
  living: LivingState | null;
}

/** a running living transition: p 0..1, start = first frame (post snapshots the old scene), seed picks the growth pattern */
export interface LivingState {
  p: number;
  start: boolean;
  seed: number;
}
