import { LONG, RISE, SHORT, TURN } from '../../penrose/stairs';
import { HASH, NOISE } from '../glsl';

/** Everything is drawn like an engraving: paper, ink lines that swell with the shadow, two spot colours */
const PLATE = /* glsl */ `
uniform vec3 uPaper, uInk, uSpot, uSpot2, uEye; uniform float uNight, uFar, uTime;
// lines across s that keep their distance on the paper however far away the face is
float lines(float s, float dark){
  float l = log2(fwidth(s) * 5.5 + 1e-7), p = exp2(floor(l)), f = l - floor(l), w = clamp(dark, 0.0, 1.0);
  float a = abs(fract(s / p) - 0.5) * 2.0, b = abs(fract(s / (2.0 * p) + 0.25) - 0.5) * 2.0;
  float aa = fwidth(s) / p * 2.0;
  float fine = smoothstep(aa, -aa, 1.0 - a - w * (1.0 - f)), wide = smoothstep(aa * 0.5, -aa * 0.5, 1.0 - b - w);
  return max(fine, wide) * step(0.004, w);
}
float engrave(vec2 q, float dark){
  float d = mix(dark, 0.62 - 0.75 * dark, uNight), k = lines(q.x * 0.5 + q.y, d * 0.72);
  k = max(k, lines(q.y * 0.5 - q.x, (d - 0.42) * 0.8)); return max(k, lines(q.x + q.y * 2.6, (d - 0.72) * 1.2));
}
vec3 press(vec3 base, float ink, float d){ float haze = 1.0 - exp(-max(d - 9.0, 0.0) * 0.024 * uFar); return mix(mix(base, uInk, ink), uPaper, haze); }`;

export const SKY_FRAG = /* glsl */ `
varying vec2 vUv; uniform float uAspect, uSunSize, uLevel, uSpin; uniform vec2 uSunAt;
${HASH}${NOISE}${PLATE}
void main(){
  vec2 q = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0), s = q - uSunAt; float r = length(s), n = 0.5 + 0.36 * snoise(vec3(q * vec2(0.55, 1.9) + vec2(uTime * 0.02, 0.0), 1.7)) + 0.2 * snoise(vec3(q * vec2(1.7, 5.0) + vec2(uTime * 0.03, 0.0), 6.1));
  float disc = smoothstep(0.004, -0.004, r - uSunSize), c = smoothstep(0.52, 0.9, n);
  vec3 col = mix(uPaper, mix(uSpot2, uPaper, 0.12), disc * mix(1.0, 0.75, uNight));
  // rays cut with a ruler, clouds with a loose hand
  float a = atan(s.y, s.x) + uSpin, ray = abs(fract(a * 22.0) - 0.5) * 2.0, wr = 0.10 + 0.4 * uLevel * smoothstep(0.1, 0.0, r - uSunSize - 0.35 - 0.3 * hash21(vec2(floor(a * 22.0), 1.0))), e = fwidth(a * 22.0) * 2.0;
  if (e > 1.0) e = 0.1;
  float k = smoothstep(e, -e, 1.0 - ray - wr) * step(uSunSize + 0.05, r) * (1.0 - c) * 0.55;
  k = max(k, engrave(q * vec2(0.35, 1.0) + 0.02 * vec2(0.0, snoise(vec3(q * 5.0, 2.0))), 0.16 + 0.34 * c * step(0.0, r - uSunSize)) * smoothstep(0.35, 0.65, c));
  gl_FragColor = vec4(mix(col, uInk, k * 0.8), 1.0);
}`;

const PATH = /* glsl */ `
const float N = ${TURN}.0, L = ${LONG}.0, S = ${SHORT}.0, H = ${RISE};
uniform float uStretch, uFirst, uLast; uniform vec4 uWaves;
vec3 tile(float k){
  float j = floor(k / N), i = k - j * N; vec2 p = i < L ? vec2(i, 0.0) : i < 2.0 * L ? vec2(L, i - L) : i < 2.0 * L + S ? vec2(3.0 * L - i, L) : vec2(L - S, 3.0 * L + S - i);
  return vec3(p.x + (L - S) * j, k * H, p.y + (L - S) * j);
}
// a jolt that runs up and down the stairs; the same on every turn while the trick has to hold
float jolt(float k){ float d = abs(k - uWaves.x) - uWaves.y; return uWaves.z * exp(-d * d * 0.09); }
vec3 out3(vec3 p, float k){ p.y += (uStretch - 1.0) * k * H + jolt(k); return p; }`;

export const STONE_VERT = /* glsl */ `
attribute float aK; uniform sampler2D tKeys; ${PATH}
varying vec3 vL, vN, vP; flat varying vec4 vKey; flat varying float vLen;
void main(){
  float i = mod(aK, N); vKey = texelFetch(tKeys, ivec2(int(i + 0.5), 0), 0); vKey.w = aK;
  // the steps hang down as far as their part of the spectrum is loud
  float show = step(uFirst, aK) * step(aK, uLast); vLen = 0.75 + 1.25 * vKey.x;
  vec3 p = position; vL = vec3(p.x, p.y * vLen, p.z); vN = normal;
  p = tile(aK) + vec3(p.x, p.y * vLen - 0.13 * vKey.y, p.z); p = out3(p, aK); if (show < 0.5) p = vec3(0.0, -1e5, 0.0);
  vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const SHADE = /* glsl */ `
uniform sampler2D tShadow; uniform mat4 uSunMat; uniform vec3 uSun;
float shade(vec3 p, vec3 n){
  vec3 s = (uSunMat * vec4(p + n * 0.03, 1.0)).xyz * 0.5 + 0.5; if (any(greaterThan(abs(s - 0.5), vec3(0.499)))) return 1.0;
  float l = 0.0; vec2 px = 1.4 / vec2(textureSize(tShadow, 0)); for (int i = 0; i < 9; i++) l += step(s.z - 0.0012, texture2D(tShadow, s.xy + vec2(i % 3 - 1, i / 3 - 1) * px).r); return l / 9.0;
}`;

export const STONE_FRAG = /* glsl */ `
varying vec3 vL, vN, vP; flat varying vec4 vKey; flat varying float vLen;
${HASH}${PLATE}${SHADE}
void main(){
  vec3 n = normalize(vN); float d = length(uEye - vP), ink, dark; vec3 base = uPaper;
  vec2 q = abs(n.y) > 0.5 ? vL.xz : abs(n.x) > 0.5 ? vec2(vP.z, vL.y) : vec2(vP.x, vL.y); float light = shade(vP, n), flick = vKey.y;
  if (n.y > 0.5) {
    dark = 0.03 + 0.5 * (1.0 - light); base = mix(uPaper, uSpot2, 0.9 * smoothstep(0.02, 0.6, flick));
    vec2 e = (0.5 - abs(vL.xz)) / (fwidth(vL.xz) + 1e-6); ink = smoothstep(1.6, 0.4, min(e.x, e.y));
  } else if (n.y < -0.5) { dark = 0.92; ink = 0.0; }
  else {
    float side = abs(n.x) > 0.5 ? vL.z : vL.x, y = -vL.y;
    dark = (abs(n.x) > 0.5 ? 0.24 : 0.58) + 0.28 * (1.0 - light) + 0.12 * smoothstep(0.35, 1.0, y / vLen);
    // a moulding under the tread, then a niche with a round top
    vec2 fw = vec2(fwidth(side), fwidth(y)) + 1e-6; float m = abs(y - 0.17); ink = smoothstep(1.4, 0.4, m / fw.y); dark += 0.3 * smoothstep(0.1, 0.0, y - 0.17) * step(0.17, y);
    vec2 a = vec2(side, y - 0.62); float w = length(vec2(a.x, min(a.y, 0.0))) - 0.27, aw = fwidth(w) + 1e-6; w = max(w, y - vLen + 0.12);
    ink = max(ink, smoothstep(1.5, 0.5, abs(w) / aw)); if (w < 0.0) dark = 0.86 - 0.3 * smoothstep(-0.2, 0.25, side) ;
    ink = max(ink, smoothstep(1.4, 0.4, (vLen - y) / fw.y)); ink = max(ink, smoothstep(1.2, 0.2, (0.5 - abs(side)) / fw.x) * 0.55); ink = max(ink, smoothstep(2.6, 0.8, y / fw.y)); if (y < 0.15) dark += 0.18;
  }
  ink = max(ink, engrave(q * 1.7, clamp(dark, 0.0, 1.0)));
  gl_FragColor = vec4(press(base, ink, d), 1.0);
}`;

export const MONK_VERT = /* glsl */ `
attribute float aKind; attribute vec2 aWho;  // place in the row, lane
uniform float uClimb, uHop; ${PATH}
varying vec3 vP, vN, vL; flat varying vec3 vWho; varying float vKind;
float hash(float x){ return fract(sin(x * 12.9898) * 43758.5453); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void main(){
  // one lane goes up and the other goes down, and neither gets anywhere
  float up = aWho.y, go = up * uClimb, turn = floor(go * 0.5), k = aWho.x * 2.0 + go - turn * 2.0, id = aWho.x - turn + (up < 0.0 ? 500.0 : 0.0), r = hash(id);
  float f = floor(k), t = k - f; vec3 a = tile(f), b = tile(f + 1.0), at = mix(a, b, t); vec2 dir = normalize(b.xz - a.xz + 1e-5);
  vec2 dirB = normalize(tile(f + 2.0).xz - b.xz + 1e-5); dir = normalize(mix(dir, dirB, smoothstep(0.6, 1.0, t)) + 1e-4);
  // feet only meet the steps they stand on
  at.y = mix(a.y, b.y, up > 0.0 ? smoothstep(0.0, 0.45, t) : smoothstep(0.55, 1.0, t)) + 0.09 * sin(3.14159 * t) + uHop * (0.35 + 0.65 * r) * (0.5 + 0.5 * sin(id * 2.4));
  vec3 p = position, n = normal; vL = p; float beat = sin((go + aWho.x) * 3.14159 );
  if (aKind > 1.5) { float s = sign(p.x); p.z += 0.09 * s * beat; p.y += 0.06 * max(0.0, s * cos((go + aWho.x) * 3.14159)); }
  else { mat2 R = rot(0.07 * beat); p.xy = R * p.xy; n.xy = R * n.xy; p.z += 0.12 * p.y * p.y; }
  vec2 face = dir * up; vec2 side = vec2(face.y, -face.x);
  p = vec3(side.x * p.x + face.x * p.z, p.y, side.y * p.x + face.y * p.z); n = vec3(side.x * n.x + face.x * n.z, n.y, side.y * n.x + face.y * n.z);
  vec2 lane = vec2(dir.y, -dir.x) * 0.25 * up * up; p += at + vec3(lane.x, 0.0, lane.y) * (up > 0.0 ? 1.0 : -1.0); p = out3(p, k);
  if (k < uFirst + 0.5 || k > uLast - 0.5) p = vec3(0.0, -1e5, 0.0);
  vP = p; vN = n; vWho = vec3(id, up, r); vKind = aKind; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const MONK_FRAG = /* glsl */ `
varying vec3 vP, vN, vL; flat varying vec3 vWho; varying float vKind; uniform float uKick;
${HASH}${PLATE}${SHADE}
void main(){
  vec3 n = normalize(vN), V = normalize(uEye - vP); float d = length(uEye - vP), light = max(dot(n, uSun), 0.0) * shade(vP, n), rim = 1.0 - max(dot(n, V), 0.0);
  vec3 base = vWho.y > 0.0 ? uSpot : mix(uInk, uPaper, 0.35); float dark = 0.62 - 0.62 * light, ink = 0.0;
  float a = atan(vL.x, vL.z);
  // folds of the cloak, and nobody inside the hood
  if (vKind < 0.5) { dark += 0.16 * sin(a * 9.0 + vWho.z * 9.0) * smoothstep(0.5, 0.1, vL.y); vec2 h = vec2(vL.x, vL.y - 0.605) / vec2(0.062, 0.082); if (vL.z > 0.0 && dot(h, h) < 1.0) { gl_FragColor = vec4(press(mix(uInk * 0.6, uPaper * 0.3, uNight), 0.0, d), 1.0); return; } }
  if (vKind > 1.5) base = mix(uInk, uPaper, 0.15);
  if (vKind > 0.5 && vKind < 1.5) { base = mix(uSpot2, vec3(1.0), 0.25 * uNight) * (1.0 + 0.5 * uNight * uKick); dark = 0.0; }
  ink = smoothstep(0.62, 0.8, rim) * 0.9 * step(vKind, 0.5);
  ink = max(ink, engrave(vec2(a * 0.12, vL.y + 0.04 * sin(a * 3.0)) * 2.4, clamp(dark, 0.0, 1.0)) * mix(0.85, 0.22, uNight));
  gl_FragColor = vec4(press(base, ink, d), 1.0);
}`;
