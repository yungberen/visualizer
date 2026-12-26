import { HASH } from '../glsl';

/** the lights of the shop: grill on the right, neon on the wall, a lamp above the guest */
const LIGHT = /* glsl */ `
uniform float uHeat, uNight, uDisco, uTime, uTurn, uKick; uniform vec3 uNeon, uNeon2, uParty;
${HASH}
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
const vec3 GRILL = vec3(1.0, 0.27, 0.045);
vec3 light(vec3 p, vec3 n){
  vec3 g = vec3(4.6, clamp(p.y, 1.0, 9.0), -1.4) - p; float d = length(g);
  vec3 c = GRILL * uHeat * 7.0 * max(dot(n, g / d) * 0.8 + 0.2, 0.0) / (1.0 + 0.35 * d * d);
  c += vec3(1.0, 0.86, 0.68) * (1.0 - uNight) * (1.0 - 0.7 * uDisco) * 1.5 * max(dot(n, normalize(vec3(-0.35, 0.6, 0.75))), 0.0);
  c += uNeon * mix(0.55, 1.1, uNight) * max(dot(n, normalize(vec3(-0.85, 0.25, -0.35))) * 0.7 + 0.3, 0.0);
  c += mix(uNeon2, vec3(0.2, 0.45, 1.2), uNight) * mix(0.35, 0.95, uNight) * max(dot(n, normalize(vec3(0.5, 0.5, 0.6))) * 0.7 + 0.3, 0.0);
  return c + vec3(0.10, 0.08, 0.075) * (1.0 - 0.6 * uNight);
}
/** what polished things see */
vec3 around(vec3 r){
  float a = atan(r.z, r.x);
  vec3 c = mix(vec3(0.05, 0.045, 0.05), vec3(0.30, 0.28, 0.27), smoothstep(-0.2, 0.9, r.y)) * (1.0 - 0.75 * max(uNight, uDisco));
  c += GRILL * uHeat * 2.6 * smoothstep(0.55, 0.1, abs(a + 0.3)) * smoothstep(0.9, 0.3, abs(r.y)) * (0.6 + 0.4 * step(0.4, fract(r.y * 7.0)));
  c += uNeon * 1.9 * smoothstep(0.10, 0.03, abs(r.y - 0.28)) * step(1.9, abs(a)) * step(r.z, 0.0);
  c += (uNeon2 * 0.8 + 0.5) * (1.0 - uNight) * smoothstep(0.25, 0.1, length(r.xy - vec2(-0.4, 0.62))) * step(0.0, r.z);
  return c;
}
/** a mirror tile: every tile has its own small tilt and its own lamp */
vec3 mirror(vec2 t, vec3 n, vec3 v){
  vec2 id = floor(t), f = abs(fract(t) - 0.5); vec3 h = hash33(vec3(id, 3.0));
  vec3 r = reflect(-v, normalize(n + (h - 0.5) * 0.35));
  float on = pow(hash21(id + floor(uTime * 3.0 + h.x * 5.0)), 6.0);
  vec3 c = around(r) * 1.3 + 0.05 + mix(uParty, mix(uNeon, uNeon2, h.y), h.z) * (0.3 + 1.1 * pow(max(r.y * 0.5 + 0.5, 0.0), 2.0)) * (0.5 + h.x) + vec3(1.0, 0.95, 0.9) * on * 2.2;
  return c * smoothstep(0.5, 0.44, max(f.x, f.y));
}
/** layers of meat, fat between them, and a dark crust where the fire has been */
vec3 meat(vec2 q, float done, out float bump){
  float lay = q.y * 4.2 + 0.9 * vn(vec2(q.x * 1.6, q.y * 1.4)) + 0.35 * vn(q * vec2(5.0, 3.0)), f = fract(lay), id = floor(lay);
  float grain = vn(vec2(q.x * 5.0 + id * 7.0, lay * 6.0)), fine = vn(vec2(q.x * 17.0, lay * 11.0)), spot = vn(q * vec2(2.4, 3.6) + id);
  float gap = smoothstep(0.0, 0.16, f) * smoothstep(1.0, 0.86, f);
  bump = gap * 0.11 + grain * 0.07 + fine * 0.03;
  vec3 raw = mix(vec3(0.60, 0.25, 0.17), vec3(0.78, 0.44, 0.31), grain), brown = mix(vec3(0.33, 0.115, 0.035), vec3(0.66, 0.29, 0.10), grain * 0.7 + fine * 0.3), burnt = vec3(0.075, 0.025, 0.012);
  vec3 c = mix(raw, brown, smoothstep(0.05, 0.55, done));
  c = mix(c, burnt, smoothstep(0.62, 1.15, done * 0.7 + spot * 0.55 + fine * 0.15) * 0.75);
  c = mix(c, vec3(0.88, 0.68, 0.46), smoothstep(0.66, 0.8, vn(vec2(q.x * 2.2 + id * 3.7, lay * 2.3))) * 0.6);
  return c * mix(0.35, 1.0, gap);
}
vec3 bent(vec3 p, vec3 n, float h){
  vec3 a = dFdx(p), b = dFdy(p), r1 = cross(b, n), r2 = cross(n, a); float det = dot(a, r1);
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}`;

export const SPIT_VERT = /* glsl */ `
uniform sampler2D tSpit; uniform float uSize; varying vec3 vW, vN; varying vec2 vQ; varying float vDone, vOut;
float prof(float h){ return (0.75 + 1.75 * smoothstep(-0.1, 0.95, h)) * sqrt(max(0.0, 1.0 - pow(max(0.0, (h - 0.93) / 0.07), 2.0))) * sqrt(max(0.0, 1.0 - pow(max(0.0, (0.05 - h) / 0.05), 2.0))); }
vec3 at(vec2 u, out vec4 d){
  float h = clamp(u.y, 0.0, 1.0); d = texture2D(tSpit, vec2(u.x, h)); float a = u.x * 6.2831853, r = (prof(h) + d.r * 1.25 * smoothstep(0.0, 0.04, h) * smoothstep(1.0, 0.96, h)) * uSize;
  return vec3(cos(a) * r, h * 10.0, sin(a) * r);
}
void main(){
  vec4 d, e; vec3 p = at(uv, d), x = at(uv + vec2(0.006, 0.0), e) - at(uv - vec2(0.006, 0.0), e), y = at(uv + vec2(0.0, 0.012), e) - at(uv - vec2(0.0, 0.012), e);
  vec3 n = cross(y, x); if (dot(n, vec3(p.x, 0.0, p.z)) < 0.0) n = -n;
  if (uv.y > 0.995) n = vec3(0, 1, 0); if (uv.y < 0.005) n = vec3(0, -1, 0);
  vW = (modelMatrix * vec4(p, 1.0)).xyz; vN = mat3(modelMatrix) * n; vQ = vec2(uv.x * 6.2831853 * 2.6, uv.y * 10.0); vDone = d.g; vOut = d.r;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const SPIT_FRAG = /* glsl */ `
varying vec3 vW, vN; varying vec2 vQ; varying float vDone, vOut; uniform float uFade; ${LIGHT}
void main(){
  vec3 v = normalize(cameraPosition - vW), n = normalize(vN); float h; vec3 m = meat(vQ, vDone * (0.55 + 0.6 * vOut), h);
  vec3 b = bent(vW, n, h), r = reflect(-v, b);
  vec3 c = m * light(vW, b) * (0.65 + 0.5 * vOut);
  // fat shines
  c += (vec3(1.0, 0.85, 0.65) * (1.0 - uNight) * pow(max(dot(r, normalize(vec3(-0.35, 0.6, 0.75))), 0.0), 26.0) * 0.55 + around(r) * 0.16) * (0.4 + vDone);
  if (uDisco > 0.01) { float at = step(1.0 - uDisco, 0.02 + 0.96 * hash21(floor(vec2(vQ.x * 2.2, vQ.y * 2.6)))); c = mix(c, mirror(vec2(vQ.x * 2.2, vQ.y * 2.6), n, v), at); }
  gl_FragColor = vec4(c * uFade, 1.0);
}`;

/** One ribbon without an end. Its start is at the knife, the oldest part is farthest away. */
export const PEEL_VERT = /* glsl */ `
uniform sampler2D tSpit; uniform float uClock, uLong, uKnife, uSize, uBeat; varying vec3 vW, vN; varying vec2 vQ; varying float vAge;
vec3 path(float g, float v){
  float a = uKnife + g * 1.55, open = smoothstep(0.0, 2.5, g), y = 5.0 + 3.6 * sin((uClock - g) * 0.8), s = texture2D(tSpit, vec2(fract(g * 0.09 - uClock * 0.05), 0.5)).r;
  float r = 2.4 * uSize + g * 0.62 + open * (0.9 * s + 0.35 * sin(g * 2.3 - uBeat * 3.1416));
  float lean = 0.5 * sin(g * 0.9 + uClock * 0.4) * open, w = v * (0.45 + 0.55 * open);
  return vec3(cos(a) * (r + w * sin(lean)), y + w * cos(lean) + open * 0.6 * sin(g * 1.7 - uClock * 1.3), sin(a) * (r + w * sin(lean)));
}
void main(){
  float g = position.x * uLong; vec3 p = path(g, position.y), t = path(g + 0.03, position.y) - p, u = path(g, position.y + 0.05) - p;
  vW = (modelMatrix * vec4(p, 1.0)).xyz; vN = mat3(modelMatrix) * cross(u, t); vQ = vec2((uClock - g) * 3.4, position.y); vAge = position.x;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
export const PEEL_FRAG = /* glsl */ `
varying vec3 vW, vN; varying vec2 vQ; varying float vAge; uniform float uFade; ${LIGHT}
void main(){
  float edge = 0.86 + 0.13 * vn(vec2(vQ.x * 2.0, vQ.y > 0.0 ? 1.0 : 5.0)) + 0.06 * vn(vec2(vQ.x * 9.0, 3.0));
  if (abs(vQ.y) > edge || vAge > 0.995 || distance(cameraPosition, vW) < 1.6) discard;
  vec3 v = normalize(cameraPosition - vW), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
  float h, side = gl_FrontFacing ? 0.85 : 0.25; vec3 m = meat(vec2(vQ.y * 3.0 + 9.0, vQ.x * 0.55), side, h), b = bent(vW, n, h * 0.8);
  vec3 c = m * (light(vW, b) + light(vW, -b) * 0.3 + 0.06) * 0.72, r = reflect(-v, b);
  c += pow(max(dot(r, normalize(vec3(-0.35, 0.6, 0.75))), 0.0), 18.0) * 0.4 * vec3(1.0, 0.85, 0.65) + uParty * 0.05;
  if (uDisco > 0.01) c = mix(c, mirror(vec2(vQ.x * 5.0, vQ.y * 4.0), n, v) * 0.75, uDisco);
  c *= 0.45 + 0.55 * smoothstep(0.0, 0.25, edge - abs(vQ.y)) + 0.2;
  gl_FragColor = vec4(c * uFade, 1.0);
}`;

/** small pieces that fall */
export const BIT_VERT = /* glsl */ `varying vec3 vW, vN; varying vec2 vQ; varying float vAge; void main(){ vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = p.xyz; vN = mat3(instanceMatrix) * normal; vQ = vec2(uv.x * 3.0 + float(gl_InstanceID) * 1.7, uv.y * 2.0 - 1.0); vAge = 0.5; gl_Position = projectionMatrix * viewMatrix * p; }`;

/** steel, tomato, pepper, cat: colour per vertex, alpha says how much it mirrors */
export const PROP_VERT = /* glsl */ `attribute vec4 aC; varying vec3 vW, vN; varying vec4 vC; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); vW = p.xyz; vN = mat3(modelMatrix) * normal; vC = aC; gl_Position = projectionMatrix * viewMatrix * p; }`;
export const PROP_FRAG = /* glsl */ `
varying vec3 vW, vN; varying vec4 vC; uniform float uFade; ${LIGHT}
void main(){
  vec3 v = normalize(cameraPosition - vW), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
  vec3 r = reflect(-v, n); float f = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  if (vC.a > 1.5) { gl_FragColor = vec4(vC.rgb * uFade, 1.0); return; }
  gl_FragColor = vec4((vC.rgb * light(vW, n) * (1.0 - 0.7 * vC.a) + around(r) * vC.rgb * vC.a * 1.7 + around(r) * (0.06 + 0.5 * f) * (1.0 - vC.a)) * uFade, 1.0);
}`;

/** burners, one row for every part of the spectrum */
export const GRILL_FRAG = /* glsl */ `
varying vec2 vU; uniform float uFade, uBands[24]; ${LIGHT}
void main(){
  vec2 g = vec2(vU.x * 2.0, vU.y * 6.0), i = floor(g), f = fract(g);
  float b = uBands[int(clamp((1.0 - (i.y + 0.5) / 6.0) * 20.0 + i.x * 2.0, 0.0, 23.0))], in_ = smoothstep(0.0, 0.05, min(min(f.x, 1.0 - f.x) * 0.8, min(f.y, 1.0 - f.y)));
  vec2 k = f * vec2(13.0, 14.0); k.x += 0.5 * mod(floor(k.y), 2.0); float cell = length(fract(k) - 0.5), hot = 0.22 + 1.15 * b * uHeat + 0.25 * vn(f * 5.0 + vec2(uTime * 0.7, uTime * 1.9));
  vec3 c = mix(vec3(0.7, 0.05, 0.01), vec3(1.0, 0.42, 0.08), smoothstep(0.2, 0.9, hot)) * hot * 1.7 + vec3(1.0, 0.75, 0.4) * smoothstep(0.85, 1.5, hot);
  c = c * (0.45 + 0.75 * smoothstep(0.2, 0.42, cell)) * uHeat;
  gl_FragColor = vec4(mix(vec3(0.13, 0.12, 0.12), c, in_) * uFade, 1.0);
}`;
export const FLAT_VERT = /* glsl */ `varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vec4 p = modelMatrix * vec4(position, 1.0); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`;

/** Tiles, neon, and the dots of the mirror ball. */
export const WALL_FRAG = /* glsl */ `
varying vec3 vW; uniform sampler2D tSign; uniform float uOpen, uLit, uFade, uShut; ${LIGHT}
vec2 tube(vec2 p, vec4 box, vec4 cut){ vec2 u = (p - box.xy) / box.zw; if (min(u.x, u.y) < 0.0 || max(u.x, u.y) > 1.0) return vec2(0.0); return texture2D(tSign, cut.xy + u * cut.zw).rg; }
float near(vec2 p, vec4 box){ vec2 q = max(abs(p - box.xy - box.zw * 0.5) - box.zw * 0.35, 0.0); return 1.0 / (1.0 + dot(q, q) * 0.35); }
void main(){
  vec2 p = vW.xy, g = p / vec2(1.7, 0.85); g.x += 0.5 * mod(floor(g.y), 2.0);
  vec2 f = fract(g), id = floor(g); float gap = smoothstep(0.0, 0.03, min(f.x, 1.0 - f.x)) * smoothstep(0.0, 0.06, min(f.y, 1.0 - f.y)), tone = 0.85 + 0.3 * hash21(id);
  float edge = smoothstep(0.12, 0.02, min(f.y, 1.0 - f.y)) * gap;
  vec3 tile = mix(vec3(0.16, 0.12, 0.10), mix(vec3(0.78, 0.74, 0.66), vec3(0.06, 0.30, 0.30), step(id.y, 1.0)) * tone, gap);
  vec4 A = vec4(-13.6, 5.7, 9.4, 4.7), B = uShut > 0.5 ? vec4(-12.4, 5.6, 9.0, 4.5) : vec4(8.0, 6.7, 5.4, 2.7);
  float letter = floor((p.x - A.x) / A.z * 5.0), on = step(letter + 0.5, uLit * 5.0) * (0.72 + 0.28 * uKick) * (1.0 - uShut), buzz = step(0.12, hash21(vec2(floor(uTime * 14.0), 4.0))) * 0.6 + 0.4;
  float litAll = clamp(uLit, 0.0, 1.0) * (1.0 - uShut);
  vec3 l = vec3(0.17, 0.15, 0.13) * (1.0 - uNight) + uNeon * 1.5 * near(p, A) * litAll * (0.7 + 0.3 * uKick) + mix(uNeon2, vec3(1.0, 0.04, 0.03) * buzz, uShut) * 0.9 * near(p, B);
  l += GRILL * uHeat * 1.7 / (1.0 + 0.10 * dot(p - vec2(4.8, 5.0), p - vec2(4.8, 5.0)));
  l += vec3(0.07, 0.13, 0.3) * uNight;
  vec3 c = tile * l * (1.0 + 0.7 * edge) * mix(1.0, 0.16, max(uOpen, uDisco));
  vec2 s = tube(p, A, vec4(0.0, 0.5, 1.0, 0.5));
  c += (uNeon * s.g * 1.3 + (uNeon * 0.4 + vec3(1.0)) * s.r * 1.5) * on + vec3(0.09, 0.07, 0.07) * s.r * (1.0 - on) * (1.0 - uShut);
  s = tube(p, B, uShut > 0.5 ? vec4(0.5, 0.0, 0.5, 0.5) : vec4(0.0, 0.0, 0.5, 0.5));
  vec3 k = mix(uNeon2, vec3(1.0, 0.03, 0.02) * buzz, uShut);
  c += k * s.g * 1.3 + (k * 0.5 + 0.8 * mix(1.0, buzz, uShut)) * s.r * 1.4;
  if (uDisco > 0.01) {
    vec3 d = normalize(vec3(p.x, p.y - 5.0, -7.0)); vec2 q = vec2((atan(d.z, d.x) - uTurn) * 8.0, d.y * 11.0), i = floor(q), w = fract(q) - 0.5; vec3 h = hash33(vec3(i, 1.0));
    c += uDisco * step(0.35, h.x) * smoothstep(0.36, 0.2, length(max(abs(w) - 0.12, 0.0)) * 1.8 + 0.1) * (h.y < 0.33 ? uNeon : h.y < 0.66 ? uNeon2 : uParty + 0.25) * (0.35 + 0.75 * uKick);
  }
  gl_FragColor = vec4(c * uFade, 1.0);
}`;
/** the counter: brushed steel over the mirrored world */
export const COUNTER_FRAG = /* glsl */ `
varying vec3 vW; uniform float uFade; ${LIGHT}
void main(){
  float brush = vn(vec2(vW.x * 0.6, vW.z * 60.0)), far = length(vW.xz);
  vec3 c = vec3(0.17, 0.165, 0.17) * (0.8 + 0.4 * brush) * (light(vW, vec3(0, 1, 0)) + 0.1) * smoothstep(26.0, 4.0, far);
  gl_FragColor = vec4(c * uFade, 0.62 + 0.18 * brush + 0.2 * smoothstep(9.0, 20.0, far));
}`;
/** the window between the rain and the shop */
export const WINDOW_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform float uRain, uTime, uAspect; ${HASH}
vec3 drops(vec2 u, float n, float run){
  vec2 g = u * vec2(n * 1.6, n * 0.7); float col = floor(g.x), sp = hash11(col + n) * 0.6 + 0.4; g.y += uTime * sp * run;
  vec2 i = floor(g), f = fract(g) - 0.5; vec3 h = hash33(vec3(i, n));
  vec2 o = f - vec2((h.x - 0.5) * 0.6, (h.y - 0.5) * 0.5) ; o.y *= 1.6 * 0.7 / 1.0; float r = 0.10 + 0.16 * h.z, d = length(o * vec2(1.0, 1.3)) / r;
  float trail = run > 0.01 ? smoothstep(0.05, 0.0, abs(o.x)) * smoothstep(0.0, 0.5, o.y) * 0.35 : 0.0;
  return vec3(o / r * smoothstep(1.0, 0.75, d), smoothstep(1.0, 0.85, d) + trail) * step(0.25, h.y);
}
void main(){
  vec2 u = vUv * vec2(uAspect, 1.0); vec3 a = drops(u, 9.0, 0.5), b = drops(u + 3.1, 22.0, 0.0), c = drops(u + 7.7, 38.0, 0.0), d = a.z > 0.5 ? a : b.z > 0.5 ? b : c;
  vec2 s = d.xy * 0.13 * uRain; float fog = 0.0025 * uRain;
  vec3 x = texture2D(tMap, vUv - s).rgb;
  if (d.z < 0.5) x = (x * 2.0 + texture2D(tMap, vUv + vec2(fog, fog)).rgb + texture2D(tMap, vUv - vec2(fog, -fog)).rgb + texture2D(tMap, vUv + vec2(-fog, -fog)).rgb + texture2D(tMap, vUv + vec2(fog, -fog)).rgb) / 6.0 + vec3(0.006, 0.009, 0.014) * uRain;
  else x = x * (0.75 + 0.5 * smoothstep(-0.6, 0.8, d.y)) + vec3(0.25, 0.3, 0.4) * smoothstep(0.35, 0.1, length(d.xy - vec2(-0.35, 0.45))) * uRain * 0.6;
  gl_FragColor = vec4(x, 1.0);
}`;
