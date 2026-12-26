import { HASH, NOISE } from '../glsl';

const LIGHT = /* glsl */ `
uniform vec3 uTop, uMid, uLow, uInk, uSheen, uBeak, uSun, uEye; uniform float uNight, uTime, uPen;
vec3 dome(vec3 d){
  float h = max(d.y, 0.0); vec3 c = mix(uLow, uMid, smoothstep(0.0, 0.2, h)); c = mix(c, uTop, smoothstep(0.12, 0.75, h));
  float s = max(dot(d, uSun), 0.0); c += (uLow - c * 0.6) * (0.32 * pow(s, 9.0) + 0.4 * pow(s, 70.0)) * (1.0 - uNight);
  return mix(c, mix(vec3(0.035, 0.05, 0.13), vec3(0.01, 0.014, 0.045), smoothstep(0.0, 0.6, h)) + vec3(0.10, 0.12, 0.2) * pow(s, 14.0), uNight);
}`;

/** Sky, clouds, hills and fields, all from the view ray */
export const SKY_FRAG = /* glsl */ `
varying vec2 vUv; uniform vec3 uCamX, uCamY, uCamZ; uniform float uTan, uAspect;
${HASH}${NOISE}${LIGHT}
float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int i = 0; i < 5; i++) { a += w * snoise(vec3(p, 3.7)); p = p * 2.03 + 7.1; w *= 0.5; } return a * 0.5 + 0.5; }
void main(){
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0) * uTan; vec3 d = normalize(uCamZ + uv.x * uCamX + uv.y * uCamY);
  vec3 c = dome(d); float s = dot(d, uSun), aa = fwidth(s) + 1e-5;
  if (d.y > -0.03) {
    vec2 star = floor(vec2(atan(d.z, d.x) * 260.0, d.y * 420.0));
    c += vec3(0.8, 0.85, 1.0) * step(0.9972, hash21(star)) * hash21(star + 3.0) * uNight;
    // sun by day, moon by night
    float disc = smoothstep(-aa, aa, s - mix(0.9945, 0.9925, uNight));
    if (disc > 0.0) c = mix(c, mix(mix(uLow, vec3(1.0), 0.75), vec3(0.93, 0.92, 0.84) * (0.72 + 0.35 * fbm(d.xy * 9.0)), uNight), disc);
    vec2 q = d.xz / (max(d.y, 0.0) + 0.22) + vec2(uPen * 0.012, 0.0); float n = fbm(q * vec2(0.34, 0.75) + uTime * 0.012), k = smoothstep(0.03, 0.12, d.y);
    // clouds cut out in three steps
    vec3 lit = mix(mix(uLow, vec3(1.0), 0.45), vec3(0.16, 0.19, 0.32), uNight), dark = mix(mix(uTop, uMid, 0.4), vec3(0.04, 0.05, 0.12), uNight);
    float e = fwidth(n) + 0.004;
    c = mix(c, mix(c, lit, 0.55), smoothstep(-e, e, n - 0.54) * k); c = mix(c, lit, 0.6 * smoothstep(-e, e, n - 0.62) * k); c = mix(c, dark, 0.35 * smoothstep(-e, e, n - 0.71) * k);
  }
  float az = atan(d.x, -d.z), mist = 1.0; vec3 haze = dome(normalize(vec3(d.x, 0.02, d.z)));
  for (int i = 0; i < 4; i++) {
    float f = float(i), x = az * (3.0 + f * 1.7) + uPen * 0.006 * (f + 1.0) + f * 17.0, h = 0.062 - 0.024 * f + 0.045 * snoise(vec3(x, f, 0.0)) + 0.01 * snoise(vec3(x * 5.0, f, 4.0));
    // rows of trees on the nearer ones
    if (i > 1) h += 0.007 * abs(snoise(vec3(x * 34.0, f, 9.0))) * smoothstep(-0.2, 0.3, snoise(vec3(x * 2.2, f, 5.0)));
    vec3 hill = mix(haze, mix(uInk, uTop, 0.35) * mix(1.0, 0.25, uNight), 0.16 + 0.17 * f);
    c = mix(c, mix(hill, haze, 0.75 * smoothstep(0.05, -0.05, d.y - h + 0.03)), smoothstep(0.0012, -0.0012, d.y - h));
  }
  float t = (uEye.y + 9.0) / max(-d.y, 1e-4);
  if (d.y < 0.0 && t < 900.0) {
    vec2 p = uEye.xz + d.xz * t; p = mat2(0.9, -0.43, 0.43, 0.9) * p; vec2 id = floor(p / vec2(17.0, 26.0)); float r = hash21(id);
    vec3 field = mix(mix(uMid, uLow, r), mix(uTop, uSheen, 0.35), step(0.62, fract(r * 7.0)));
    float row = sin((r > 0.5 ? p.x : p.y) * 5.0), far = smoothstep(130.0, 20.0, t); field *= 0.62 + 0.12 * row * far * step(0.35, fract(r * 13.0));
    field = mix(field, field * vec3(0.06, 0.08, 0.16), uNight);
    c = mix(c, mix(haze, field, exp(-t * 0.011)), smoothstep(-0.012, -0.05, d.y));
  }
  gl_FragColor = vec4(c, 1.0);
}`;

/** Wires (uPart 0) and poles (uPart 1) */
export const WIRE_VERT = /* glsl */ `
uniform float uPart, uSag, uFrom, uPen; uniform vec3 uWave[5]; attribute float aId; varying vec3 vP, vN; flat varying float vId;
const float BAR = 7.2, GAP = 0.8;
void main(){
  vec3 p = position; vN = normal; vId = aId;
  if (uPart < 0.5) {
    float x = uFrom + p.x, f = fract(x / BAR); int i = int(aId + 0.5); vec3 w = uWave[i];
    p.x = x; p.y += aId * GAP - (0.16 + uSag) * 4.0 * f * (1.0 - f) + w.x * sin(3.14159 * f) + w.y * sin(6.28319 * f) + w.z * sin(9.42478 * f);
  } else p.x += (floor(uPen / BAR) + aId) * BAR;
  vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const WIRE_FRAG = /* glsl */ `
varying vec3 vP, vN; flat varying float vId; uniform float uPart; uniform float uLoud[5];
${HASH}${LIGHT}
void main(){
  vec3 n = normalize(vN), V = normalize(uEye - vP); float rim = pow(1.0 - max(dot(n, V), 0.0), 3.0), sun = max(dot(n, uSun), 0.0);
  vec3 c;
  if (uPart < 0.5) { c = uInk * 0.7 + rim * uLow * 0.5 * (1.0 - uNight); c = mix(c, uBeak * (0.35 + 1.6 * uLoud[int(vId + 40.5) % 5]), uNight * 0.75); }
  else {
    float g = hash21(floor(vec2(atan(n.z, n.x) * 9.0, vP.y * 0.7))); c = mix(uInk, vec3(0.42, 0.30, 0.28), 0.45 + 0.2 * g) * (0.5 + 0.35 * n.y) + uLow * sun * 0.35;
    c = mix(c, c * vec3(0.12, 0.15, 0.3), uNight);
  }
  gl_FragColor = vec4(mix(c, dome(normalize(vec3(-V.x, 0.03, -V.z))), 1.0 - exp(-length(uEye - vP) * 0.011)), 1.0);
}`;

/** The birds one can see the feathers of */
export const BIRD_VERT = /* glsl */ `
attribute vec3 aFold; attribute vec4 aRig;
attribute vec4 aAt;    // place, yaw
attribute vec4 aPose;  // sitting, wing phase, wing swing, crouch
attribute vec4 aHead;  // yaw, pitch, beak, seed
attribute vec3 aFly;   // pitch, bank, size
varying vec3 vP, vN, vL; varying vec4 vRig; flat varying float vSeed, vLid;
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void main(){
  // the third number holds two: how far the beak is open, and in steps of -2 how far the lids are shut
  vLid = ceil(-aHead.z * 0.5) / 50.0; float open = aHead.z + vLid * 100.0;
  vec3 p = position, n = normal; float sit = aPose.x; int part = int(aRig.x + 0.5); vL = p;
  if (part == 1) {
    float side = sign(aRig.z), d = max(abs(p.x) - 0.12, 0.0), a = aPose.z * (sin(aPose.y) + 0.15), b = aPose.z * 0.75 * sin(aPose.y - 1.0) * aRig.y; mat2 R = rot(a + b);
    vec2 q = R * vec2(d, p.y - 0.06); p.xy = vec2(side * (0.12 + q.x), q.y + 0.06); n.xy = R * vec2(n.x * side, n.y); n.x *= side;
    p = mix(p, aFold, sit); vL = mix(vL, aFold, sit); n = normalize(mix(n, normalize(vec3(aFold.xy, 0.0)), sit));
  }
  if (part == 3) p *= sit;
  else {
    float w = part == 4 || part == 5 ? 1.0 : part == 0 ? aRig.y : 0.0;
    if (part == 4) { vec3 h = vec3(0.0, 0.026, 0.57); mat2 B = rot(open * (aRig.z > 0.0 ? 0.3 : -0.5)); p -= h; p.zy = B * p.zy; p += h; }
    float up = -0.95 * sit + aFly.x;
    // the head stays level while the body stands up
    vec3 neck = vec3(0.0, 0.0, 0.26); p -= neck; mat2 H = rot((aHead.y + 0.8 * sit) * -w), Y = rot(aHead.x * w);
    p.zy = H * p.zy; n.zy = H * n.zy; p.xz = Y * p.xz; n.xz = Y * n.xz; p.y += 0.03 * w * sit; p += neck;
    mat2 U = rot(-up); p.zy = U * p.zy; n.zy = U * n.zy;
    // breathing in and crouching
    p *= 1.0 + vec3(0.12, -0.16, 0.08) * aPose.w * sit; p.y += (0.31 - 0.11 * aPose.w) * sit;
  }
  mat2 K = rot(aFly.y); p.xy = K * p.xy; n.xy = K * n.xy; mat2 W = rot(aAt.w); p.xz = W * p.xz; n.xz = W * n.xz;
  vP = p * aFly.z + aAt.xyz; vN = n; vRig = aRig; vSeed = aHead.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;
export const BIRD_FRAG = /* glsl */ `
varying vec3 vP, vN, vL; varying vec4 vRig; flat varying float vSeed, vLid;
${HASH}${LIGHT}
void main(){
  vec3 V = normalize(uEye - vP), n = normalize(vN); if (dot(n, V) < 0.0) n = -n;
  int part = int(vRig.x + 0.5); float f = 1.0 - max(dot(n, V), 0.0), sun = max(dot(n, uSun), 0.0), gloss = 0.35; vec3 base = uInk;
  if (part <= 2) {
    // oil on black: the colour slides with the angle
    float ph = f * 1.35 + vL.z * 0.7 + vSeed * 0.35 + n.y * 0.25; vec3 oil = mix(uSheen, uBeak, 0.5 + 0.5 * sin(ph * 6.2)); oil = mix(oil, uTop, 0.5 + 0.5 * sin(ph * 4.1 + 2.0));
    base = mix(uInk, oil, part == 1 ? 0.34 : 0.6);
    // every feather ends in a pale tip
    vec2 g = part == 1 ? vec2(vRig.y * 13.0, vRig.w * 5.0) : vec2(atan(vL.y, vL.x) * 3.6, vL.z * 17.0); float row = floor(g.y); g.x += 0.5 * mod(row, 2.0); vec2 q = fract(g) - 0.5; float r = hash21(vec2(floor(g.x), row) + floor(vSeed * 50.0));
    float tip = length(vec2(q.x * 1.5, q.y + 0.12 + abs(q.x) * 0.9)) - (part == 1 ? 0.10 : 0.13 + 0.09 * r) * (0.65 + 0.5 * smoothstep(0.35, -0.1, vL.z)); float aa = fwidth(tip) + 0.01;
    float edge = part == 1 ? smoothstep(0.06, 0.0, abs(fract(vRig.y * 16.0) - 0.5) * 0.25 + 0.02) * step(0.45, vRig.w) : 0.0;
    base = mix(base, mix(uLow, vec3(1.0), 0.35), smoothstep(aa, -aa, tip) * step(0.25, r) * 0.9 * (1.0 - smoothstep(0.25, 0.7, aa))); base *= 1.0 - 0.45 * edge;
    base = mix(base, uSheen * 0.7, part > 0 ? 0.1 : 0.0);
  } else if (part == 3) { base = mix(uBeak, vec3(0.75, 0.35, 0.28), 0.5) * 0.8; }
  else if (part == 4) { base = uBeak; gloss = 0.5; }
  else { base = vec3(0.012); gloss = 1.4; }
  vec3 r = reflect(-V, n), day = base * (dome(normalize(vec3(n.x, abs(n.y) + 0.12, n.z))) * (0.72 + 0.28 * n.y) + mix(uLow, vec3(1.0), 0.4) * sun * 0.75) + dome(vec3(r.x, abs(r.y), r.z)) * (0.04 + 0.5 * pow(f, 4.0)) * gloss;
  // the low sun shines through the edges
  day += uLow * pow(f, 2.5) * pow(max(dot(-V, uSun), 0.0), 2.0) * 0.8; if (part == 5) day += smoothstep(0.965, 0.98, dot(n, normalize(V + vec3(-0.35, 0.55, 0.2))));
  vec3 night = base * vec3(0.10, 0.12, 0.22) * (0.8 + 0.5 * n.y) + vec3(0.55, 0.62, 0.85) * pow(f, 3.0) * (0.35 + 0.75 * max(dot(-V, uSun), 0.0)) * 0.8;
  if (part == 5) { float iris = smoothstep(0.45, 0.6, dot(n, V)); night = mix(uBeak * 1.5, vec3(0.01), smoothstep(0.86, 0.9, dot(n, V))) * iris; night = mix(night, uInk * 0.25, smoothstep(0.3, 0.7, vLid)); }
  gl_FragColor = vec4(mix(mix(day, night, uNight), dome(-V), 1.0 - exp(-length(uEye - vP) * 0.008)), 1.0);
}`;

/** The flock: fourteen thousand birds, each works out for itself where it has to be */
export const FLOCK_VERT = /* glsl */ `
attribute vec4 aSeed; attribute float aTip;
uniform sampler2D tBird; uniform float uFlow, uMix, uShape[2], uWing, uSize, uBeat, uShow, uPen; uniform vec3 uCentre, uGiantAt; uniform mat3 uGiant;
varying float vLit; varying vec3 vP;
const float TAU = 6.28319;
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec3 shape(int k, float t, vec4 s, float id){
  if (k == 0) { float x = (s.x - 0.5) * 70.0; return vec3(uPen + x, floor(s.y * 5.0) * 0.8 + 0.3 + s.z * 0.4, (s.w - 0.5) * 0.6); }
  if (k == 1) {
    // a cloud that folds over itself
    float r = pow(s.x, 0.45), a = s.y * TAU, c = s.z * 2.0 - 1.0; vec3 p = vec3(r * c * 17.0, r * sqrt(1.0 - c * c) * cos(a) * 5.2, r * sqrt(1.0 - c * c) * sin(a) * 6.0);
    p.y *= 0.62 + 0.5 * sin(p.x * 0.21 + t * 0.6); p.yz = rot(1.5 * sin(p.x * 0.13 + t * 0.53)) * p.yz;
    p.y += 2.9 * sin(p.x * 0.24 - t * 0.9) + 1.1 * sin(p.z * 0.5 + t * 1.3); p.x += 2.6 * sin(p.y * 0.3 + t * 0.6); p.z += 2.0 * sin(p.x * 0.31 + t * 0.8);
    p *= 1.0 + 0.16 * uBeat * sin(length(p) * 0.55 - uBeat * 4.0);
    return uCentre + p;
  }
  if (k == 2) {
    vec4 b = texelFetch(tBird, ivec2(int(id) % 128, int(id) / 128), 0); vec3 p = b.xyz;
    if (b.w > 0.0) { float d = max(abs(p.x) - 0.12, 0.0), sd = sign(p.x); vec2 q = rot(0.62 * (sin(uWing) + 0.15) + 0.5 * sin(uWing - 1.0) * b.w) * vec2(d, p.y - 0.06); p.xy = vec2(sd * (0.12 + q.x), q.y + 0.06); }
    return uGiantAt + uGiant * p + 0.22 * sin(t * vec3(2.1, 2.7, 1.9) + s.xyz * 40.0);
  }
  // the clef belongs in front of the stave; it swings with the beat
  vec3 p = texelFetch(tBird, ivec2(int(id) % 128, int(id) / 128 + 112), 0).xyz * 3.7;
  p.xy = rot(0.1 * sin(uWing)) * p.xy; p.xz = rot(0.5 * sin(t * 0.7)) * p.xz; p *= 1.0 + 0.07 * uBeat;
  return uGiantAt + p + vec3(0.0, -0.8, 0.0) + 0.16 * sin(t * vec3(2.3, 2.9, 1.7) + s.xyz * 40.0);
}
vec3 place(float t, vec4 s, float id){
  float m = smoothstep(0.0, 1.0, uMix * 1.7 - s.w * 0.7);
  vec3 a = m < 1.0 ? shape(int(uShape[0]), t, s, id) : vec3(0.0), b = m > 0.0 ? shape(int(uShape[1]), t, s, id) : vec3(0.0);
  vec3 p = mix(a, b, m); p += (4.0 * m * (1.0 - m)) * vec3(sin(s.x * 30.0), 1.2 + cos(s.y * 30.0), sin(s.z * 30.0)) * 2.4;
  return p + 0.4 * vec3(sin(t * 2.2 + s.x * 50.0), cos(t * 1.7 + s.y * 50.0), sin(t * 1.9 + s.z * 50.0));
}
void main(){
  float id = float(gl_InstanceID); vec4 s = aSeed; if (s.z > uShow) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 a = place(uFlow - 0.09, s, id), c = place(uFlow, s, id), b = place(uFlow + 0.09, s, id), v = b - a, g = b + a - 2.0 * c;
  vec3 f = normalize(v + vec3(1e-3, 0.0, 0.0)), up = normalize(vec3(0.0, 1.0, 0.0) + g * 9.0), r = normalize(cross(up, f)); up = cross(f, r);
  float flap = sin(uTime * 17.0 + s.x * 60.0) * 0.8; vec3 p = position;
  p.y += aTip * flap * 0.5; p.x *= 1.0 - 0.25 * aTip * abs(flap);
  vP = c + (r * p.x + up * p.y + f * p.z) * uSize * (0.8 + 0.4 * s.z);
  // wings catch the light when they turn towards it: dark and pale waves run through the flock
  vLit = abs(dot(up, normalize(uSun + normalize(uEye - c))));
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`.replace('varying float vLit;', `varying float vLit; uniform float uTime; uniform vec3 uSun, uEye;`);
export const FLOCK_FRAG = /* glsl */ `
varying float vLit; varying vec3 vP;
${LIGHT}
void main(){
  vec3 d = normalize(vP - uEye); float w = smoothstep(0.8, 1.0, vLit);
  vec3 c = mix(uInk, mix(uInk, uSheen, 0.75), w); c = mix(c, mix(vec3(0.03, 0.04, 0.09), vec3(0.6, 0.68, 0.95), w * 0.8), uNight);
  gl_FragColor = vec4(mix(c, dome(vec3(d.x, max(d.y, 0.02), d.z)), 1.0 - exp(-length(vP - uEye) * 0.009)), 1.0);
}`;
