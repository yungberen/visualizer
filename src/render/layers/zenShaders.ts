import { HASH, NOISE } from '../glsl';
import { KOI, ROCKS } from '../../zen/koi';

/** the garden is 20 x 20 */
export const HALF = 10;
const f = (v: number) => v.toFixed(3);
const rocks = `const vec3 ROCKS[${ROCKS.length}] = vec3[](${ROCKS.map((r) => `vec3(${r.map(f).join(', ')})`).join(', ')});`;

/** r: what lies on or under the raked height, g: 1 raked .. 0 stirred up */
export const STIR_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tOld; uniform vec4 uKoi[${KOI}], uHit[4]; uniform vec2 uWay[${KOI}]; uniform float uDt, uSweep, uHeal;
void main(){
  vec2 p = (vUv - 0.5) * ${f(HALF * 2)}; vec4 o = texture2D(tOld, vUv); vec2 e = vec2(${f(1 / 1280)}, 0.0); float d = mix(o.r, 0.25 * (texture2D(tOld, vUv + e).r + texture2D(tOld, vUv - e).r + texture2D(tOld, vUv + e.yx).r + texture2D(tOld, vUv - e.yx).r), 0.04), g = o.g;
  for (int i = 0; i < ${KOI}; i++) {
    vec4 k = uKoi[i]; vec2 q = p - k.xy; float s = k.w; q = vec2(q.x * uWay[i].y - q.y * uWay[i].x, dot(q, uWay[i])) / s; if (abs(q.x) > 0.9 || abs(q.y) > 1.3) continue;
    // over the fish a back, behind it a furrow with two banks
    float push = smoothstep(-0.75 * s, -0.12 * s, k.z) * smoothstep(0.35 * s, 0.0, k.z), back = exp(-q.x * q.x * 13.0) * smoothstep(0.95, 0.25, q.y) * smoothstep(-1.0, 0.2, q.y), e2 = length(vec2(q.x / 0.62, (q.y + 0.05) / 1.05)), w = smoothstep(1.0, 0.35, e2) * push * (1.0 - exp(-uDt * 16.0)), tail = smoothstep(0.35, -0.6, q.y);
    float h = 0.24 * back + tail * (0.045 * exp(-pow((abs(q.x) - 0.26) * 7.0, 2.0)) - 0.05 * exp(-q.x * q.x * 22.0)); d = mix(d, h * s, w); g = mix(g, 0.0, min(1.0, w * 1.6));
  }
  for (int i = 0; i < 4; i++) { vec4 h = uHit[i]; if (h.w <= 0.0) continue; float r = length(p - h.xy) / h.w; d += h.z * ((r * r * 1.6 - 1.0) * exp(-r * r * 1.7)); g *= smoothstep(0.7, 1.5, r); }
  // the rake comes by once per bar and draws the lines anew
  float rake = smoothstep(0.35, 0.0, abs(p.x - uSweep)); d *= exp(-uDt * uHeal) * (1.0 - 0.5 * rake); g = min(1.0, g + uDt * uHeal * 0.6 + rake * 0.6); gl_FragColor = vec4(clamp(d, -0.7, 0.9), g, 0.0, 1.0);
}`;
export const HEIGHT_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tStir, tPast; uniform float uHead, uSpiral, uRings, uSpin, uTime; uniform vec2 uWave[4];
${rocks}
const float GAP = 0.2;
float groove(float x){ float a = abs(fract(x) - 0.5) * 2.0; return 0.055 * a * sqrt(a) ; }
void main(){
  vec2 p = (vUv - 0.5) * ${f(HALF * 2)}; vec4 s = texture2D(tStir, vUv); float r = length(p), a = atan(p.y, p.x);
  // straight lines, pushed aside by the sound that walks out from the middle
  float fall = exp(-pow(abs(p.x) / 7.5, 4.0)) * exp(-pow(p.y / 6.0, 4.0)), v = texture2D(tPast, vec2((uHead + 0.5 - 1.5 - abs(p.x) * 13.0) / 128.0, clamp((5.5 - p.y) / 11.0, 0.02, 0.98))).r; float flat1 = groove((p.y - 1.35 * v * v * fall) / GAP), h = flat1;
  h = mix(h, groove(r / GAP - a * 0.95493 - uSpin) + 0.10 * uSpiral * sin(a * 3.0 + r * 1.4 + uSpin * 0.3) * smoothstep(0.3, 1.5, r) * exp(-r * r * 0.03), uSpiral); h = mix(h, groove(r / GAP - uSpin * 0.5), uRings);
  float ring = 9.0; for (int i = 0; i < ${ROCKS.length}; i++) ring = min(ring, length((p - ROCKS[i].xy) * vec2(0.95, 1.0)) - ROCKS[i].z * 0.95); h = mix(h, groove(ring / GAP), smoothstep(0.86, 0.80, ring)); h += 0.05 * smoothstep(0.35, 0.0, ring);
  h *= s.g; h += s.r; for (int i = 0; i < 4; i++) { float t = uWave[i].x, x = (r - t * 6.0) / 0.45; h += uWave[i].y * 0.30 * exp(-x * x) * exp(-t * 1.5) * smoothstep(0.0, 0.5, r); }
  gl_FragColor = vec4(h, s.g, 0.0, 1.0);
}`;

const LIGHT = /* glsl */ `
uniform vec3 uEye, uSun, uAccent, uAccent2; uniform float uNight, uTime, uKick;
vec3 key(){ return mix(vec3(1.55, 1.18, 0.86), vec3(0.52, 0.72, 1.25), uNight); }
vec3 fill(){ return mix(vec3(0.30, 0.29, 0.36), vec3(0.050, 0.075, 0.19), uNight); }
vec3 haze(){ return mix(vec3(0.86, 0.70, 0.56), vec3(0.018, 0.028, 0.085), uNight); }
vec3 air(vec3 c, vec3 p){ return mix(c, haze(), smoothstep(6.8, 9.8, length(p.xz)) * 1.0); }
vec3 sand(){ return vec3(0.80, 0.70, 0.565); }`;
export const SAND_VERT = /* glsl */ `varying vec3 vP; uniform sampler2D tHeight; void main(){ vec3 p = position; vec2 u = p.xz / ${f(HALF * 2)} + 0.5, e = vec2(0.0035, 0.0); p.y = 0.25 * (texture2D(tHeight, u + e).r + texture2D(tHeight, u - e).r + texture2D(tHeight, u + e.yx).r + texture2D(tHeight, u - e.yx).r); vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
export const SAND_FRAG = /* glsl */ `
varying vec3 vP; uniform sampler2D tHeight, tShade;
${HASH}
${LIGHT}
float H(vec2 p){ return texture2D(tHeight, p / ${f(HALF * 2)} + 0.5).r; }
void main(){
  vec2 p = vP.xz; vec2 e = vec2(0.016, 0.0); float h = H(p); vec3 n = normalize(vec3(H(p - e) - H(p + e), 2.0 * e.x, H(p - e.yx) - H(p + e.yx))), v = normalize(uEye - vP);
  // single grains, as long as one can see them
  float px = length(fwidth(p)), near = smoothstep(0.012, 0.003, px); vec2 g = floor(p * 130.0); vec3 rnd = vec3(hash21(g), hash21(g + 17.0), hash21(g + 31.0)); n = normalize(n + (rnd - 0.5) * vec3(0.55, 0.0, 0.55) * near);
  float slope = uSun.y / length(uSun.xz), lit = 1.0; vec2 way = normalize(uSun.xz); for (int i = 1; i < 15; i++) { float s = 0.018 * float(i) * (1.0 + 0.16 * float(i)); lit = min(lit, 1.0 - smoothstep(0.0, 0.022, H(p + way * s) - h - slope * s)); }
  lit *= 1.0 - texture2D(tShade, p / ${f(HALF * 2)} + 0.5).r; float d = max(dot(n, uSun), 0.0) / uSun.y * 0.55; vec3 c = sand() * (0.90 + 0.20 * mix(0.5, rnd.x, near)); vec3 col = c * (key() * min(d, 1.5) * lit * 0.62 + fill() * (0.65 + 0.35 * n.y) + haze() * 0.10);
  // light that goes through the grains on the side of the sun, and a glint here and there
  col += c * key() * pow(max(dot(-v, uSun), 0.0), 4.0) * 0.18 * lit; col += key() * step(0.985, rnd.y) * pow(max(dot(reflect(-v, normalize(n + (rnd - 0.5) * 1.2)), uSun), 0.0), 8.0) * 1.6 * lit * near;
  // the moon lays a path on the sand
  col += uNight * vec3(0.75, 0.85, 1.0) * pow(max(dot(reflect(-v, normalize(n * vec3(0.55, 1.0, 0.55))), uSun), 0.0), 14.0) * 0.75 * (0.35 + 0.65 * lit);
  gl_FragColor = vec4(air(col, vP), 1.0);
}`;
const FISH = /* glsl */ `
attribute vec4 iPos, iRot; attribute float aT, aPart; varying vec3 vP, vN, vL; varying vec3 vK;
void fish(){
  vec3 p = position; float s = iPos.w, w = 0.02 + 0.17 * aT * aT, k = aT * 5.0 - iRot.z; p.x += sin(k) * w; vec3 n = normal; float da = cos(k) * 5.0 * w / 1.7; n = normalize(vec3(n.x, n.y, n.z + n.x * da)); if (aPart > 0.0 && abs(position.x) > 0.05) p.y += 0.10 * aPart * sin(iRot.z * 0.7 + 1.0);
  float a = iRot.x, b = iRot.y, ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b); mat3 m = mat3(vec3(ca, 0.0, -sa), vec3(-sa * sb, cb, -ca * sb), vec3(sa * cb, sb, ca * cb)); vL = position; vK = vec3(aT, aPart, iRot.w); vP = iPos.xyz + m * p * s; vN = m * n;
}`;
export const KOI_VERT = `${FISH} void main(){ fish(); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`;
/** the same bodies, laid along the light onto the garden */
const CAST = /* glsl */ `vCast = vP.y; vec2 q = vP.xz - uSun.xz / uSun.y * max(vP.y, 0.0); gl_Position = vec4(q / ${f(HALF)}, 0.0, 1.0);`;
export const KOI_CAST_VERT = `${FISH} uniform vec3 uSun; varying float vCast; void main(){ fish(); ${CAST} }`;
export const ROCK_CAST_VERT = `varying float vCast; uniform vec3 uSun; void main(){ vec3 vP = position; ${CAST} }`;
export const CAST_FRAG = `varying float vCast; void main(){ if (vCast < 0.0) discard; gl_FragColor = vec4(1.0); }`;
export const KOI_FRAG = /* glsl */ `
varying vec3 vP, vN, vL, vK;
${HASH}
${NOISE}
${LIGHT}
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vP); if (dot(n, v) < 0.0) n = -n; float id = vK.z; vec3 c = sand() * 1.12;
  // patches of coloured sand, every fish its own
  float a = snoise(vec3(vL.x * 2.2, vL.z * 2.0 + id * 7.3, id * 3.1)) + 0.35 * vL.y / 0.2, b = snoise(vec3(vL.x * 3.6 + 9.0, vL.z * 3.2 + id * 5.7, id * 1.7)) + 0.3 * vL.y / 0.2; vec3 red = mix(uAccent, vec3(0.80, 0.07, 0.02), 0.35), other = mod(id, 3.0) < 0.5 ? red : mod(id, 3.0) < 1.5 ? vec3(0.90, 0.42, 0.04) : mix(uAccent2, vec3(0.05, 0.10, 0.35), 0.35); float body = 1.0 - step(0.01, vK.y);
  c = mix(c, other, smoothstep(0.10, 0.16, a) * body); c = mix(c, vec3(0.018), smoothstep(0.52, 0.58, b) * body * step(0.5, mod(id, 2.0))); c = mix(c, vec3(0.01), body * smoothstep(0.042, 0.032, length(vec2(vL.y - 0.05, vL.z - 0.66))) * step(0.03, abs(vL.x)));
  float scale = body * smoothstep(0.62, 0.45, vL.z); vec2 q = vec2(vL.z * 17.0, atan(vL.x, vL.y) * 4.5); q.y += 0.5 * mod(floor(q.x), 2.0); vec2 o = fract(q) - vec2(0.0, 0.5); c *= 1.0 - 0.32 * scale * smoothstep(0.42, 0.55, length(o * vec2(0.75, 1.0)));
  c = mix(c, mix(sand() * 1.2, other, 0.35) * (0.72 + 0.28 * sin(vL.y * 90.0 + vL.x * 70.0)), step(0.01, vK.y));
  // it is made of sand too
  vec3 g = floor(vL * 95.0); float near = smoothstep(0.012, 0.003, length(fwidth(vP))), r = hash21(g.xy + g.z * 7.1); n = normalize(n + (vec3(r, hash21(g.yz + 3.0), hash21(g.zx + 5.0)) - 0.5) * 0.5 * near); c *= 0.88 + 0.24 * mix(0.5, r, near);
  float d = max((dot(n, uSun) + 0.25) / 1.25, 0.0), rim = pow(1.0 - max(dot(n, v), 0.0), 3.0); vec3 col = c * (key() * d * 0.95 + fill() * (1.5 + 0.5 * n.y) + haze() * (0.34 - 0.20 * n.y)) + key() * rim * 0.22 * smoothstep(-0.4, 0.6, dot(-v, uSun)); col += c * step(0.01, vK.y) * key() * max(dot(-v, uSun), 0.0) * 0.4; col += uNight * c * 0.35;
  gl_FragColor = vec4(air(col, vP), 1.0);
}`;
export const ROCK_VERT = /* glsl */ `varying vec3 vP, vN; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const ROCK_FRAG = /* glsl */ `
varying vec3 vP, vN;
${NOISE}
${LIGHT}
void main(){
  vec3 n = normalize(vN); float a = snoise(vP * 2.3), b = snoise(vP * 9.0), c1 = snoise(vP * 28.0); n = normalize(n + 0.22 * vec3(b, 0.0, c1)); vec3 c = mix(vec3(0.060, 0.062, 0.072), vec3(0.17, 0.165, 0.16), 0.5 + 0.35 * a + 0.2 * b); float moss = smoothstep(0.55, 0.85, n.y + 0.25 * a + 0.12 * c1); c = mix(c, vec3(0.10, 0.17, 0.03) * (0.8 + 0.5 * c1), moss);
  float d = max(dot(n, uSun), 0.0); gl_FragColor = vec4(air(c * (key() * d * 1.25 + fill() * (0.8 + 0.5 * n.y) + haze() * 0.35 * max(-n.y + 0.4, 0.0)) * smoothstep(-0.15, 0.35, vP.y + 0.1), vP), 1.0);
}`;
export const SPRAY_VERT = /* glsl */ `
attribute vec4 iFrom; attribute vec3 position1; uniform float uNow, uPx; uniform vec3 uEye; varying float vA;
void main(){ float t = uNow - iFrom.w; vec3 p = iFrom.xyz + position1 * t * (1.0 - 0.12 * t); p.y -= 2.6 * t * t; bool on = t >= 0.0 && t < 4.0 && p.y > -0.02; vec4 q = viewMatrix * vec4(p, 1.0); float s = uPx * 0.024 / max(-q.z, 0.05); gl_Position = on ? projectionMatrix * q : vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = clamp(s, 1.0, 9.0); vA = min(1.0, s) * smoothstep(0.15, 0.6, -q.z); }`;
export const SPRAY_FRAG = /* glsl */ `varying float vA; ${LIGHT} void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; vec3 c = sand() * (key() * 0.85 + fill()) * (1.0 - 0.5 * gl_PointCoord.y); gl_FragColor = vec4(c, vA); }`;
export const SKY_FRAG = /* glsl */ `
varying vec2 vUv; uniform vec3 uRight, uUp, uFore; uniform vec2 uLens; uniform float uDisc;
${LIGHT}
void main(){
  vec3 d = normalize(uFore + (vUv.x * 2.0 - 1.0) * uLens.x * uRight + (vUv.y * 2.0 - 1.0) * uLens.y * uUp); vec3 day = mix(haze(), vec3(0.55, 0.52, 0.55), smoothstep(0.02, 0.75, d.y)), night = mix(haze(), vec3(0.004, 0.007, 0.03), smoothstep(0.0, 0.6, d.y)), c = mix(day, night, uNight);
  vec3 s = normalize(vec3(uSun.x, mix(0.20, 0.42, uNight) * length(uSun.xz) / 0.93, uSun.z)); float a = acos(clamp(dot(d, s), -1.0, 1.0)), r = uDisc * mix(1.0, 0.42, uNight), e = fwidth(a) + 1e-4; vec3 disc = mix(mix(uAccent, vec3(0.85, 0.05, 0.02), 0.45), vec3(1.0, 0.94, 0.80), uNight); c = mix(c, disc, smoothstep(r + e, r - e, a)); c += disc * 0.14 * exp(-max(a - r, 0.0) * 5.0) * (0.6 + 0.4 * uNight); gl_FragColor = vec4(c, 1.0);
}`;
