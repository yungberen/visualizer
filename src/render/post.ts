import * as THREE from 'three';
import { Pass, Swap, makeRT } from './pass';
import { ACES, HASH, NOISE } from './glsl';
import type { FrameState } from '../state';

export const HIST_DEPTH = 24;

const FEEDBACK = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene, tPrev;
uniform float uAmt, uZoom, uRot, uWarp, uTime, uAspect;
${HASH}
${NOISE}
void main(){
  vec2 p = vUv - 0.5; p.x *= uAspect;
  float c = cos(uRot), s = sin(uRot);
  p = mat2(c, -s, s, c) * p;
  p /= 1.0 + uZoom;
  if (uWarp > 0.0) p += uWarp * 0.006 * vec2(snoise(vec3(p * 2.5, uTime * 0.15)), snoise(vec3(p * 2.5 + 7.3, uTime * 0.15)));
  p.x /= uAspect;
  vec3 prev = texture(tPrev, p + 0.5).rgb;
  prev = max(prev * uAmt - 0.0025, 0.0); // the epsilon guarantees trails decay to true black
  vec3 sc = texture(tScene, vUv).rgb;
  // max, not add: trails persist without stacking brightness into grey haze
  gl_FragColor = vec4(max(sc, prev), 1.0);
}`;

const BRIGHT = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform float uThreshold;
void main(){
  vec3 c = texture(tSrc, vUv).rgb;
  float l = max(c.r, max(c.g, c.b));
  float k = clamp((l - uThreshold) / 0.6, 0.0, 1.0);
  gl_FragColor = vec4(c * k * k, 1.0);
}`;

const DOWN = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel;
void main(){
  vec3 c = texture(tSrc, vUv).rgb * 0.5;
  c += (texture(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
      + texture(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb) * 0.125;
  gl_FragColor = vec4(c, 1.0);
}`;

const UP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel;
void main(){
  vec3 c = texture(tSrc, vUv).rgb * 4.0;
  c += (texture(tSrc, vUv + vec2(uTexel.x, 0.0)).rgb + texture(tSrc, vUv - vec2(uTexel.x, 0.0)).rgb
      + texture(tSrc, vUv + vec2(0.0, uTexel.y)).rgb + texture(tSrc, vUv - vec2(0.0, uTexel.y)).rgb) * 2.0;
  c += (texture(tSrc, vUv + uTexel).rgb + texture(tSrc, vUv - uTexel).rgb
      + texture(tSrc, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture(tSrc, vUv + vec2(-uTexel.x, uTexel.y)).rgb);
  gl_FragColor = vec4(c / 16.0 * 0.8, 1.0);
}`;

const COMP = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc, tBloom, tGlyph;
uniform float uBloom, uCA, uExposure, uAscii, uDither, uCell, uDitherPx, uGlyphs, uTime;
uniform vec2 uRes;
uniform vec3 uFg, uAccent;
${HASH}
${ACES}
vec3 shade(vec2 uv){
  vec2 d = uv - 0.5;
  vec3 c = vec3(texture(tSrc, 0.5 + d * (1.0 + uCA)).r, texture(tSrc, uv).g, texture(tSrc, 0.5 + d * (1.0 - uCA)).b);
  c = pow(max(c, 0.0), vec3(1.3)); // contrast: sparse haze sinks to black, dense structure stays
  c += texture(tBloom, uv).rgb * uBloom;
  return aces(c * uExposure);
}
float bayer2(vec2 a){ a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a){ return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float bayer8(vec2 a){ return bayer4(0.5 * a) * 0.25 + bayer2(a); }
void main(){
  vec3 base = shade(vUv);
  vec3 col = base;
  if (uAscii > 0.001) {
    vec2 px = vUv * uRes;
    vec2 cell = floor(px / uCell);
    vec3 cc = shade((cell + 0.5) * uCell / uRes);
    float l = clamp(luma(cc) * 1.3, 0.0, 0.999);
    float idx = floor(l * uGlyphs);
    vec2 f = fract(px / uCell);
    float g = texture(tGlyph, vec2((idx + f.x) / uGlyphs, f.y)).r;
    vec3 tint = mix(uFg, uAccent, step(0.82, l));
    col = mix(col, tint * g * (0.35 + l), uAscii);
  }
  if (uDither > 0.001) {
    vec2 px = floor(vUv * uRes / uDitherPx);
    vec3 dc = shade((px + 0.5) * uDitherPx / uRes);
    float l = luma(dc);
    float th = bayer8(px);
    vec3 d = l * 1.15 > th ? (l > 0.75 + th * 0.25 ? uAccent : uFg) : vec3(0.0);
    col = mix(col, d, uDither);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const COPY = /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc; void main(){ gl_FragColor = texture(tSrc, vUv); }`;

// living transition 1/2: the old scene's snapshot keeps flowing along a curl field and slowly fades
const MELT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
uniform float uAmt, uDecay, uTime, uAspect;
${HASH}
${NOISE}
void main(){
  vec2 q = vUv * vec2(uAspect, 1.0) * 1.6;
  float z = uTime * 0.12, e = 0.01;
  vec2 v = vec2(snoise(vec3(q + vec2(0.0, e), z)) - snoise(vec3(q - vec2(0.0, e), z)),
               -(snoise(vec3(q + vec2(e, 0.0), z)) - snoise(vec3(q - vec2(e, 0.0), z)))) / (2.0 * e);
  gl_FragColor = vec4(texture(tSrc, vUv - v * uAmt).rgb * uDecay, 1.0);
}`;

// living transition 2/2: the new scene grows out of the old one along a field; the front glows, the old side breaks into dots
const LIVING = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tNew, tOld;
uniform float uP, uSeed, uKick, uBass, uTime, uAspect;
uniform vec2 uRes;
uniform vec3 uAccent;
${HASH}
${NOISE}
float fbm(vec3 p){ return snoise(p) * 0.5 + snoise(p * 2.03) * 0.25 + snoise(p * 4.07) * 0.125; }
void main(){
  vec2 a = vec2(uAspect, 1.0);
  vec3 nw = texture(tNew, vUv).rgb;
  vec3 od = texture(tOld, vUv).rgb;
  float n = clamp(fbm(vec3(vUv * a * 2.2, uTime * 0.25 + uSeed * 10.0)) * 0.6 + 0.5, 0.0, 1.0);
  float shape = floor(uSeed * 3.0);
  float field;
  if (shape < 0.5) field = clamp(luma(od) * 1.3, 0.0, 1.0) * 0.55 + n * 0.45;     // grows out of the old scene's light
  else if (shape < 1.5) field = (1.0 - length((vUv - 0.5) * a) / 0.95) * 0.7 + n * 0.3; // from the centre out
  else {                                                                              // organic sweep from a random side
    float ang = uSeed * 6.2831853;
    field = (dot((vUv - 0.5) * a, vec2(cos(ang), sin(ang))) / length(a) + 0.5) * 0.7 + n * 0.3;
  }
  field = clamp(field, 0.0, 1.0);
  float p = uP * uP * (3.0 - 2.0 * uP);
  float edge = 0.1 + uKick * 0.08;
  float thr = mix(1.0 + edge, -edge, p);
  float m = smoothstep(thr, thr + edge, field);

  // old pixels near the front break away as a drifting dot grid
  float near = smoothstep(thr - 0.12, thr, field) * (1.0 - m);
  float cs = max(3.0, floor(uRes.y / 240.0));
  vec2 px = vUv * uRes;
  vec2 cell = floor(px / cs);
  float h = hash21(cell);
  vec2 drift = (vec2(hash21(cell + 7.1), hash21(cell + 3.3)) - 0.5) * near * 0.03 + vec2(0.0, near * near * 0.02);
  vec3 dotCol = texture(tOld, (cell + 0.5) * cs / uRes - drift).rgb;
  float dotMask = (1.0 - smoothstep(0.22, 0.42, length(fract(px / cs) - 0.5))) * step(near * 0.75, h);
  vec3 oldSide = mix(od, dotCol * dotMask * 1.4, near);

  // thin in screen space: the field is smooth in places, a band in field units would be a wide blob there
  float seam = 1.0 - smoothstep(0.0, max(fwidth(field), 1e-4) * 1.5, abs(field - thr - edge * 0.5));
  float halo = m * (1.0 - m) * 4.0 * 0.12;
  vec3 col = mix(oldSide, nw, m) + uAccent * (seam + halo) * (0.6 + uBass);
  gl_FragColor = vec4(col, 1.0);
}`;

const MOSH = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tCur, tPrev, tVel;
uniform float uAmt, uSeed, uBlock, uVelScale, uHasVel, uTime;
uniform vec2 uRes;
${HASH}
${NOISE}
void main(){
  vec2 blk = floor(vUv * uRes / uBlock);
  float keep = step(hash21(blk + uSeed), uAmt);
  vec2 v = uHasVel > 0.5 ? texture(tVel, vUv).xy * uVelScale
    : vec2(snoise(vec3(blk * 0.08, uTime * 0.3)), snoise(vec3(blk * 0.08 + 11.0, uTime * 0.3))) * 0.004;
  vec2 q = (floor(vUv * uRes / 2.0) + 0.5) * 2.0 / uRes; // smear in 2px steps: reads as compression, not blur
  vec3 prev = texture(tPrev, q - v).rgb;
  vec3 cur = texture(tCur, vUv).rgb;
  gl_FragColor = vec4(mix(cur, prev, keep), 1.0);
}`;

/** One odd-even transposition step of a luminance pixel sort, restricted to a brightness band. */
const SORT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc; uniform float uPass, uLo, uHi; uniform vec2 uRes, uDir;
${HASH}
void main(){
  vec2 px = floor(vUv * uRes);
  float i = dot(px, uDir);
  bool even = mod(i + uPass, 2.0) < 1.0;
  vec2 opx = px + uDir * (even ? 1.0 : -1.0);
  vec4 a = texture(tSrc, (px + 0.5) / uRes);
  if (any(lessThan(opx, vec2(0.0))) || any(greaterThanEqual(opx, uRes))) { gl_FragColor = a; return; }
  vec4 b = texture(tSrc, (opx + 0.5) / uRes);
  float la = luma(a.rgb), lb = luma(b.rgb);
  bool inA = la > uLo && la < uHi, inB = lb > uLo && lb < uHi;
  if (!inA || !inB) { gl_FragColor = a; return; }
  gl_FragColor = even ? (la <= lb ? a : b) : (la >= lb ? a : b);
}`;

const GLITCH = /* glsl */ `
precision highp sampler2DArray;
varying vec2 vUv;
uniform sampler2D tCur, tMosh, tSort;
uniform sampler2DArray tHist;
uniform float uSeed, uTear, uSwap, uBlock, uSlit, uStutter, uMirror, uCA, uCrush, uSignal, uMosh, uSort, uGrid, uHead, uDepth, uTime, uSortLo, uSortHi;
uniform vec2 uRes;
${HASH}
vec3 hist(vec2 uv, float back){ return texture(tHist, vec3(uv, mod(uHead - back + uDepth * 4.0, uDepth))).rgb; }
vec3 src(vec2 uv){
  vec3 c = uStutter > 0.0 ? hist(uv, uStutter) : texture(tCur, uv).rgb;
  if (uSlit > 0.001) {
    float k = floor(abs(uv.y - 0.5) * 2.0 * (uDepth - 1.0) * uSlit);
    c = hist(uv, k);
  }
  if (uBlock > 0.001) {
    vec2 g = vec2(uGrid * 1.7778, uGrid) * 2.0;
    vec2 cell = floor(uv * g);
    float r = hash21(cell + uSeed * 3.1);
    if (r < uBlock * 0.45) {
      vec2 cuv = (cell + 0.5) / g;
      float kind = hash21(cell + uSeed * 7.7);
      if (kind < 0.4) c = hist(uv, 2.0 + floor(kind * 20.0));                                  // frozen block
      else if (kind < 0.75) c = floor(texture(tCur, cuv).rgb * 4.0 + 0.5) / 4.0;              // quantized macroblock
      else c = texture(tCur, uv + (hash22(cell + uSeed) - 0.5) * vec2(0.12, 0.0)).rgb;        // shifted block
    }
  }
  if (uMosh > 0.001) c = mix(c, texture(tMosh, uv).rgb, uMosh);
  if (uSort > 0.001) {
    vec3 s = texture(tSort, uv).rgb;
    float l = luma(s);
    c = mix(c, s, uSort * step(uSortLo, l) * step(l, uSortHi));
  }
  return c;
}
void main(){
  vec2 uv = vUv;
  if (uMirror > 0.001) {
    float n = 2.0 + floor(hash11(uSeed) * 4.0);
    float f = fract(uv.x * n);
    uv.x = mix(uv.x, (floor(uv.x * n) + (mod(floor(uv.x * n), 2.0) < 1.0 ? f : 1.0 - f)) / n, uMirror);
  }
  if (uTear > 0.001) {
    float bands = 24.0 + floor(hash11(uSeed + 1.0) * 48.0);
    float band = floor(uv.y * bands);
    float r = hash11(band * 13.7 + uSeed);
    if (r < uTear * 0.55) uv.x += floor((hash11(band + uSeed * 2.0) - 0.5) * 32.0) / 32.0 * 0.25 * uTear;
  }
  if (uSwap > 0.001) {
    vec2 g = vec2(uGrid * 1.7778, uGrid);
    vec2 cell = floor(uv * g);
    if (hash21(cell + uSeed) < uSwap * 0.4) uv = (floor(hash22(cell * 1.3 + uSeed) * g) + fract(uv * g)) / g;
  }
  uv = fract(uv);
  vec3 c;
  if (uCA > 0.001) {
    vec2 d = uv - 0.5;
    float k = uCA * 0.03 * (0.4 + dot(d, d) * 3.0);
    c = vec3(src(uv + d * k).r, src(uv).g, src(uv - d * k).b);
  } else c = src(uv);
  if (uCrush > 0.5) c = floor(c * uCrush + 0.5) / uCrush;
  if (uSignal > 0.001) {
    vec2 g = abs(fract(vUv * vec2(16.0, 9.0)) - 0.5);
    float grid = step(0.485, max(g.x, g.y)) * 0.08;
    vec2 cc = abs(vUv - 0.5);
    float cross = step(cc.x, 0.0007) * step(cc.y, 0.06) + step(cc.y, 0.0012) * step(cc.x, 0.034);
    c = mix(c, vec3(grid + cross * 0.5), uSignal);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const FINAL = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc, tOverlay;
uniform float uVignette, uGrain, uTime, uBright, uBlack, uHudJitter, uSeed, uHasOverlay;
uniform vec2 uRes;
${HASH}
void main(){
  vec3 c = texture(tSrc, vUv).rgb;
  if (uHasOverlay > 0.5) {
    vec2 ouv = vUv;
    if (uHudJitter > 0.001) {
      float band = floor(vUv.y * 60.0);
      if (hash11(band + uSeed) < uHudJitter * 0.5) ouv.x += (hash11(band * 3.1 + uSeed) - 0.5) * 0.03;
    }
    vec4 o = texture(tOverlay, ouv);
    c = mix(c, o.rgb, o.a);
  }
  vec2 d = vUv - 0.5;
  c *= 1.0 - uVignette * pow(length(d * vec2(1.0, 0.8)) * 1.35, 2.6);
  float l = luma(c);
  c += (hash21(vUv * uRes + fract(uTime * 7.31) * 517.0) - 0.5) * uGrain * (0.25 + l);
  c = max(c - 0.004, 0.0) / 0.996; // black floor clamp: projector black stays black
  gl_FragColor = vec4(c * uBright * (1.0 - uBlack), 1.0);
}`;

function glyphAtlas(): { tex: THREE.CanvasTexture; n: number } {
  const chars = ' .`:-=+*ox%#&@WM';
  const s = 48;
  const c = document.createElement('canvas');
  c.width = s * chars.length;
  c.height = s;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.font = `${s * 0.86}px "JetBrains Mono", Menlo, monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < chars.length; i++) g.fillText(chars[i], i * s + s / 2, s / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return { tex, n: chars.length };
}

export interface PostInputs {
  scene: THREE.Texture;
  vel: THREE.Texture | null;
  velScale: number;
  overlay: THREE.Texture | null;
}

export class Post {
  private w = 1;
  private h = 1;
  private fb!: Swap;
  private bloom: THREE.WebGLRenderTarget[] = [];
  private comp!: THREE.WebGLRenderTarget;
  private hist!: THREE.WebGLArrayRenderTarget;
  private mosh!: Swap;
  private sort!: Swap;
  private glitch!: THREE.WebGLRenderTarget;
  /** living transition: melting snapshot of the old scene, and the composited result */
  private from!: Swap;
  private livingRT!: THREE.WebGLRenderTarget;
  private fromValid = false;
  private livingShown = false;
  private head = 0;
  private sortRunning = false;
  private sortPassIdx = 0;
  private p: Record<string, Pass>;
  private glyph = glyphAtlas();

  constructor() {
    const v2 = () => ({ value: new THREE.Vector2() });
    this.p = {
      feedback: new Pass(FEEDBACK, { tScene: { value: null }, tPrev: { value: null }, uAmt: { value: 0 }, uZoom: { value: 0 }, uRot: { value: 0 }, uWarp: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 } }),
      bright: new Pass(BRIGHT, { tSrc: { value: null }, uThreshold: { value: 0.7 } }),
      down: new Pass(DOWN, { tSrc: { value: null }, uTexel: v2() }),
      up: new Pass(UP, { tSrc: { value: null }, uTexel: v2() }, { blending: THREE.AdditiveBlending, transparent: true }),
      comp: new Pass(COMP, {
        tSrc: { value: null }, tBloom: { value: null }, tGlyph: { value: this.glyph.tex }, uBloom: { value: 1 }, uCA: { value: 0.002 }, uExposure: { value: 1 },
        uAscii: { value: 0 }, uDither: { value: 0 }, uCell: { value: 10 }, uDitherPx: { value: 3 }, uGlyphs: { value: this.glyph.n }, uTime: { value: 0 }, uRes: v2(),
        uFg: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() },
      }),
      copy: new Pass(COPY, { tSrc: { value: null } }),
      melt: new Pass(MELT, { tSrc: { value: null }, uAmt: { value: 0 }, uDecay: { value: 1 }, uTime: { value: 0 }, uAspect: { value: 1 } }),
      living: new Pass(LIVING, {
        tNew: { value: null }, tOld: { value: null }, uP: { value: 0 }, uSeed: { value: 0 }, uKick: { value: 0 }, uBass: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 },
        uRes: v2(), uAccent: { value: new THREE.Color() },
      }),
      mosh: new Pass(MOSH, { tCur: { value: null }, tPrev: { value: null }, tVel: { value: null }, uAmt: { value: 0 }, uSeed: { value: 0 }, uBlock: { value: 16 }, uVelScale: { value: 0 }, uHasVel: { value: 0 }, uTime: { value: 0 }, uRes: v2() }),
      sort: new Pass(SORT, { tSrc: { value: null }, uPass: { value: 0 }, uLo: { value: 0.25 }, uHi: { value: 0.9 }, uRes: v2(), uDir: { value: new THREE.Vector2(0, 1) } }),
      glitch: new Pass(GLITCH, {
        tCur: { value: null }, tMosh: { value: null }, tSort: { value: null }, tHist: { value: null },
        uSeed: { value: 0 }, uTear: { value: 0 }, uSwap: { value: 0 }, uBlock: { value: 0 }, uSlit: { value: 0 }, uStutter: { value: 0 }, uMirror: { value: 0 }, uCA: { value: 0 },
        uCrush: { value: 0 }, uSignal: { value: 0 }, uMosh: { value: 0 }, uSort: { value: 0 }, uGrid: { value: 8 }, uHead: { value: 0 }, uDepth: { value: HIST_DEPTH },
        uTime: { value: 0 }, uSortLo: { value: 0.25 }, uSortHi: { value: 0.9 }, uRes: v2(),
      }),
      final: new Pass(FINAL, {
        tSrc: { value: null }, tOverlay: { value: null }, uVignette: { value: 0.55 }, uGrain: { value: 0.035 }, uTime: { value: 0 }, uBright: { value: 1 }, uBlack: { value: 0 },
        uHudJitter: { value: 0 }, uSeed: { value: 0 }, uHasOverlay: { value: 0 }, uRes: v2(),
      }),
    };
  }

  setSize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.disposeTargets();
    this.w = w;
    this.h = h;
    this.fb = new Swap(w, h);
    this.bloom = [];
    for (let i = 1; i <= 5; i++) this.bloom.push(makeRT(Math.ceil(w / 2 ** i), Math.ceil(h / 2 ** i)));
    const ldr = { type: THREE.UnsignedByteType };
    this.comp = makeRT(w, h, ldr);
    this.glitch = makeRT(w, h, ldr);
    this.from = new Swap(w, h, ldr);
    this.livingRT = makeRT(w, h, ldr);
    this.fromValid = this.livingShown = false; // a resize mid-transition snaps to the new scene instead of melting a black buffer
    this.mosh = new Swap(w, h, ldr);
    this.sort = new Swap(Math.ceil(w / 2), Math.ceil(h / 2), { ...ldr, filter: THREE.NearestFilter });
    this.hist = new THREE.WebGLArrayRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), HIST_DEPTH, { type: THREE.UnsignedByteType });
    this.hist.texture.minFilter = this.hist.texture.magFilter = THREE.LinearFilter;
    this.p.comp.u.uRes.value.set(w, h);
    this.p.living.u.uRes.value.set(w, h);
    this.p.mosh.u.uRes.value.set(w, h);
    this.p.glitch.u.uRes.value.set(w, h);
    this.p.final.u.uRes.value.set(w, h);
    this.p.sort.u.uRes.value.set(Math.ceil(w / 2), Math.ceil(h / 2));
  }

  render(r: THREE.WebGLRenderer, fs: FrameState, inp: PostInputs, fg: THREE.Color, accent: THREE.Color, bright: number) {
    const p = this.p;
    const sp = fs.scene;
    const k = fs.dt * 60;
    const a = fs.audio;

    // feedback loop
    const fbAmt = Math.min(0.985, sp.feedback * fs.modes.feedback);
    const f = p.feedback.u;
    f.tScene.value = inp.scene;
    f.tPrev.value = this.fb.read.texture;
    f.uAmt.value = Math.pow(fbAmt, k);
    f.uZoom.value = (sp.fbZoom * (1 + a.bass * 0.8 + fs.cut * 4)) * 0.01 * k;
    f.uRot.value = sp.fbRotate * 0.01 * k * (1 + a.mid);
    f.uWarp.value = sp.fbWarp * (1 + a.high);
    f.uTime.value = fs.t;
    f.uAspect.value = this.w / this.h;
    p.feedback.render(r, this.fb.write);
    this.fb.swap();
    const hdr = this.fb.read.texture;

    // bloom
    p.bright.u.tSrc.value = hdr;
    p.bright.u.uThreshold.value = 0.55;
    p.bright.render(r, this.bloom[0]);
    for (let i = 1; i < this.bloom.length; i++) {
      p.down.u.tSrc.value = this.bloom[i - 1].texture;
      p.down.u.uTexel.value.set(1 / this.bloom[i - 1].width, 1 / this.bloom[i - 1].height);
      p.down.render(r, this.bloom[i]);
    }
    for (let i = this.bloom.length - 1; i > 0; i--) {
      p.up.u.tSrc.value = this.bloom[i].texture;
      p.up.u.uTexel.value.set(1 / this.bloom[i].width, 1 / this.bloom[i].height);
      p.up.render(r, this.bloom[i - 1], 0, false);
    }

    // grade + stylize
    const c = p.comp.u;
    c.tSrc.value = hdr;
    c.tBloom.value = this.bloom[0].texture;
    c.uBloom.value = sp.bloom * (1 + a.kick * 0.6);
    c.uCA.value = 0.0015 + a.bass * 0.002;
    c.uExposure.value = 1 + a.kick * (fs.modes.safe ? 0.12 : 0.35) * fs.modes.intensity;
    c.uAscii.value = fs.modes.ascii ? 1 : 0;
    c.uDither.value = fs.modes.dither ? 1 : 0;
    c.uCell.value = Math.max(6, Math.round(this.h / 90));
    c.uDitherPx.value = Math.max(2, Math.round(this.h / 300));
    c.uFg.value.copy(fg);
    c.uAccent.value.copy(accent);
    const lv = fs.living;
    if (lv?.start) {
      // comp still holds last frame here: that (or last frame's half-morph) is the old scene
      p.copy.u.tSrc.value = this.livingShown ? this.livingRT.texture : this.comp.texture;
      p.copy.render(r, this.from.read);
      this.fromValid = true;
    }
    p.comp.render(r, this.comp);

    let base: THREE.Texture = this.comp.texture;
    this.livingShown = false;
    if (lv && this.fromValid) {
      const mu = p.melt.u;
      mu.tSrc.value = this.from.read.texture;
      mu.uAmt.value = (0.0004 + a.bass * 0.001) * k;
      mu.uDecay.value = Math.pow(0.997, k);
      mu.uTime.value = fs.t;
      mu.uAspect.value = this.w / this.h;
      p.melt.render(r, this.from.write);
      this.from.swap();
      const lu = p.living.u;
      lu.tNew.value = this.comp.texture;
      lu.tOld.value = this.from.read.texture;
      lu.uP.value = lv.p;
      lu.uSeed.value = lv.seed;
      lu.uKick.value = a.kick * fs.modes.intensity;
      lu.uBass.value = a.bass * fs.modes.intensity;
      lu.uTime.value = fs.t;
      lu.uAspect.value = this.w / this.h;
      lu.uAccent.value.copy(accent);
      p.living.render(r, this.livingRT);
      base = this.livingRT.texture;
      this.livingShown = true;
    } else if (!lv) this.fromValid = false;

    // history ring for slit-scan / stutter / frozen blocks
    this.head = (this.head + 1) % HIST_DEPTH;
    p.copy.u.tSrc.value = base;
    p.copy.render(r, this.hist as unknown as THREE.WebGLRenderTarget, this.head);

    const g = fs.glitch;
    let out: THREE.Texture = base;
    if (g.active) {
      if (g.mosh > 0) {
        const m = p.mosh.u;
        m.tCur.value = base;
        m.tPrev.value = this.mosh.read.texture;
        m.tVel.value = inp.vel;
        m.uHasVel.value = inp.vel ? 1 : 0;
        m.uVelScale.value = inp.velScale;
        m.uAmt.value = 0.82 + g.mosh * 0.15;
        m.uSeed.value = Math.floor(fs.t * 8);
        m.uBlock.value = Math.max(8, Math.round(this.h / 60));
        m.uTime.value = fs.t;
        p.mosh.render(r, this.mosh.write);
        this.mosh.swap();
      }
      if (g.sort > 0) {
        if (g.sortStart || !this.sortRunning) {
          p.copy.u.tSrc.value = base;
          p.copy.render(r, this.sort.read);
          this.sortRunning = true;
          const vertical = Math.random() < 0.6;
          p.sort.u.uDir.value.set(vertical ? 0 : 1, vertical ? 1 : 0);
          p.sort.u.uLo.value = p.glitch.u.uSortLo.value = 0.15 + Math.random() * 0.2;
          p.sort.u.uHi.value = p.glitch.u.uSortHi.value = 0.75 + Math.random() * 0.24;
        }
        for (let i = 0; i < 12; i++) {
          p.sort.u.tSrc.value = this.sort.read.texture;
          p.sort.u.uPass.value = this.sortPassIdx++ % 2;
          p.sort.render(r, this.sort.write);
          this.sort.swap();
        }
      } else this.sortRunning = false;

      const u = p.glitch.u;
      u.tCur.value = base;
      u.tMosh.value = this.mosh.read.texture;
      u.tSort.value = this.sort.read.texture;
      u.tHist.value = this.hist.texture;
      u.uHead.value = this.head;
      u.uSeed.value = g.seed;
      u.uTear.value = g.tear;
      u.uSwap.value = g.swap;
      u.uBlock.value = g.block;
      u.uSlit.value = g.slit;
      u.uStutter.value = g.stutter;
      u.uMirror.value = g.mirror;
      u.uCA.value = g.ca;
      u.uCrush.value = g.crush;
      u.uSignal.value = g.signal;
      u.uMosh.value = g.mosh;
      u.uSort.value = g.sort;
      u.uGrid.value = g.grid;
      u.uTime.value = fs.t;
      p.glitch.render(r, this.glitch);
      out = this.glitch.texture;
    } else {
      // keep the mosh buffer fresh so a new mosh event starts from the current frame
      p.copy.u.tSrc.value = base;
      p.copy.render(r, this.mosh.read);
      this.sortRunning = false;
    }

    const fu = p.final.u;
    fu.tSrc.value = out;
    fu.tOverlay.value = inp.overlay;
    fu.uHasOverlay.value = inp.overlay ? 1 : 0;
    fu.uTime.value = fs.t;
    fu.uBright.value = bright;
    fu.uHudJitter.value = g.active ? Math.max(g.tear, g.swap, g.hudScramble) : 0;
    fu.uSeed.value = g.seed;
    p.final.render(r, null);
  }

  setBlack(v: number) {
    this.p.final.u.uBlack.value = v;
  }

  private disposeTargets() {
    if (!this.fb) return;
    this.fb.dispose();
    this.bloom.forEach((b) => b.dispose());
    this.comp.dispose();
    this.glitch.dispose();
    this.from.dispose();
    this.livingRT.dispose();
    this.mosh.dispose();
    this.sort.dispose();
    this.hist.dispose();
  }

  dispose() {
    this.disposeTargets();
    for (const k in this.p) this.p[k].dispose();
    this.glyph.tex.dispose();
  }
}
