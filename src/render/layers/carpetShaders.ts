import { H, W } from '../../carpet/kilim';

const AIR = /* glsl */ `
uniform float uTime, uNight, uFade, uKick, uDist, uBands[24]; uniform vec3 uSun;
const float TAU = 6.2831853;
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
float fbm4(vec2 p){ return 0.52 * vn(p) + 0.26 * vn(p * 2.03 + 7.1) + 0.14 * vn(p * 4.1 + 3.3) + 0.08 * vn(p * 8.3); }
vec3 horizon(vec3 d){ float s = max(dot(normalize(d.xz + 1e-4), normalize(uSun.xz)), 0.0); return mix(mix(vec3(0.72, 0.36, 0.38), vec3(1.0, 0.52, 0.22), s * s), vec3(0.055, 0.075, 0.20), uNight); }
vec3 light(vec3 c, vec3 n){ return c * (mix(vec3(0.34, 0.36, 0.50), vec3(0.07, 0.10, 0.25), uNight) * (0.75 + 0.25 * n.y) + mix(vec3(1.30, 0.86, 0.52), vec3(0.16, 0.24, 0.48), uNight) * max(dot(n, uSun), 0.0)); }
vec3 haze(vec3 c, vec3 w){ vec3 d = w - cameraPosition; float k = 1.0 - exp(-length(d) * 0.0105); return mix(c, horizon(d) * 0.92, clamp(k * 1.05, 0.0, 1.0)); }`;

export const SKY_FRAG = /* glsl */ `
varying vec2 vUv; uniform vec3 uRight, uUp, uFwd; ${AIR}
void main(){
  vec2 p = vUv * 2.0 - 1.0; vec3 d = normalize(uFwd + uRight * p.x + uUp * p.y); float y = max(d.y, 0.0);
  vec3 day = mix(horizon(d), vec3(0.34, 0.42, 0.60), smoothstep(0.0, 0.28, y)); day = mix(day, vec3(0.07, 0.24, 0.48), smoothstep(0.18, 0.9, y)); float s = max(dot(d, uSun), 0.0); day += vec3(1.0, 0.55, 0.22) * (pow(s, 24.0) * 0.30 + pow(s, 400.0) * 0.6) + vec3(1.0, 0.85, 0.6) * smoothstep(0.9988, 0.9992, s);
  vec2 q = d.xz / (0.16 + y); float c = smoothstep(0.50, 0.80, fbm4(q * vec2(0.7, 1.6) + vec2(uTime * 0.02, uDist * 0.004))) * smoothstep(0.0, 0.12, y); day = mix(day, mix(vec3(1.0, 0.60, 0.42), vec3(1.0, 0.86, 0.72), y * 2.0), c * 0.62);
  vec3 night = mix(horizon(d), vec3(0.008, 0.014, 0.06), smoothstep(0.0, 0.5, y)); vec2 g = vec2(atan(d.x, d.z) * 60.0, d.y * 60.0), i = floor(g); float h = hash21(i); vec2 o = fract(g) - 0.5 - 0.6 * (vec2(hash21(i + 3.0), hash21(i + 8.0)) - 0.5); night += step(0.80, h) * smoothstep(0.12, 0.0, length(o)) * (0.6 + 0.6 * sin(uTime * 2.0 + h * 90.0)) * vec3(0.9, 0.95, 1.0) * smoothstep(0.02, 0.2, y);
  night += vec3(0.95, 0.88, 0.70) * smoothstep(0.9965, 0.9970, s) * (0.8 + 0.2 * vn(d.xy * 60.0)) + vec3(0.2, 0.26, 0.5) * pow(s, 40.0) * 0.5; night = mix(night, vec3(0.06, 0.08, 0.18), c * 0.5);
  gl_FragColor = vec4(mix(day, night, uNight) * uFade, 1.0);
}`;

const HILL = /* glsl */ `float hill(vec2 p){ float v = smoothstep(4.0, 46.0, abs(p.x)); return fbm4(p * 0.055) * (3.0 + 15.0 * v) + 1.2 * vn(p * 0.22) - 2.5; }`;
const ROCK = /* glsl */ `vec3 rock(float y, vec2 p){ float k = y * 0.62 + 0.8 * vn(p * 0.12); vec3 c = mix(vec3(0.82, 0.60, 0.42), vec3(0.78, 0.40, 0.29), smoothstep(0.3, 0.7, vn(vec2(k * 1.3, 2.0)))); c = mix(c, vec3(0.90, 0.76, 0.56), smoothstep(0.55, 0.8, vn(vec2(k * 2.6, 9.0)))); return c * (0.86 + 0.24 * vn(p * 1.6 + y)); }`;
export const LAND_VERT = /* glsl */ `varying vec3 vW, vN; varying vec2 vP; ${AIR} ${HILL}
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vec2 p = vec2(w.x, w.z + uDist); float e = 0.6, h = hill(p); w.y += h; vN = normalize(vec3(h - hill(p + vec2(e, 0.0)), e, h - hill(p + vec2(0.0, e)))); vW = w.xyz; vP = p; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const LAND_FRAG = /* glsl */ `varying vec3 vW, vN; varying vec2 vP; uniform vec2 uRug; ${AIR} ${ROCK}
void main(){ vec3 c = rock(vW.y, vP); float g = smoothstep(0.55, 0.70, vn(vP * 0.35)) * smoothstep(0.8, 0.95, vN.y); c = mix(c, vec3(0.30, 0.34, 0.12), g * 0.8);
  { vec2 q = vP / 1.7, i = floor(q), o = fract(q) - 0.5 - 0.5 * (vec2(hash21(i), hash21(i + 7.0)) - 0.5); float r = 0.10 + 0.16 * hash21(i + 3.0), on = step(0.62, hash21(i + 11.0)); c = mix(c, c * 0.45, on * smoothstep(r * 1.25, r, length(o + vec2(0.08, 0.10)))); c = mix(c, vec3(0.13, 0.20, 0.06) * (0.7 + 0.8 * vn(vP * 7.0)), on * smoothstep(r, r * 0.85, length(o))); }
  { vec2 q = abs(vW.xz - uRug + vec2(4.5, 6.0)) - vec2(1.5, 2.6); c *= 1.0 - 0.5 * (1.0 - uNight) * smoothstep(0.9, -0.5, max(q.x, q.y)); }
  c = haze(light(c, normalize(vN)), vW); gl_FragColor = vec4(c * uFade, 1.0); }`;

/** fairy chimneys; every one stretches with its own band */
export const CHIMNEY_VERT = /* glsl */ `attribute vec4 aI; attribute vec4 aS; varying vec3 vW, vN; varying vec2 vQ; varying vec3 vS; ${AIR}
void main(){
  float z = mod(aI.z - uDist, 200.0) - 50.0, y = position.y, b = uBands[int(aS.x * 23.0)], h = aI.w * (1.0 + 0.42 * b), a = atan(position.x, position.z); vec3 p = position; float k = 1.0 + 0.22 * (vn(vec2(a * 1.6 + aS.y * 40.0, y * 5.0)) - 0.5) + 0.10 * sin(a * 3.0 + aS.y * 20.0); p.xz *= k * aS.z; p.y *= h; p.x += 0.05 * h * y * y * sin(uTime * 3.0 + aS.y * 9.0) * b;
  vN = normalize(vec3(normal.xz * 1.0, normal.y * 0.5).xzy); vec3 w = vec3(aI.x, aI.y, z) + p; vW = w; vQ = vec2(a, y); vS = vec3(aS.x, aS.y, h); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
export const CHIMNEY_FRAG = /* glsl */ `varying vec3 vW, vN; varying vec2 vQ; varying vec3 vS; ${AIR} ${ROCK}
void main(){
  vec3 n = normalize(vN), c = rock(vQ.y * vS.z, vec2(vQ.x * 2.0 + vS.y * 50.0, vS.y * 9.0)); float cap = step(0.865, vQ.y); c = mix(c, vec3(0.20, 0.12, 0.10) * (0.8 + 0.5 * vn(vQ * vec2(5.0, 30.0))), cap); c = light(c * (1.0 - 0.45 * smoothstep(0.80, 0.865, vQ.y) * (1.0 - cap)), n);
  // somebody lives in there
  vec2 g = vec2(vQ.x / TAU * 9.0, vQ.y * vS.z / 1.5), i = floor(g), f = fract(g) - 0.5; float on = step(0.66, hash21(i + floor(vS.y * 90.0))) * step(vQ.y, 0.68) * step(0.08, vQ.y); vec2 q = vec2(abs(f.x) * 1.1, f.y); float d = max(q.x - 0.17, q.y > 0.1 ? length(vec2(q.x, q.y - 0.1)) - 0.17 : -q.y - 0.24);
  float aa = fwidth(d) + 0.01, m = on * smoothstep(aa, -aa, d); vec3 lamp = vec3(1.0, 0.52, 0.12) * (0.55 + 0.9 * uBands[int(hash21(i + 5.0) * 23.0)]); c = mix(c, mix(vec3(0.05, 0.02, 0.03), lamp * 1.4, uNight), m); c += uNight * on * lamp * 0.35 * exp(-max(d, 0.0) * 9.0) * (1.0 - m);
  c = haze(c, vW); gl_FragColor = vec4(c * uFade, 1.0);
}`;

export const BALLOON_VERT = /* glsl */ `attribute vec4 aI; attribute vec4 aS; attribute float aPart; varying vec3 vW, vN, vS; varying vec2 vQ; varying float vPart, vB; ${AIR}
void main(){ float b = uBands[int(aS.x * 23.0)], z = mod(aI.z - uDist, 200.0) - 50.0; vec3 p = position; if (aPart < 0.5) p.xz *= 1.0 + 0.10 * b; p *= aI.w; float s = 0.06 * sin(uTime * 0.9 + aS.y * 40.0); p.x += s * p.y; vec3 w = vec3(aI.x, aI.y + 0.7 * sin(uTime * 0.6 + aS.y * 30.0) + 1.4 * b, z) + p; vW = w; vN = normal; vQ = vec2(atan(position.x, position.z), position.y); vS = aS.yzw; vPart = aPart; vB = b; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`;
export const BALLOON_FRAG = /* glsl */ `varying vec3 vW, vN, vS; varying vec2 vQ; varying float vPart, vB; ${AIR}
vec3 dye(float k){ k = fract(k) * 7.0; return k < 1.0 ? vec3(0.85, 0.06, 0.05) : k < 2.0 ? vec3(0.98, 0.52, 0.04) : k < 3.0 ? vec3(0.95, 0.86, 0.66) : k < 4.0 ? vec3(0.03, 0.30, 0.55) : k < 5.0 ? vec3(0.03, 0.45, 0.32) : k < 6.0 ? vec3(0.55, 0.07, 0.42) : vec3(0.98, 0.28, 0.22); }
void main(){
  vec3 n = normalize(vN), c;
  if (vPart > 0.5) c = light(vec3(0.36, 0.19, 0.08) * (0.7 + 0.5 * step(0.5, fract(vQ.y * 14.0))), n);
  else {
    float g = vQ.x / TAU * 16.0, i = floor(g), f = abs(fract(g) - 0.5), y = vQ.y; vec3 A = dye(vS.x * 3.7), B = dye(vS.x * 3.7 + 0.43), C = dye(vS.x * 3.7 + 0.71); float even = mod(i, 2.0);
    if (vS.y < 0.35) c = even < 0.5 ? A : B; else if (vS.y < 0.7) { float z = floor(y * 5.0 + (f - 0.5) * 1.6 + 0.0); c = mod(z, 3.0) < 1.0 ? A : mod(z, 3.0) < 2.0 ? B : C; } else { c = A; float d = abs(y - 1.15) * 2.2 + f; c = d < 0.28 ? C : d < 0.55 ? B : c; }
    if (abs(y - 1.15) < 0.035 && vS.y < 0.35) c = C;
    c *= 0.90 + 0.10 * smoothstep(0.0, 0.05, 0.5 - f); vec3 raw = c; c = light(c, n) + raw * 0.10 * (1.0 - uNight); float fire = 0.40 + 1.5 * vB * vB + 0.35 * uKick; c += raw * vec3(1.0, 0.62, 0.30) * uNight * fire * (0.35 + 1.1 * exp(-max(y - 0.15, 0.0) * 1.3));
  }
  c = haze(c, vW); gl_FragColor = vec4(c * uFade, 1.0);
}`;

export const MIST_VERT = /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const MIST_FRAG = /* glsl */ `varying vec3 vW; ${AIR} void main(){ vec2 p = vec2(vW.x, vW.z + uDist); float m = smoothstep(0.40, 0.78, fbm4(p * 0.045 + vec2(uTime * 0.03, vW.y))); vec3 d = vW - cameraPosition; float a = m * mix(0.72, 0.22, smoothstep(0.25, 0.9, -d.y / length(d))) * smoothstep(105.0, 50.0, length(vW.xz)); gl_FragColor = vec4(mix(vec3(0.98, 0.70, 0.58), vec3(0.10, 0.13, 0.28), uNight) * uFade, a); }`;
export const PUFF_VERT = /* glsl */ `attribute vec4 aI; varying vec2 vP; varying float vS, vA; ${AIR} void main(){ float z = mod(aI.z - uDist * 1.05, 120.0) - 25.0; vec4 v = viewMatrix * vec4(aI.x, aI.y, z, 1.0); v.xy += position.xy * aI.w * vec2(1.7, 0.8); vP = position.xy; vS = aI.x * 7.3 + aI.y; vA = smoothstep(4.0, 14.0, -v.z) * smoothstep(95.0, 60.0, z); gl_Position = projectionMatrix * v; }`;
export const PUFF_FRAG = /* glsl */ `varying vec2 vP; varying float vS, vA; ${AIR} void main(){ float r = length(vP), m = smoothstep(0.25, 0.8, fbm4(vP * 2.2 + vS) + 0.62 - r * 1.05) * smoothstep(1.0, 0.7, r); vec3 c = mix(vec3(0.92, 0.55, 0.48), vec3(1.0, 0.88, 0.76), clamp(0.5 + 0.7 * vP.y, 0.0, 1.0)); gl_FragColor = vec4(mix(c, c * vec3(0.12, 0.17, 0.36), uNight) * uFade, m * vA * 0.8); }`;

export const CARPET_VERT = /* glsl */ `attribute vec4 aFly; uniform float uAmp, uWave; varying vec3 vW, vN; varying vec2 vP; varying float vId; ${AIR}
float wave(vec2 p, float t){ return uAmp * (0.17 * sin(p.y * 1.5 - t * 5.0) + 0.07 * sin(p.y * 2.7 + p.x * 1.1 - t * 7.3) + 0.11 * p.x * p.x / 2.25 * sin(p.y * 2.0 - t * 6.0 + p.x) + 0.05 * p.y * p.y / 6.25); }
void main(){ vec2 p = position.xz; float t = uWave + aFly.w, e = 0.03, h = wave(p, t); vec3 n = normalize(vec3(h - wave(p + vec2(e, 0.0), t), e, h - wave(p + vec2(0.0, e), t))); vec4 w = modelMatrix * vec4(p.x, h, p.y, 1.0); vN = mat3(modelMatrix) * n; w.xyz += aFly.xyz; vW = w.xyz; vP = p; vId = float(gl_InstanceID); gl_Position = projectionMatrix * viewMatrix * w; }`;
export const CARPET_FRAG = /* glsl */ `varying vec3 vW, vN; varying vec2 vP; varying float vId; uniform sampler2D tKnots; uniform float uWoven; ${AIR}
void main(){
  vec2 k = vec2(vP.x / 3.0 + 0.5, vP.y / 5.0 + 0.5) * vec2(${W}.0, ${H}.0), i = floor(k), f = fract(k) - 0.5; vec3 n = normalize(vN), c; float px = fwidth(k.x), fine = smoothstep(0.9, 0.35, px); bool back = !gl_FrontFacing; if (back) n = -n;
  float edge = uWoven * ${H}.0 + 1.5 * sin(k.x * 0.21 + floor(uWoven * 160.0)) * step(uWoven, 0.995);
  if (k.y < 0.0 || k.y >= ${H}.0 || k.y > edge) {
    // warp: the threads the pattern hangs on, and the fringe
    float s = abs(fract(k.x * 0.5 + 0.18 * sin(k.y * 0.5 + i.x) * step(1.0, uWoven)) - 0.5); if (s > 0.24 + 0.3 * smoothstep(0.5, 1.4, px)) discard; c = vec3(0.86, 0.78, 0.62) * (0.7 + 1.0 * (0.24 - s));
  } else {
    c = texelFetch(tKnots, ivec2(i), 0).rgb; if (vId > 0.5) c = mod(vId, 3.0) < 1.0 ? c.brg : mod(vId, 3.0) < 2.0 ? c.gbr * vec3(1.0, 0.8, 1.2) : c.rbg;
    // every knot is a small V of two strands, dyed by hand
    vec2 q = vec2(abs(f.x), f.y); float v = fract(q.y + q.x * 0.9 + 0.5); c *= mix(1.0, (0.72 + 0.42 * smoothstep(0.0, 0.35, v) * smoothstep(1.0, 0.75, v)) * (0.80 + 0.25 * smoothstep(0.02, 0.12, q.x)), fine); c *= 0.88 + 0.22 * hash21(i) + 0.10 * (vn(vec2(i.y * 0.35, 3.0)) - 0.5);
  }
  vec3 v = normalize(cameraPosition - vW); vec3 o = light(c, n) + c * 0.46 * (1.0 - uNight) + c * pow(1.0 - max(dot(n, v), 0.0), 3.0) * mix(vec3(0.9, 0.6, 0.4), vec3(0.2, 0.3, 0.6), uNight); if (back) o *= 0.75; o += c * uNight * vec3(0.62, 0.42, 0.24) * (0.5 + 0.8 * uKick);
  gl_FragColor = vec4(o * uFade, 1.0);
}`;

export const THING_VERT = /* glsl */ `attribute vec4 aC; varying vec3 vN, vW, vO; varying vec4 vC; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); vW = p.xyz; vO = position; vN = mat3(modelMatrix) * normal; vC = aC; gl_Position = projectionMatrix * viewMatrix * p; }`;
export const THING_FRAG = /* glsl */ `varying vec3 vN, vW, vO; varying vec4 vC; ${AIR}
void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vW), c = vC.rgb; float f = pow(1.0 - max(dot(n, v), 0.0), 2.5); if (vC.a < 1.5) { c *= 0.84 + 0.3 * vn(vec2(vO.x * 5.0 + vO.y * 2.0, vO.z * 5.0 + vO.y * 5.0)); c = light(c, n) + c * 0.22 * (1.0 - uNight) + c * f * mix(vec3(1.2, 0.8, 0.5), vec3(0.3, 0.4, 0.8), uNight) + c * vec3(0.5, 0.33, 0.18) * uNight; } else c *= mix(1.0, 0.8, uNight); c = haze(c, vW); gl_FragColor = vec4(c * uFade, 1.0); }`;
