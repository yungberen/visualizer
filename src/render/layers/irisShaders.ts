import { HASH } from '../glsl';

/** Eye space: the eyeball is the unit sphere at 0, looking along +z. The lids are carved out of a face. */
export const IRIS_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tHist, tInner, tWave;
uniform vec2 uRes, uZoomAt;
uniform vec3 uCamPos, uCamX, uCamY, uCamZ, uFg, uAccent, uAccent2, uGaze;
uniform float uTan, uAspect, uZoom, uTime, uOpen, uPupil, uHead, uKick, uBass, uMid, uHigh, uRed, uBeat, uTear, uInside, uCorner, uGlow, uParty, uSkin;
${HASH}
const float ZI = 0.80, RI = 0.50, CR = 0.655, CZ = 0.462;

float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  #define H(o) fract(sin(dot(i + o, vec3(127.1, 311.7, 74.7))) * 43758.5453)
  return mix(mix(mix(H(e.xxx), H(e.yxx), f.x), mix(H(e.xyx), H(e.yyx), f.x), f.y), mix(mix(H(e.xxy), H(e.yxy), f.x), mix(H(e.xyy), H(e.yyy), f.x), f.y), f.z);
}
float fbm(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }

// lid edges: keep in step with lidUpper / lidLower in iris.ts
float upperLid(float x){ float s = clamp(x / 1.02, -1.0, 1.0); return -0.02 + mix(-0.3, 0.6, uOpen) * (1.0 - s * s) * (1.0 + 0.16 * s); }
float lowerLid(float x){ float s = clamp(x / 1.02, -1.0, 1.0); return -0.02 - mix(0.3, 0.38, uOpen) * (1.0 - s * s) * (1.0 - 0.14 * s); }
float slit(vec2 p){ return max(p.y - upperLid(p.x), lowerLid(p.x) - p.y) * 0.8 + max(abs(p.x) - 0.99, 0.0) * 1.2; } // < 0 between the lids

float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float smax(float a, float b, float k){ return -smin(-a, -b, k); }
float skin(vec3 p){
  float up = upperLid(p.x);
  float face = p.z - (0.40 + 0.34 * smoothstep(0.62, 1.35, p.y - p.x * p.x * 0.08) - 0.16 * smoothstep(-0.7, -1.7, p.y) + 0.45 * smoothstep(1.1, 3.2, -p.x) - 0.45 * smoothstep(1.0, 3.2, p.x));
  float d = smin(length(p) - 1.085, face * 0.8, 0.5);
  float w = smoothstep(1.25, 0.5, abs(p.x));
  d += 0.05 * w * exp(-pow((p.y - up - 0.2 - 0.05 * uOpen) / 0.045, 2.0));             // fold of the upper lid
  d += 0.022 * w * exp(-pow((p.y - lowerLid(p.x) + 0.24) / 0.06, 2.0));                  // bag under the eye
  return smax(d, -slit(p.xy), 0.07);
}
vec2 tearDrop(vec3 p){ // a drop that swells on the lower lid, then runs
  if (uTear <= 0.0) return vec2(1e3);
  float run = max(uTear - 0.45, 0.0) / 0.55, y = lowerLid(0.18) - run * run * 2.1, x = 0.18 + 0.06 * sin(run * 5.0) * run;
  float r = 0.10 * smoothstep(0.0, 0.4, uTear);
  float z = 1.09 - 0.55 * smoothstep(-0.4, -1.3, y) - 0.12 * smoothstep(-1.3, -2.4, y);
  vec3 q = p - vec3(x, y, z);
  q.y *= q.y > 0.0 ? 0.55 : 1.0;
  return vec2(length(q) - r, run);
}
float tearTrack(vec3 p){
  float run = max(uTear - 0.45, 0.0) / 0.55, low = lowerLid(0.18), k = (low - p.y) / 2.1;
  float r0 = sqrt(max(k, 0.0));
  return smoothstep(0.045, 0.02, abs(p.x - 0.18 - 0.06 * sin(r0 * 5.0) * r0)) * step(0.0, k) * smoothstep(run * run, run * run - 0.04, k);
}

// what the eye is looking at: a stage across a crowd
vec3 party(vec3 d){
  if (d.z < 0.02) return vec3(0.0);
  vec2 q = d.xy / (d.z + 0.35);
  float crowd = -0.2 + 0.09 * vnoise(vec3(q.x * 16.0, 3.0, 0.0)) + 0.08 * abs(sin(q.x * 31.0 + sin(q.x * 9.0) * 2.0)) * (0.3 + uBass);
  vec3 c = mix(uAccent, uFg, 0.2) * 0.5 * exp(-abs(q.y + 0.1) * 6.0) * (0.5 + uBass);             // haze over their heads
  for (int i = 0; i < 6; i++) { // moving heads
    float f = float(i), x0 = (f - 2.5) * 0.24, an = sin(uBeat * 0.785 + f * 1.3) * 0.7;
    vec2 b = q - vec2(x0, 0.62), dir = vec2(sin(an), -cos(an));
    float along = dot(b, dir), off = abs(b.x * dir.y - b.y * dir.x);
    c += mix(uAccent, uFg, float(i % 2)) * smoothstep(0.03 + along * 0.13, 0.0, off) * step(0.0, along) * exp(-along * 1.1) * (0.9 + 1.4 * uKick);
    c += uFg * smoothstep(0.045, 0.02, length(b)) * 1.6;
  }
  float w = texture(tWave, vec2(clamp(q.x * 0.8 + 0.5, 0.0, 1.0), 0.5)).r;                // the screen behind them shows the wave
  c += uFg * smoothstep(0.02, 0.004, abs(q.y - 0.18 - w * 0.22)) * step(abs(q.x), 0.55) * 1.3;
  return c * smoothstep(crowd, crowd + 0.02, q.y);
}

vec3 iris(vec2 q, vec2 light){
  float r = length(q), u = (r - uPupil) / (RI - uPupil);
  vec2 c = q / max(r, 1e-4);
  float wob = fbm(vec3(c * 3.0, r * 6.0)) - 0.45;
  float f1 = vnoise(vec3(c * 26.0 + wob * 2.2, r * 3.0)), f2 = vnoise(vec3(c * 62.0 + wob * 5.0, r * 5.0 + 9.0));
  float fib = pow(f1 * 0.6 + f2 * 0.4, 1.7) * 1.7;
  float coll = 0.27 + 0.07 * (vnoise(vec3(c * 7.0, 2.0)) - 0.5), ring = exp(-pow((u - coll) / 0.045, 2.0));
  float crypt = smoothstep(0.63, 0.78, vnoise(vec3(c * 9.0, r * 13.0))) * smoothstep(0.2, 0.35, u) * smoothstep(0.8, 0.6, u);
  vec3 col = mix(uAccent * 0.10, uAccent * 0.95, fib);
  col = mix(col, mix(uAccent2, uFg, 0.25) * (0.35 + fib), smoothstep(coll + 0.05, coll - 0.09, u) * 0.75);
  col += mix(uAccent2, uFg, 0.4) * ring * (0.3 + fib) * 0.7;
  col *= 1.0 - crypt * 0.75;
  // the last seconds of the song travel from the pupil to the rim, bass at the bottom, treble on top
  float an = abs(atan(c.x, -c.y)) / 3.14159;
  float h = texture(tHist, vec2(an * 0.92 + 0.02, uHead - clamp(u, 0.0, 1.0) * 0.96)).r;
  col += mix(uAccent, uFg, 0.35 * h) * h * h * (0.35 + fib * 1.5) * 1.9 * (1.0 - u * 0.45);
  col *= 0.75 + 0.9 * max(dot(q, -light) * 1.7, 0.0) + 0.25 * uKick;                     // the cornea gathers light on the far side
  col *= smoothstep(1.0, 0.80, u) * 0.93 + 0.07;
  col *= smoothstep(-0.02, 0.07, u);
  return col * uGlow * 0.85;
}

vec3 eyeball(vec3 ro, vec3 rd, vec3 gx, vec3 gy, vec3 gz, float t, vec3 p, vec3 L){
  // into the frame of the gaze
  vec3 o = vec3(dot(ro, gx), dot(ro, gy), dot(ro, gz)), d = vec3(dot(rd, gx), dot(rd, gy), dot(rd, gz)), l = vec3(dot(L, gx), dot(L, gy), dot(L, gz));
  float lid = -slit(p.xy), shade = smoothstep(-0.02, 0.34, lid) * smoothstep(-0.05, 0.42, upperLid(p.x) - p.y);
  vec3 col, n;
  vec3 oc = o - vec3(0.0, 0.0, CZ);
  float b = dot(oc, d), h = b * b - dot(oc, oc) + CR * CR, tc = h > 0.0 ? -b - sqrt(h) : 1e3;
  vec3 pc = o + d * tc;
  float limb = length(pc.xy);
  bool cornea = tc < 1e2 && pc.z > 0.0 && dot(pc, pc) > 1.0;
  vec3 ps = o + d * t;
  float rs = length(ps.xy);
  // white of the eye
  vec3 q = normalize(ps);
  n = q;
  col = vec3(0.0);
  if (!cornea || limb > 0.45) { // nothing of it shows through the iris
  float v1 = 1.0 - abs(2.0 * fbm(vec3(q.xy * 3.4 + 3.0, q.z * 3.0)) - 0.93) * 9.0, v2 = 1.0 - abs(2.0 * fbm(vec3(q.xy * 8.0 + 9.0, 1.0)) - 0.93) * 7.0;
  float vein = (max(v1, 0.0) + 0.6 * max(v2, 0.0)) * smoothstep(0.55, 0.95, rs) * (0.25 + uRed);
  vec3 white = mix(uFg, vec3(0.9, 0.88, 0.86), 0.5) * (0.30 + 0.95 * max(dot(q, l) * 0.6 + 0.4, 0.0));
  white = mix(white, uAccent * 0.35, clamp(vein, 0.0, 0.85));
  white = mix(white, uAccent * 0.4, uRed * smoothstep(0.6, 1.0, rs) * 0.5);
  col = white * mix(vec3(1.0), vec3(0.05), smoothstep(0.62, 0.50, rs));
  }
  if (cornea) {
    vec3 nc = (pc - vec3(0.0, 0.0, CZ)) / CR, rf = refract(d, nc, 1.0 / 1.336);
    float ti = (ZI - 0.05 * smoothstep(0.5, 0.0, limb) - pc.z) / min(rf.z, -1e-3);
    vec3 pi_ = pc + rf * ti;
    float ri = length(pi_.xy);
    vec3 in_ = iris(pi_.xy, l.xy);
    if (ri < uPupil * 1.12) {
      vec3 deep = vec3(0.0);
      if (uInside > 0.001) { vec2 iu = pi_.xy / uPupil * uCorner; vec2 far = max(abs(iu) - vec2(uAspect, 1.0), 0.0); deep = texture(tInner, vec2(iu.x / uAspect, iu.y) * 0.5 + 0.5).rgb * uInside * exp(-9.0 * (far.x + far.y)); }
      in_ = mix(deep, in_, smoothstep(uPupil * 0.97, uPupil * 1.05, ri));
    }
    col = mix(in_, col, smoothstep(0.455, 0.53, limb));
    n = normalize(mix(nc, q, smoothstep(0.42, 0.56, limb)));
  }
  col *= 0.12 + 0.88 * shade;
  // wet: the party, a soft window, and the shine along the lower lid
  vec3 nw = n.x * gx + n.y * gy + n.z * gz, rr = reflect(rd, nw);
  float fr = 0.10 + 0.9 * pow(1.0 - max(dot(-rd, nw), 0.0), 5.0), inside = 1.0 - smoothstep(0.0, 0.25, uInside);
  if (inside > 0.01) col += party(rr) * (0.16 + fr) * uParty * inside * (0.3 + 0.7 * shade);
  float wd = dot(rr, normalize(L + vec3(0.1, 0.25, 0.1))), win = smoothstep(0.915, 0.93, wd) * smoothstep(0.972, 0.957, wd) * (cornea ? smoothstep(0.52, 0.40, limb) : 0.0);
  col += uFg * win * 0.9 * inside * smoothstep(0.0, 0.1, lid);
  float pool = exp(-pow((p.y - lowerLid(p.x) - 0.045 - uTear * 0.03) / (0.018 + uTear * 0.02), 2.0));
  col += uFg * pool * (0.16 + 0.6 * pow(max(dot(rr, L), 0.0), 4.0));
  return col;
}

vec3 render(vec2 uv){
  vec3 rd = normalize(uCamZ + (uv.x * uCamX + uv.y * uCamY) * uTan), ro = uCamPos;
  vec3 gz = normalize(uGaze), gx = normalize(cross(vec3(0.0, 1.0, 0.0), gz)), gy = cross(gz, gx);
  vec3 L = normalize(vec3(-0.55, 0.62, 0.75)), R = normalize(vec3(0.95, -0.1, 0.12));
  float b = dot(ro, rd), h = b * b - dot(ro, ro) + 1.0, te = h > 0.0 ? -b - sqrt(h) : 1e3;
  float t = max(length(ro) - 2.6, 0.0), d = 1.0;
  bool hit = false;
  // seen from the front, a ray that lands well inside the slit cannot touch a lid
  bool clear = te < 1e2 && rd.z < -0.9 && slit(ro.xy + rd.xy * te) < -0.14;
  for (int i = 0; i < 56 && !clear; i++) {
    d = skin(ro + rd * t);
    if (d < 0.0012 * t) { hit = true; break; }
    t += d * 0.9;
    if (t > te || t > 14.0) break;
  }
  vec3 col = vec3(0.0);
  if (hit && t < te) {
    vec3 p = ro + rd * t;
    vec2 e = vec2(0.004, 0.0);
    vec3 n = normalize(vec3(skin(p + e.xyy) - skin(p - e.xyy), skin(p + e.yxy) - skin(p - e.yxy), skin(p + e.yyx) - skin(p - e.yyx)));
    float s = slit(p.xy), near = exp(-max(s, 0.0) * 7.0);
    // pores and fine creases that run along the lids
    vec3 g = vec3(p.x * 11.0, (p.y - upperLid(p.x)) * 46.0, p.z * 9.0);
    float k0 = fbm(g) + 0.7 * vnoise(p * 70.0), k1 = fbm(g + vec3(0.09, 0.0, 0.0)) + 0.7 * vnoise(p * 70.0 + vec3(0.4, 0.0, 0.0)), k2 = fbm(g + vec3(0.0, 0.3, 0.0)) + 0.7 * vnoise(p * 70.0 + vec3(0.0, 0.4, 0.0));
    float wet = uTear > 0.45 ? tearTrack(p) : 0.0;
    n = normalize(n - vec3(k1 - k0, k2 - k0, 0.0) * 0.38 * (1.0 - 0.8 * wet));
    float ao = clamp(skin(p + n * 0.16) / 0.16, 0.0, 1.0), dif = max(dot(n, L), 0.0), rim = pow(max(dot(n, R), 0.0), 2.0);
    vec3 hv = normalize(L - rd), hr = normalize(R - rd);
    float sp = pow(max(dot(n, hv), 0.0), 26.0), sr = pow(max(dot(n, hr), 0.0), 18.0);
    vec3 tone = mix(uFg, vec3(1.0), 0.2) * uSkin;
    col = tone * (0.05 + 0.75 * dif) * ao + uFg * sp * 0.32 * ao + uAccent * (rim * 0.22 + sr * 0.55) * (0.6 + uBass * 0.8) * ao;
    col *= smoothstep(3.1, 1.0, length(p.xy * vec2(0.85, 1.0)));                             // the rest of the face is night
    float margin = smoothstep(0.035, 0.0, s);
    col += wet * (uFg * pow(max(dot(n, hv), 0.0), 60.0) * 0.8 + uAccent * 0.05 + party(reflect(rd, n)) * 0.25);
    col += (uAccent * 0.10 + uFg * 0.30 * sp) * margin;                                    // wet pink edge
    col += uAccent * near * (0.05 + 0.35 * uKick * uGlow + uRed * 0.25) * ao;              // the iris lights its own lids
  } else if (te < 1e2) {
    vec3 p = ro + rd * te;
    col = eyeball(ro, rd, gx, gy, gz, te, p, L);
    t = te;
  }
  if (uTear > 0.0) {
    float tt = max(length(ro) - 2.6, 0.0);
    for (int i = 0; i < 30; i++) { float dd = tearDrop(ro + rd * tt).x; if (dd < 0.002) break; tt += dd * 0.8; if (tt > t) break; }
    if (tt < t) {
      vec3 p = ro + rd * tt; vec2 e = vec2(0.003, 0.0);
      vec3 n = normalize(vec3(tearDrop(p + e.xyy).x - tearDrop(p - e.xyy).x, tearDrop(p + e.yxy).x - tearDrop(p - e.yxy).x, tearDrop(p + e.yyx).x - tearDrop(p - e.yyx).x));
      vec3 rr = reflect(rd, n);
      float fr = pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
      col = col * 0.55 + party(rr) * 0.8 + uFg * pow(max(dot(rr, L), 0.0), 40.0) * 2.5 + mix(uAccent, uFg, 0.4) * fr * 0.7 + uAccent * smoothstep(0.2, -0.9, dot(n, L)) * 0.7;
    }
  }
  return col;
}

void main(){
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0) * uZoom + uZoomAt;
  gl_FragColor = vec4(max(render(uv), 0.0), 1.0);
}`;

/** A wall of eyes out of one: every cell plays the same eye, later the farther it sits from the middle. */
export const ARGUS_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tReel;
uniform float uAspect, uWide, uNewest, uTurn;
uniform vec2 uTiles;
${HASH}
void main(){
  vec2 p = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0);
  float c = cos(uTurn), s = sin(uTurn);
  p = mat2(c, s, -s, c) * p * uWide;
  // bricks as large as the frontal picture cropped to the eye: 2.5 wide, 1.44 high
  vec2 size = vec2(2.5, 1.44), g = p / size + 0.5;
  float row = floor(g.y);
  g.x += 0.5 * mod(row, 2.0);
  vec2 id = vec2(floor(g.x), row), f = fract(g) - 0.5;
  vec2 at = (id - vec2(0.5 * mod(row, 2.0), 0.0)) * size;
  if (hash21(id + 3.7) > 0.5 && row != 0.0) f.x = -f.x;
  float late = min(floor(length(at) * 1.35 + hash21(id) * 1.5 * step(0.1, length(at))), uTiles.x * uTiles.y - 2.0);
  float tile = mod(uNewest - late, uTiles.x * uTiles.y);
  vec2 q = clamp(f * size / vec2(4.0 / 3.0, 1.0) * 0.5 + 0.5, 0.004, 0.996);
  vec2 uv = (vec2(mod(tile, uTiles.x), floor(tile / uTiles.x)) + q) / uTiles;
  vec2 m = smoothstep(vec2(0.5), vec2(0.40, 0.42), abs(f));
  gl_FragColor = vec4(texture(tReel, uv).rgb * m.x * m.y, 1.0);
}`;

export const LASH_VERT = /* glsl */ `
attribute float aBand;
varying vec3 vN, vV; varying float vU, vB;
void main(){
  vec4 w = instanceMatrix * vec4(position, 1.0);
  vN = normalize(mat3(instanceMatrix) * normal); vV = normalize(cameraPosition - w.xyz); vU = position.y; vB = aBand;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
export const LASH_FRAG = /* glsl */ `
varying vec3 vN, vV; varying float vU, vB;
uniform vec3 uFg, uAccent;
void main(){
  vec3 n = normalize(vN), h = normalize(normalize(vec3(-0.55, 0.62, 0.75)) + vV);
  float s = pow(max(dot(n, h), 0.0), 24.0), r = pow(1.0 - max(dot(n, vV), 0.0), 2.0);
  // each lash is a band: it glows from the root when its band sounds
  gl_FragColor = vec4(uFg * (0.006 + s * 0.35) + uAccent * (r * 0.08 + vB * vB * 1.3 * smoothstep(1.1, 0.0, vU)), 1.0);
}`;
