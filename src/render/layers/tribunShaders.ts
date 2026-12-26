import { HASH } from '../glsl';
import { H, W } from '../../tribun/tifo';

const SEAT = /* glsl */ `
const vec2 SEATS = vec2(${W}.0, ${H}.0);
uniform float uBeat, uJump, uTime, uKick, uNight, uFlare, uSwell; uniform vec3 uPal[8], uTorch;
${HASH}
float angle(float col){ return (col / SEATS.x - 0.5) * 3.3; }
/** foot of a seat: two tiers, the upper one steeper */
vec3 seat(vec2 s){ float up = step(26.0, s.y), r = 40.0 + s.y * 0.85 + up * 4.0, a = angle(s.x + 0.5), y = 3.4 + s.y * 0.5 + s.y * s.y * 0.0062 + up * 5.0; return vec3(sin(a) * r, y, -cos(a) * r); }
/** the light on the stand: flood light from the roof, red from the torches */
vec3 lamps(vec3 n, vec3 p){
  vec3 c = vec3(1.0, 1.02, 1.06) * mix(1.0, 0.07, uNight) * (0.55 + 0.6 * max(dot(n, normalize(vec3(0.3, 0.75, 0.75))), 0.0));
  return c * (1.0 - 0.45 * uFlare) + uTorch * uFlare * (0.35 + 0.9 * exp(-max(p.y - 4.0, 0.0) * 0.06)) + vec3(0.07, 0.11, 0.26) * uNight;
}`;

export const FAN_VERT = /* glsl */ `
attribute float aPart; attribute vec4 aS; uniform sampler2D tCards; uniform float uCards; varying vec3 vC, vN, vP; varying float vCard; varying vec2 vU;
${SEAT}
void main(){
  vec4 card = texture2D(tCards, (aS.xy + 0.5) / SEATS); float a = angle(aS.x + 0.5), late = aS.z * 0.16 + aS.x * 0.004;
  // everybody jumps, nearly together
  float j = abs(sin(3.14159 * (uBeat - late))), hop = uJump * (0.75 * j * step(0.12, aS.w)), sway = 0.10 * sin(1.5708 * (uBeat - late * 2.0) + aS.x * 0.05);
  vec3 q = position, n = normal; vCard = 0.0; vU = uv;
  if (aPart > 2.5) {
    // the card turns over on its middle line
    float f = card.z * 3.14159, c = cos(f), s = sin(f), up = uCards * step(aS.w, 0.985);
    q = vec3(q.x, q.y * c, q.y * s + 0.02); n = vec3(0.0, -s, c); if (c < 0.0) n = -n;
    q += vec3(0.0, 1.98 + 0.05 * sin(uTime * 3.0 + aS.z * 40.0), 0.26); q = mix(vec3(0.0, 0.9, 0.0) + q * 0.02, q, up);
    vC = uPal[int((card.z < 0.5 ? card.x : card.y) * 255.0 + 0.5)]; vCard = 1.0; vC *= 0.9 + 0.16 * aS.z;
  } else if (aPart > 1.5) { q.y = mix(q.y * 0.55 - 0.1, q.y, max(uCards, step(0.62, aS.z))); vC = mix(vec3(0.78, 0.5, 0.36), vec3(0.32, 0.17, 0.1), aS.w * aS.w); }
  else if (aPart > 0.5) vC = mix(vec3(0.82, 0.55, 0.40), vec3(0.34, 0.19, 0.12), aS.w * aS.w) * (position.y > 1.42 ? mix(0.12, 0.5, step(0.8, aS.z)) : 1.0);
  else vC = aS.z < 0.42 ? uPal[2] * 0.8 : aS.z < 0.7 ? uPal[3] * 0.7 : aS.z < 0.85 ? vec3(0.7) : vec3(0.07, 0.08, 0.11);
  q.x += sway * q.y; q.y += hop; q *= 0.94 + 0.12 * aS.w;
  float s = sin(a), c = cos(a); mat3 m = mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
  vec3 p = seat(aS.xy) + m * q; vN = m * n; vP = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const FAN_FRAG = /* glsl */ `
varying vec3 vC, vN, vP; varying float vCard; varying vec2 vU; uniform float uFade;
${SEAT}
void main(){
  vec3 n = normalize(vN), c = vC * lamps(n, vP);
  if (vCard > 0.5) c = vC * (0.10 + 0.93 * lamps(n, vP)) * (0.66 + 0.34 * smoothstep(0.0, 0.07, min(min(vU.x, 1.0 - vU.x), min(vU.y, 1.0 - vU.y)))) * (1.0 + 0.14 * uKick);
  gl_FragColor = vec4(mix(c, vec3(0.05, 0.02, 0.03) + uTorch * 0.12, uFlare * 0.22) * uFade, 1.0);
}`;

/** telephones: one light for every second person, bright where the picture is */
export const PHONE_VERT = /* glsl */ `
attribute vec4 aS; uniform sampler2D tCards; uniform float uAspect; varying vec2 vU; varying vec3 vC;
${SEAT}
void main(){
  vec4 card = texture2D(tCards, (aS.xy + 0.5) / SEATS); int k = int(card.y * 255.0 + 0.5); float on = k == 1 ? 0.0 : 1.0;
  float a = angle(aS.x + 0.5), late = aS.z * 0.4, sw = 0.55 * sin(1.5708 * (uBeat - late)), flick = 0.75 + 0.25 * sin(uTime * (2.0 + 5.0 * aS.w) + aS.z * 50.0);
  vec3 p = seat(aS.xy) + vec3(cos(a) * sw, 1.95, sin(a) * sw);
  float l = (on > 0.5 ? 1.0 : 0.34 * step(0.35, aS.z)) * flick * uNight * card.z; vec4 q = projectionMatrix * viewMatrix * vec4(p, 1.0);
  float s = (0.0085 + 0.0075 * on) * (1.0 + 0.5 * uKick * on); q.xy += position.xy * vec2(s / uAspect, s) * q.w * (l < 0.02 ? 0.0 : 1.0);
  vU = position.xy; vC = (k == 5 ? vec3(1.0, 0.72, 0.3) : mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.95, 0.85), aS.w)) * l; gl_Position = q;
}`;
export const PHONE_FRAG = /* glsl */ `varying vec2 vU; varying vec3 vC; uniform float uFade; void main(){ float d = length(vU); gl_FragColor = vec4(vC * (smoothstep(0.42, 0.18, d) * 1.4 + 0.45 * pow(max(1.0 - d, 0.0), 2.5)) * uFade, 0.0); }`;

/** concrete steps, the balcony with the light band, the roof */
export const STAND_VERT = /* glsl */ `attribute float aKind; varying float vK; varying vec3 vP; varying vec2 vU; void main(){ vK = aKind; vP = position; vU = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const STAND_FRAG = /* glsl */ `
varying float vK; varying vec3 vP; varying vec2 vU; uniform float uFade, uBands[24], uShout; ${SEAT}
void main(){
  vec3 c = vec3(0.10, 0.105, 0.115) * lamps(vec3(0, 1, 0), vP) * (0.7 + 0.3 * step(0.5, fract(vU.y * SEATS.y)));
  if (vK > 1.5) { // roof
    float rib = smoothstep(0.42, 0.5, abs(fract(vU.x * 44.0) - 0.5)); c = mix(vec3(0.03, 0.034, 0.045), vec3(0.16, 0.17, 0.2), rib) * (1.0 - 0.7 * uNight) + uTorch * uFlare * 0.12;
    vec2 l = vec2(fract(vU.x * 88.0) - 0.5, (vU.y - 0.12) * 9.0); c += vec3(1.0, 0.98, 0.92) * smoothstep(0.42, 0.25, max(abs(l.x), abs(l.y))) * mix(1.6, 0.04, uNight) * (1.0 - 0.5 * uFlare);
  } else if (vK > 0.5) { // light band: the spectrum runs along it
    vec2 g = vec2(vU.x * 640.0, vU.y * 9.0), i = floor(g), f = fract(g) - 0.5; float dot_ = smoothstep(0.45, 0.3, length(f));
    float k = abs(mod(i.x + floor(uTime * 24.0), 96.0) - 48.0) / 2.0, b = uBands[int(min(k, 23.0))]; float lit = step(i.y, b * 9.0 - 0.5);
    vec3 col = mix(uPal[2], uPal[3], k / 24.0); col = mix(col, vec3(1.0), uShout * step(0.5, fract(i.x / 16.0 - uBeat)));
    c = vec3(0.012) + col * dot_ * (0.05 + 1.5 * max(lit, uShout)) * mix(1.0, 0.35, uNight);
  }
  gl_FragColor = vec4(c * uFade, 1.0);
}`;

/** grass, lines, and the sky */
export const PITCH_VERT = /* glsl */ `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const PITCH_FRAG = /* glsl */ `
varying vec3 vP; uniform float uFade; ${SEAT}
float l(float d){ return smoothstep(0.17, 0.09, abs(d)); }
void main(){
  vec2 p = vP.xz; float m = step(0.5, fract(p.x / 11.0)), g = hash21(floor(p * 7.0)) * 0.25 + hash21(floor(p * 2.0)) * 0.12, in_ = step(-30.0, p.y);
  vec3 c = mix(vec3(0.035, 0.20, 0.05), vec3(0.055, 0.27, 0.07), m) * (0.8 + g); if (p.y < -32.0) c = vec3(0.12, 0.05, 0.045);
  float w = l(p.y + 30.0) + l(p.x) * in_ + l(length(p - vec2(0.0, 2.0)) - 9.2) * in_; c = mix(c, vec3(0.85), clamp(w, 0.0, 1.0));
  gl_FragColor = vec4(c * lamps(vec3(0, 1, 0), vP) * (0.75 + 0.25 * uKick * uFlare) * uFade, 1.0);
}`;
export const SKY_FRAG = /* glsl */ `varying vec2 vUv; uniform float uFade, uNight, uFlare; uniform vec3 uTorch; void main(){ gl_FragColor = vec4((mix(vec3(0.012, 0.016, 0.035), vec3(0.03, 0.04, 0.075), 1.0 - vUv.y) + uTorch * uFlare * 0.05) * uFade, 1.0); }`;

/** smoke and the torches in it */
export const SMOKE_VERT = /* glsl */ `
attribute vec4 aS; varying vec2 vU; varying float vA, vHot, vSeed; ${SEAT}
void main(){
  float t = fract(aS.w + uTime * (0.09 + 0.05 * aS.z)), hot = step(0.86, aS.z); vec2 s = vec2(floor(aS.x), floor(aS.y)); vec3 p = seat(s) + vec3(0.0, 2.4, 0.0); float a = angle(s.x);
  float size = hot > 0.5 ? 2.4 + 1.2 * uKick + 0.8 * hash11(floor(uTime * 24.0) + aS.w * 90.0) : (1.5 + 13.0 * t);
  if (hot < 0.5) p += vec3(-sin(a) * 9.0 * t + 6.0 * t * t, 3.0 + 17.0 * t, cos(a) * 9.0 * t);
  vec4 q = viewMatrix * vec4(p, 1.0); q.xy += position.xy * size * step(0.01, uFlare); vU = position.xy; vHot = hot; vSeed = aS.w * 61.0; vA = hot > 0.5 ? 1.0 : smoothstep(0.0, 0.12, t) * (1.0 - t) * (1.0 - t);
  gl_Position = projectionMatrix * q;
}`;
export const SMOKE_FRAG = /* glsl */ `
varying vec2 vU; varying float vA, vHot, vSeed; uniform float uFade; ${SEAT}
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
void main(){
  float d = length(vU); if (d > 1.0) discard;
  if (vHot > 0.5) { gl_FragColor = vec4((uTorch * 1.6 * pow(1.0 - d, 2.0) + vec3(1.0, 0.85, 0.75) * smoothstep(0.24, 0.05, d) * 1.6) * uFlare * uFade, 0.0); return; }
  float n = vn(vU * 1.7 + vSeed) * 0.6 + vn(vU * 4.0 + vSeed * 1.7 + uTime * 0.2) * 0.4, a = smoothstep(0.25, 0.75, n * (1.25 - d)) * vA * 0.5 * uFlare;
  gl_FragColor = vec4(uTorch * (0.35 + 0.65 * n) * (0.65 + 0.4 * uKick) * a * uFade, a);
}`;
export const PAPER_VERT = /* glsl */ `
attribute vec4 aS; uniform float uShot; uniform vec3 uEye; varying vec3 vC; ${SEAT}
void main(){
  vec3 h = hash33(vec3(aS.zw * 97.0, 3.0)); float t = uShot - h.x * 1.2, fall = t * (2.6 + 2.0 * h.y); vec3 c = vec3((aS.z - 0.5) * 60.0, 34.0 * (1.0 - exp(-max(t, 0.0) * 2.2)) - fall + 6.0 * h.z, -34.0 + 46.0 * aS.w);
  c.xz += vec2(sin(t * 1.3 + h.z * 6.0), cos(t * 1.1 + h.y * 6.0)) * 1.4;
  float a = t * (4.0 + 5.0 * h.z) + h.x * 6.0, b = t * 3.0 + h.y * 6.0; vec3 q = vec3(position.x * 0.24, position.y * 0.15, 0.0);
  q = vec3(q.x, q.y * cos(a), q.y * sin(a)); q = vec3(q.x * cos(b) - q.z * sin(b), q.y, q.x * sin(b) + q.z * cos(b));
  vC = (h.y < 0.4 ? uPal[2] : h.y < 0.7 ? uPal[3] : vec3(0.95)) * (0.55 + 0.75 * abs(cos(a))); gl_Position = projectionMatrix * viewMatrix * vec4(c + q * step(0.0, t) * step(0.0, c.y), 1.0);
}`;
export const PAPER_FRAG = /* glsl */ `varying vec3 vC; uniform float uFade; void main(){ gl_FragColor = vec4(vC * uFade, 1.0); }`;
