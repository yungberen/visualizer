import { COURSES, SX, SY, WALES } from '../../yarn/knit';
import { HALF_H, HALF_W } from '../../yarn/relief';

const n = (v: number) => v.toFixed(4);
/** courses that unravel together, each lot on its own thread */
export const LOT = 15;

const SURFACE = /* glsl */ `
uniform sampler2D tSheet;  // slope x, slope y, height, height of what presses from behind
uniform float uTime;
vec4 sheet(vec2 p){ return texture2D(tSheet, p / ${n(HALF_W * 2)} * vec2(1.0, ${n(HALF_W / HALF_H)}) + 0.5); }
float relief(vec2 p){ return sheet(p).a; }
vec3 bulge(vec4 s){ return normalize(vec3(-s.xy, 1.0)); }`;

export const KNIT_VERT = /* glsl */ `
${SURFACE}
uniform sampler2D tInk;
uniform float uHead, uFrac, uLen, uRip, uTop, uThick;
attribute vec2 aStitch;   // wale, course from the top
varying vec3 vP, vN, vT; varying vec2 vCloth, vYarn; varying float vDeep, vFree; flat varying int vInk;
const float TAU = 6.2831853;
vec3 knit(vec2 cell, float t, out vec3 N){
  float a = TAU * t;
  vec2 p = vec2((cell.x + t - ${n(WALES / 2)} + 0.235 * sin(2.0 * a)) * ${n(SX)}, uTop - (cell.y + uFrac) * ${n(SY)} - 0.74 * cos(a));
  vec4 sh = sheet(p); N = bulge(sh);
  float z = -0.21 * cos(2.0 * a);
  vDeep = z;
  return vec3(p, sh.z) + N * z;
}
void main(){
  float t = position.x, ang = position.y, lot = floor(aStitch.y / ${n(LOT)}), kr = aStitch.y - lot * ${n(LOT)};
  bool back = mod(kr, 2.0) > 0.5;
  float along = kr * ${n(WALES)} + (back ? ${n(WALES)} - aStitch.x - t : aStitch.x + t), s = uRip * ${n(LOT * WALES)} - along;
  vec3 N, N2, P, Q; float free = 0.0;
  const float LONG = 150.0;
  if (aStitch.y + uFrac > uLen || s > LONG) { gl_Position = vec4(2.0, 2.0, 2.0, 0.0); return; }
  P = knit(aStitch, t, N); float deep = vDeep;
  Q = knit(aStitch, t + 0.03, N2); vDeep = deep;
  if (s > 0.0 && uRip > 0.0) { // pulled out: the thread still remembers its loops for a moment
    float f = uRip * ${n(LOT * WALES)}, fr = floor(f / ${n(WALES)}), fc = f - fr * ${n(WALES)};
    if (mod(fr, 2.0) > 0.5) fc = ${n(WALES)} - fc;
    vec2 c = vec2((fc - ${n(WALES / 2)}) * ${n(SX)}, uTop - (lot * ${n(LOT)} + fr + uFrac) * ${n(SY)});
    vec3 from = vec3(c, sheet(c).z), to = vec3((mod(lot, 2.0) > 0.5 ? 1.0 : -1.0) * 88.0, uTop - lot * 9.0 + 14.0 * sin(lot * 2.4), 58.0 + 10.0 * sin(lot));
    #define ROPE(q) (mix(from, to, pow(q, 1.25)) + vec3(0.0, sin(q * 19.0 - uTime * 46.0 + lot * 2.0), cos(q * 15.0 - uTime * 39.0 + lot)) * 3.4 * q * (1.0 - 0.4 * q) + vec3(0.0, cos(q * LONG * TAU), sin(q * LONG * TAU * 2.0) * 0.5) * 0.5 * (1.0 - q))
    float u = s / LONG, k = smoothstep(0.0, 0.02, u);
    P = mix(P, ROPE(u), k); Q = mix(Q, ROPE(max(u - 0.0003, 0.0)), k);
    N = vec3(0.0, 0.0, 1.0); free = k;
  }
  vec3 T = normalize(Q - P + vec3(1e-5)), B = normalize(cross(N, T)), M = cross(T, B);
  vec3 dir = M * cos(ang) + B * sin(ang);
  vP = P + dir * uThick; vN = dir; vT = T; vFree = free;
  vDeep = deep + dot(dir, N) * uThick;
  vYarn = vec2(aStitch.x + t, ang);
  vCloth = vec2(aStitch.x + t, mod(uHead, 3600.0) - aStitch.y);
  vInk = int(texelFetch(tInk, ivec2(int(aStitch.x), int(mod(uHead - 1.0 - aStitch.y + ${n(COURSES * 4)}, ${n(COURSES)}))), 0).r * 255.0 + 0.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;

const LIGHT = /* glsl */ `
uniform vec3 uKey, uEye, uInks[5], uWall;
uniform float uNight, uKick, uChase;
float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// the relief throws a soft shadow over the cloth
float shade(vec3 p){
  float s = 1.0;
  for (int i = 1; i < 9; i++) { float t = float(i * i) * 0.42; vec3 q = p + uKey * t; s = min(s, 1.0 - clamp((relief(q.xy) - q.z + 0.6) / (0.8 + t * 0.35), 0.0, 1.0)); }
  return s;
}`;

export const KNIT_FRAG = /* glsl */ `
varying vec3 vP, vN, vT; varying vec2 vCloth, vYarn; varying float vDeep, vFree; flat varying int vInk;
${SURFACE}${LIGHT}
void main(){
  vec3 n = normalize(vN), V = normalize(uEye - vP), T = normalize(vT);
  float near = 1.0 - smoothstep(30.0, 85.0, length(uEye - vP));
  // three plies twisted together, and stray fibres along them
  float tw = vYarn.x * 26.0 + vYarn.y, ply = abs(sin(tw * 1.5));
  n = normalize(n + T * cos(tw * 1.5) * sign(sin(tw * 1.5)) * 0.45 * near);
  float fibre = h1(floor(vec2(tw * 5.0, vYarn.x * 40.0 - vYarn.y * 3.0)));
  vec3 base = uInks[clamp(vInk, 0, 4)] * mix(1.0, (0.62 + 0.42 * ply) * (0.88 + 0.24 * fibre), near);
  float deep = mix(smoothstep(-0.5, 0.24, vDeep), 1.0, vFree), sh = mix(shade(vP), 1.0, vFree);
  float wrap = clamp((dot(n, uKey) + 0.3) / 1.3, 0.0, 1.0);          // wool scatters: the light wraps round
  float fuzz = pow(1.0 - max(dot(n, V), 0.0), 2.2);
  vec3 col = base * deep * (0.26 + 0.14 * n.y + 0.95 * wrap * sh) + (base * 0.6 + 0.12) * fuzz * deep * (0.12 + 0.42 * sh);
  // fairy lights behind the wool
  if (uNight > 0.01) {
    vec3 glow = vec3(0.0); vec2 p = vCloth / vec2(11.0, 13.0), g = floor(p);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 id = g + vec2(i, j), c = id + 0.25 + 0.5 * vec2(h1(id), h1(id + 7.0));
      float d = length((p - c) * vec2(11.0, 10.4)), k = mod(id.x + id.y * 2.0, 4.0);
      float on = 0.3 + 0.7 * step(abs(k - uChase), 0.5) * (0.6 + 0.6 * uKick);
      vec3 hue = k < 0.5 ? uInks[2] : k < 1.5 ? uInks[3] : k < 2.5 ? uInks[4] : vec3(1.0, 0.75, 0.4);
      glow += hue * on * (2.4 * exp(-d * d * 0.5) + 1.1 * exp(-d * 0.36));
    }
    vec3 dark = base * deep * (0.08 + 0.42 * wrap * sh * sh) * vec3(0.7, 0.85, 1.25) + (base * 0.75 + 0.25) * glow * (0.35 + 0.65 * deep);
    col = mix(col, dark, uNight * (1.0 - vFree));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

/** The porcelain thing behind the cloth */
export const BODY_VERT = /* glsl */ `
${SURFACE}
varying vec3 vP, vN;
void main(){
  vec2 p = position.xy; p.x *= 1.0 + pow(abs(p.x) / 120.0, 4.0) * 2.0; p.y *= 1.0 + pow(abs(p.y) / 75.0, 4.0);
  vec4 s = sheet(p); vN = bulge(s); vP = vec3(p, s.z) - vN * 0.8;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;

export const BODY_FRAG = /* glsl */ `
varying vec3 vP, vN;
${SURFACE}${LIGHT}
uniform vec4 uFace;   // x, y, roll, size
uniform vec3 uGaze;   // turn, lids, pupil
uniform float uOpen;
void main(){
  vec3 n = bulge(sheet(vP.xy)), V = normalize(uEye - vP), r = reflect(-V, n);
  float up = smoothstep(0.3, 2.2, relief(vP.xy)), sh = shade(vP + vec3(0.0, 0.0, 0.8));
  vec3 base = mix(uWall, uInks[0], up);
  // the wall behind it: big sunrays turning with the beat
  float a = atan(vP.y, vP.x), ray = smoothstep(-0.04, 0.04, sin(a * 9.0 + uTime * 0.7));
  base = mix(mix(uInks[2], uInks[3], ray), uInks[0], up);
  // eyes: wide open once the cloth is gone, shut on the snare
  vec2 q = vP.xy - uFace.xy; float cr = cos(uFace.z), sr = sin(uFace.z);
  q = vec2(q.x * cr + q.y * sr, q.y * cr - q.x * sr) / uFace.w * 1.18; q.x -= uGaze.x * 0.64;
  vec2 e = vec2(abs(q.x) - 0.27, q.y - 0.13); float lid = 0.075 * uGaze.y * (1.0 - e.x * e.x / 0.0196), aa = fwidth(q.x) + 1e-4;
  float in_ = smoothstep(aa, -aa, abs(e.y) - lid) * step(abs(e.x), 0.14) * up;
  vec2 g = vec2(e.x * sign(q.x) - uGaze.x * 0.12, e.y); float d = length(g);
  vec3 eye = mix(vec3(0.97), uInks[4] * 1.5, smoothstep(aa, -aa, d - 0.062));
  eye = mix(eye, vec3(0.02), smoothstep(aa, -aa, d - 0.026 - 0.022 * uGaze.z));
  eye = mix(eye, vec3(1.0), smoothstep(aa, -aa, length(g - vec2(-0.02, 0.028)) - 0.012));
  base = mix(base, uInks[1], smoothstep(aa, -aa, abs(e.y) - lid - 0.012) * step(abs(e.x), 0.15) * up);
  base = mix(base, eye, in_);
  // painted mouth, the same oval the relief is made of
  float m = length(vec2(q.x / (0.25 - uOpen * 0.05), (q.y + 0.4 + uOpen * 0.05) / (0.035 + uOpen * 0.17)));
  float w = fwidth(m) + 1e-4, lx = abs(q.x) / 0.27, ly = q.y + 0.4 + uOpen * 0.05 + 0.022 * exp(-q.x * q.x * 500.0) * step(-0.4, q.y);
  float l = pow(lx, 1.6) + pow(abs(ly) / (0.085 + uOpen * 0.17), 1.7), lips = smoothstep(fwidth(l), -fwidth(l), l - 1.0) * up, inside = smoothstep(w, -w, m - 0.92) * up;
  base = mix(base, uInks[2], lips); base = mix(base, uInks[2] * 0.06, inside);
  // rosy cheeks
  base = mix(base, uInks[2], 0.4 * up * smoothstep(0.13, 0.03, length(vec2(abs(q.x) - 0.43, q.y + 0.13))));
  float strip = smoothstep(0.08, 0.0, abs(r.x + 0.45 * r.y + 0.35) - 0.1) + smoothstep(0.05, 0.0, abs(r.x - 0.75) - 0.04);
  vec3 col = base * (0.52 + 0.1 * n.y + 0.55 * max(dot(n, uKey), 0.0) * sh) + up * strip * 0.2 * (1.0 - inside);
  col = mix(col, col * 0.08 + base * 0.05, uNight);
  gl_FragColor = vec4(col, 1.0);
}`;

export const NEEDLE_VERT = /* glsl */ `
varying vec3 vP, vN;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`;

export const NEEDLE_FRAG = /* glsl */ `
varying vec3 vP, vN;
uniform vec3 uKey, uEye, uInks[5]; uniform float uNight;
void main(){
  vec3 n = normalize(vN), V = normalize(uEye - vP), h = normalize(uKey + V);
  vec3 c = uInks[4] * (0.35 + 0.7 * max(dot(n, uKey), 0.0)) + 0.5 * pow(max(dot(n, h), 0.0), 50.0) + 0.25 * pow(1.0 - max(dot(n, V), 0.0), 3.0);
  gl_FragColor = vec4(c * mix(1.0, 0.12, uNight), 1.0);
}`;
