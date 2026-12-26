import { LIMBS } from '../../amphora/figures';
import { SHERDS } from '../../amphora/sherds';

const PAINT = /* glsl */ `
uniform sampler2D tFolk; uniform float uBeat, uKick, uBands[24], uWave[64], uTime;
const float TAU = 6.2831853;
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
float limb(vec2 p, vec2 a, vec2 b, float ra, float rb){ vec2 k = p - a, l = b - a; float t = clamp(dot(k, l) / max(dot(l, l), 1e-6), 0.0, 1.0); return length(k - l * t) - mix(ra, rb, t); }
float seg(vec2 p, vec2 a, vec2 b, float r){ return limb(p, a, b, r, r); }
float box(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
/** m: black, white, red. Around every new part a thin line of clay stays free, as if scratched. */
void put(inout vec3 m, float d, vec3 ink, float aa){ m *= smoothstep(0.0075 - aa, 0.0075 + aa, d); m = mix(m, ink, smoothstep(aa, -aa, d)); }
void scratch(inout vec3 m, float d, float aa){ m *= smoothstep(0.0022, 0.0022 + aa * 1.6, d); }
const vec3 K = vec3(1, 0, 0), WH = vec3(0, 1, 0), RD = vec3(0, 0, 1);
vec3 folk(vec2 p, int who, float aa){
  vec3 m = vec3(0.0); int kind = who == 5 ? 1 : who == 6 ? 2 : who;
  vec4 a0 = texelFetch(tFolk, ivec2(${LIMBS * 2}, who), 0), a1 = texelFetch(tFolk, ivec2(${LIMBS * 2 + 1}, who), 0); vec2 head = a0.xy, chest = a0.zw, hand = a1.xy, hand2 = a1.zw;
  if (abs(p.x) > 0.62 || p.y < -0.06 || p.y > 1.25) return m;
  if (kind == 1) put(m, seg(p, hand2 + vec2(-0.05, -0.52), hand2 + vec2(0.035, 0.36), 0.006), K, aa);
  if (kind == 3) { vec2 q = p - head - vec2(-0.035, 0.045); put(m, seg(q, vec2(0), vec2(-0.045, 0.05), 0.014), K, aa); }
  float d = 1e3;
  for (int i = 0; i < ${LIMBS}; i++) {
    vec4 l = texelFetch(tFolk, ivec2(i * 2, who), 0), r = texelFetch(tFolk, ivec2(i * 2 + 1, who), 0); if (r.x <= 0.0) break;
    d = min(d, limb(p, l.xy, l.zw, r.x, r.y));
    if (r.z > 0.5) { put(m, d, r.z < 1.5 ? K : r.z < 2.5 ? WH : RD, aa); d = 1e3; }
  }
  // eye: an almond, seen from the front as they always did
  vec2 e = p - head - vec2(0.03, 0.008); float eye = length(vec2(e.x, abs(e.y) + 0.012)) - 0.02; m = mix(m, m.y > 0.5 ? K : vec3(0), smoothstep(aa, -aa, eye)); m = mix(m, m.y > 0.5 ? WH : K, smoothstep(aa, -aa, length(e) - 0.0055));
  if (kind == 0) {
    put(m, min(box(p - vec2(0.33, 0.487), vec2(0.20, 0.014)), min(seg(p, vec2(0.18, 0.48), vec2(0.21, 0.0), 0.011), seg(p, vec2(0.48, 0.48), vec2(0.45, 0.0), 0.011))), K, aa);
    put(m, box(p - vec2(0.32, 0.512), vec2(0.13, 0.006)), RD, aa); put(m, box(p - vec2(0.32 + 0.10 * cos(uBeat * TAU), 0.512), vec2(0.018, 0.006)), WH, aa);
    vec2 q = p - vec2(0.33, 0.25); float r = length(q) - 0.10 - 0.015 * uKick; put(m, r, K, aa); scratch(m, abs(r + 0.03) , aa); put(m, length(q) - 0.03 - 0.02 * uKick, RD, aa);
    q = p - head; put(m, max(abs(length(q) - 0.074) - 0.008, -q.y - 0.01), RD, aa); put(m, length((q + vec2(0.012, 0.004)) * vec2(1.0, 0.8)) - 0.028, RD, aa);
  } else if (kind == 1) {
    vec2 q = p - head; float c = max(abs(length(q - vec2(-0.005, 0.0)) - 0.098) - 0.02, max(-q.y + 0.6 * q.x - 0.03, q.x - 0.055)); put(m, c, RD, aa); scratch(m, abs(length(q + vec2(0.005, 0.0)) - 0.09), aa);
    q = p - chest - vec2(0.09, -0.09); float R = length(q), k = 0.205; put(m, R - k, K, aa); put(m, R - 0.155 - 0.012 * uKick, RD, aa); put(m, R - 0.115 - 0.025 * uKick, K, aa); put(m, R - 0.045 - 0.03 * uKick, WH, aa);
    float n = abs(fract(atan(q.y, q.x) / TAU * 14.0) - 0.5) * 0.2; m = mix(m, WH, smoothstep(aa, -aa, length(vec2(n, R - 0.182)) - 0.009));
  } else if (kind == 2) {
    float sw = 0.07 * sin(3.1416 * uBeat - 0.7), t = clamp((0.60 - p.y) / 0.50, 0.0, 1.0); vec2 q = vec2(p.x - mix(chest.x * 0.5, sw, t * t), p.y); float w = mix(0.068, 0.23, pow(t, 0.8));
    float s = max(abs(q.x) - w, max(q.y - 0.60, 0.085 + 0.012 * sin(q.x * 45.0) - q.y)) * 0.8; put(m, s, K, aa);
    if (s < 0.0) { float f = abs(fract(q.x / w * 3.5) - 0.5) * w / 3.5; scratch(m, max(f, 0.21 - q.y + 0.0), aa); float b = abs(q.y - 0.16); if (b < 0.035) m = mix(m, RD, smoothstep(aa, -aa, b - 0.032)); m = mix(m, WH, smoothstep(aa, -aa, length(vec2(abs(fract(q.x * 16.0) - 0.5) / 16.0, q.y - 0.16)) - 0.012)); scratch(m, abs(q.y - 0.565), aa); }
    put(m, length(p - head + vec2(0.055, 0.01)) - 0.035, K, aa); put(m, max(abs(length(p - head) - 0.062) - 0.006, head.y - p.y + 0.01), RD, aa);
  } else if (kind == 4) {
    vec2 c = hand2 + vec2(0.035, 0.10), q = p - c; float l = min(abs(length(vec2(abs(q.x) - 0.02, q.y) - vec2(0.045, 0.02)) - 0.0) - 0.0, 1.0);
    float u = max(abs(length(vec2(q.x, q.y * 0.62)) - 0.085) - 0.012, q.y - 0.10); u = min(u, seg(q, vec2(-0.095, 0.115), vec2(0.095, 0.115), 0.011)); put(m, u, K, aa); put(m, length((q + vec2(0.0, 0.11)) * vec2(0.8, 1.2)) - 0.055, RD, aa);
    float str = abs(fract(q.x * 45.0 + 0.004 * sin(q.y * 80.0) * uKick) - 0.5) / 45.0; if (abs(q.x) < 0.052 && q.y < 0.11 && q.y > -0.08) m = mix(m, K, smoothstep(aa, -aa, str - 0.0016)); l = 0.0;
  } else { vec2 q = p - head; for (int i = 0; i < 4; i++) { float w = 0.7 + float(i) * 0.55; put(m, length((q - 0.066 * vec2(cos(w), sin(w))) * vec2(1.0, 1.0)) - 0.017, i % 2 == 0 ? RD : WH, aa); } }
  return m;
}
float key(vec2 g){ vec2 i = floor(g); if (i.y < 0.0 || i.y > 6.0) return 0.0; int x = int(mod(i.x, 8.0)), y = int(i.y), r = y == 0 ? 255 : y == 1 ? 1 : y == 2 ? 61 : y == 3 ? 37 : y == 4 ? 45 : y == 5 ? 33 : 63; return float((r >> x) & 1); }`;

const LIT = /* glsl */ `
uniform float uNight, uGlow;
vec3 lit(vec3 c, vec3 n, vec3 v, float shine){
  vec3 l = normalize(vec3(-0.55, 0.62, 0.75)), r = reflect(-v, n); float d = max(dot(n, l), 0.0), dim = mix(1.0, 0.16, uNight);
  vec3 o = c * (vec3(1.0, 0.92, 0.80) * d * 2.1 * dim + vec3(0.20, 0.19, 0.22) * dim + vec3(0.10, 0.16, 0.30) * uNight * (0.5 + 0.5 * n.x));
  // a tall window on the left and a small lamp on the right
  float w = smoothstep(0.16, 0.10, abs(r.x + 0.62)) * smoothstep(0.75, 0.55, abs(r.y - 0.15)) * step(0.0, r.z) * (0.55 + 0.45 * step(0.03, abs(r.y - 0.1)));
  return o + shine * (w * vec3(0.9, 0.95, 1.0) * 0.8 + pow(max(dot(r, normalize(vec3(0.6, 0.45, 0.65))), 0.0), 60.0) * vec3(1.0, 0.8, 0.5) * 1.2) * mix(1.0, 0.25, uNight) + shine * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.18 * dim;
}`;

export const VASE_VERT = /* glsl */ `
attribute vec4 aQ, aR0, aR1, aR2; attribute vec3 aOwn; attribute vec2 aN;
uniform vec4 uRot[${SHERDS}]; uniform vec3 uOff[${SHERDS}], uMid[${SHERDS}]; uniform float uTurn;
varying vec4 vQ, vR0, vR1, vR2; varying vec3 vOwn, vN, vW; varying float vShell;
vec3 spin(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main(){
  float a = aQ.x / 2.4, s = float(gl_InstanceID), r = aQ.y - s * 0.032 * aN.x; vec3 p = vec3(cos(a) * r, aQ.z - s * 0.032 * aN.y, sin(a) * r), n = vec3(cos(a) * aN.x, aN.y, sin(a) * aN.x); int id = int(aOwn.z + 0.5);
  p = uMid[id] + spin(uRot[id], p - uMid[id]) + uOff[id]; n = spin(uRot[id], n);
  float c = cos(uTurn), k = sin(uTurn); mat3 m = mat3(c, 0.0, -k, 0.0, 1.0, 0.0, k, 0.0, c); vec4 w = modelMatrix * vec4(m * p, 1.0);
  vQ = aQ; vR0 = aR0; vR1 = aR1; vR2 = aR2; vOwn = aOwn; vN = m * n; vW = w.xyz; vShell = s; gl_Position = projectionMatrix * viewMatrix * w;
}`;
export const VASE_FRAG = /* glsl */ `
varying vec4 vQ, vR0, vR1, vR2; varying vec3 vOwn, vN, vW; varying float vShell; uniform float uFade, uGold, uCrack; ${PAINT} ${LIT}
void main(){
  vec2 q = vQ.xw, w = vec2(q.x + 0.16 * sin(q.y * 3.1 + 1.3) + 0.07 * sin(q.y * 8.7), q.y + 0.16 * sin(q.x / 2.4 * 7.0) + 0.06 * sin(q.x / 2.4 * 19.0 + 0.7));
  float mine = distance(w, vOwn.xy), other = min(min(min(distance(w, vR0.xy), distance(w, vR0.zw)), min(distance(w, vR1.xy), distance(w, vR1.zw))), min(distance(w, vR2.xy), distance(w, vR2.zw))), e = (other - mine) * 0.5;
  if (e < 0.0) discard;
  vec3 v = normalize(cameraPosition - vW), n = normalize(vN), c; float shine = 0.0;
  if (vShell > 0.5 || !gl_FrontFacing) { c = vec3(0.50, 0.145, 0.05) * (0.75 + 0.4 * vn(q * 14.0)); if (!gl_FrontFacing) n = -n; }
  else {
    float y = vQ.z, a = q.x / 15.0796, aa = max(fwidth(y), 0.003) * 0.7; vec3 m = vec3(0.0);
    if (y < 0.66) m = K;
    else if (y < 2.36) { float g = a * 24.0, i = floor(g), h = 0.34 + 0.66 * uBands[int(abs(mod(i, 24.0) - 12.0) * 1.9)], t = (y - 0.72) / 1.6; float d = (abs(fract(g) - 0.5) - 0.46 * (1.0 - t / h)) * 0.24; m = K * smoothstep(aa, -aa, d) * step(0.72, y); }
    else if (y < 3.12) { m = K * max(key(vec2(a * 208.0 + uBeat * 2.0, (y - 2.48) / 0.074)), max(smoothstep(aa, -aa, abs(y - 2.40) - 0.022), smoothstep(aa, -aa, abs(y - 3.08) - 0.022))); }
    else if (y < 6.32) { float g = a * 7.0, i = floor(g); m = folk(vec2((fract(g) - 0.5) * 0.90, (y - 3.16) / 2.72), int(mod(i, 7.0)), aa / 2.72); m = mix(m, K, smoothstep(aa, -aa, abs(y - 3.14) - 0.025)); }
    else if (y < 6.98) { m = K * max(key(vec2(a * 184.0 - uBeat * 2.0, (y - 6.40) / 0.074)), smoothstep(aa, -aa, abs(y - 6.34) - 0.02)); }
    else if (y < 7.62) { float g = a * 44.0, d = max((abs(fract(g) - 0.5) - 0.36) * 0.25, 7.10 - y + 0.12 * abs(fract(g) - 0.5) * 2.0); m = (mod(floor(g), 2.0) < 0.5 ? K : RD) * smoothstep(aa, -aa, d); }
    else if (y < 9.2) {
      // the neck is an oscilloscope
      float g = abs(fract(a * 4.0) * 2.0 - 1.0) * 62.0; int i = int(g); float s = mix(uWave[i], uWave[i + 1], fract(g)), d = abs(y - 8.42 - s * 0.55) - 0.055; m = K * smoothstep(-aa, aa, d) ; m = mix(m, RD, smoothstep(aa, -aa, abs(abs(y - 8.42) - 0.66) - 0.03));
    } else m = mix(K, RD, smoothstep(aa, -aa, abs(y - 9.36) - 0.025));
    float wear = smoothstep(0.73, 0.80, vn(q * 5.0) * 0.65 + vn(q * 21.0) * 0.35); m *= 1.0 - 0.75 * wear;
    vec3 clay = mix(vec3(0.58, 0.155, 0.04), vec3(0.74, 0.25, 0.075), vn(q * vec2(1.2, 6.0))) * (0.93 + 0.12 * vn(q * 40.0));
    c = clay * (1.0 - min(m.x + m.y + m.z, 1.0)) + m.x * vec3(0.012, 0.010, 0.013) + m.y * vec3(0.80, 0.68, 0.50) + m.z * vec3(0.27, 0.018, 0.02); shine = 0.10 + 0.5 * m.x + 0.2 * m.z;
  }
  c = lit(c, n, v, shine);
  float aa = fwidth(e); if (vShell < 0.5) {
    c = mix(c, vec3(0.006), uCrack * smoothstep(0.004 + 0.022 * uCrack + aa, 0.004 + 0.022 * uCrack - aa, e));
    // broken things are mended with gold
    float g = uGold * smoothstep(aa, -aa, e - 0.043 * uGold - 0.012 * vn(q * 9.0)), wave = 0.5 + 0.5 * sin(q.y * 1.5 + q.x * 0.8 - uTime * 3.0); vec3 b = normalize(n + vec3(vn(q * 13.0) - 0.5, vn(q * 13.0 + 7.0) - 0.5, 0.0) * 0.8), r = reflect(-v, b);
    vec3 gold = vec3(1.0, 0.56, 0.12) * (0.30 + 0.9 * smoothstep(-0.2, 0.9, r.y) + 1.4 * pow(max(dot(r, normalize(vec3(-0.55, 0.62, 0.6))), 0.0), 9.0)) * mix(1.0, 0.7, uNight) + vec3(1.0, 0.50, 0.10) * uGlow * (0.35 + 1.5 * wave * wave);
    c = mix(c, gold, g); c += vec3(1.0, 0.42, 0.07) * uGlow * uGold * exp(-e * 9.0) * 0.28 * (0.4 + wave);
  }
  gl_FragColor = vec4(c * uFade, 1.0);
}`;

export const STONE_VERT = /* glsl */ `attribute vec3 aTint; varying vec3 vN, vW, vT; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vN = mat3(modelMatrix) * normal; vW = w.xyz; vT = aTint; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const STONE_FRAG = /* glsl */ `
varying vec3 vN, vW, vT; uniform float uFade; ${PAINT} ${LIT}
void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vW), c = vT; float stone = step(0.2, vT.r), a = vn(vW.xy * 1.3 + vW.z), k = abs(vn(vW.xy * vec2(1.7, 2.6) + a * 3.0 + vW.z * 2.0) - 0.5); c *= mix(1.0, (0.80 + 0.2 * a) * (1.0 - 0.35 * smoothstep(0.05, 0.0, k)), stone); float under = stone * smoothstep(2.6, 0.9, length(vW.xz)) * step(0.5, n.y); gl_FragColor = vec4(lit(c * (1.0 - 0.7 * under), n, v, mix(0.6, 0.12, stone)) * uFade, 1.0); }`;

/** the hall; and in the drop the wall turns into a vase of the other kind: red people on black */
export const HALL_FRAG = /* glsl */ `
varying vec2 vUv; uniform float uAspect, uOpen, uFade; ${PAINT} uniform float uNight, uGlow;
void main(){
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0); float r = length((p - vec2(-0.06, 0.10)) * vec2(0.8, 1.0));
  vec3 c = vec3(0.20, 0.17, 0.14) * (0.12 + 1.25 * exp(-r * r * 6.0)) * (0.92 + 0.12 * vn(p * 90.0) + 0.1 * vn(p * 5.0)); c = mix(c, vec3(0.012, 0.02, 0.045) * (0.4 + 1.2 * exp(-r * r * 4.0)) + vec3(1.0, 0.4, 0.08) * 0.05 * uGlow * exp(-r * r * 7.0), uNight);
  float d = length(p) - uOpen * 1.7;
  if (uOpen > 0.001 && d < 0.02) {
    float aa = fwidth(p.y) * 0.8; vec2 g = p + vec2(uBeat * 0.0625, 0.0); vec3 m = vec3(0.0);
    float y = p.y + 0.5; if (y < 0.085 || y > 0.915) { float k = y < 0.5 ? (y - 0.010) / 0.0092 : (0.990 - y) / 0.0092; m = vec3(key(vec2(p.x / 0.0092 + (y < 0.5 ? 1.0 : -1.0) * uBeat * 2.0, k))); m = max(m, vec3(smoothstep(aa, -aa, abs(abs(p.y) - 0.408) - 0.0022))); m = vec3(m.x, 0.0, 0.0); }
    else { float w = 0.62, i = floor(g.x / w); m = folk(vec2((fract(g.x / w) - 0.5) * w / 0.70, (y - 0.115) / 0.70), int(mod(i * 3.0 + 1.0, 7.0)), aa / 0.70); }
    vec3 o = vec3(0.022, 0.016, 0.016) * (1.0 - min(m.x + m.y + m.z, 1.0)) + m.x * vec3(0.74, 0.20, 0.05) * (0.85 + 0.3 * vn(p * 14.0)) + m.y * vec3(0.80, 0.62, 0.42) + m.z * vec3(0.30, 0.035, 0.02);
    o *= 0.70 + 0.25 * uKick; o = mix(o, vec3(1.0, 0.55, 0.15), smoothstep(0.03, 0.0, abs(d)) * step(uOpen, 0.99)); c = mix(c, o, smoothstep(0.02, 0.0, d));
  }
  gl_FragColor = vec4(c * uFade, 1.0);
}`;
