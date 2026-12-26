/** fine history: the groove walls. coarse history: the whole side of the record. */
export const FINE_N = 2048;
export const FINE_HZ = 240;
export const COARSE_N = 4096;
export const COARSE_HZ = 20;
/** 33 1/3 rpm */
export const REV = 1.8;
export const SPEED = 4.2;
export const SPARKS = 24;
export const DISC = { outer: 9.6, inner: 3.7, pitch: 0.16 };

const HEAD = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tHist;
uniform vec3 uCamPos, uCamX, uCamY, uCamZ, uFg, uAccent;
uniform vec2 uRes;
uniform float uTan, uTime, uFrac, uBass, uKick, uHigh, uDrop, uHeat, uOpacity;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec4 hist(float x, int n){
  float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f);
  return mix(texelFetch(tHist, ivec2(clamp(int(i), 0, n), 0), 0), texelFetch(tHist, ivec2(clamp(int(i) + 1, 0, n), 0), 0), f);
}
void ray(out vec3 ro, out vec3 rd){
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0) * uTan;
  ro = uCamPos; rd = normalize(uCamX * uv.x + uCamY * uv.y - uCamZ);
}`;

/**
 * Inside the groove. The cutter sits at the origin and moves +z; behind it (z < 0) the song is already cut.
 * tHist: x = age, (left, right, loudness, treble). Neighbouring grooves are earlier turns of the same song.
 */
export const GROOVE_FRAG = /* glsl */ `${HEAD}
uniform float uTip; // sideways push of the cutter right now
uniform vec4 uSpark[${SPARKS}]; // screen xy now, screen xy a moment ago
uniform float uSparkI[${SPARKS}];
const float PITCH = 2.5;
const float DEPTH = 1.15;

float gAge; vec4 gH; float gSide;
float ground(vec2 p){
  float k = max(floor(p.x / PITCH + 0.5), 0.0);
  float lx = p.x - k * PITCH;
  gAge = k * ${REV.toFixed(2)} - p.y / ${SPEED.toFixed(2)};
  gH = vec4(0.0);
  if (gAge < 0.0) return 0.0;                     // not cut yet: mirror-flat lacquer
  gH = hist(mod(gAge, ${((FINE_N - 260) / FINE_HZ).toFixed(3)}) * ${FINE_HZ.toFixed(1)} + uFrac, ${FINE_N - 1});
  // 45/45 stereo: the left wall carries the left channel, the right wall the right one
  gSide = smoothstep(-0.12, 0.12, lx);
  float wall = mix(-gH.x, gH.y, gSide);
  float w = 0.72 + gH.z * 0.22 + wall * 0.42;
  float v = 1.0 - abs(lx) / max(w, 0.2);
  float y = -DEPTH * smoothstep(-0.02, 0.1, v) * clamp(v + 0.08, 0.0, 0.86);
  y += 0.07 * exp(-pow((abs(lx) - w - 0.06) * 13.0, 2.0));  // burr thrown up by the cutter
  y += gH.w * 0.035 * sin(gAge * 95.0) * smoothstep(0.0, 0.3, v);
  return y;
}
float sdSeg(vec3 p, vec3 a, vec3 b, float ra, float rb){
  vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}
float gem(vec3 p){
  p -= vec3(uTip, -DEPTH + 0.12, 0.05);
  float a = atan(p.x, p.z), n = 6.28318 / 8.0;
  a = mod(a + n * 0.5, n) - n * 0.5;
  float r = length(p.xz) * cos(a);
  return max(r - 0.02 - max(p.y, 0.0) * 0.52, max(p.y - 2.1, -p.y)) * 0.8;
}
float shank(vec3 p){
  p.x -= uTip * 0.8;
  float d = sdSeg(p, vec3(0.0, 1.0, 0.05), vec3(0.0, 1.7, 0.1), 0.98, 1.0);
  d = max(d, 0.95 - p.y);
  return min(d, sdSeg(p, vec3(0.0, 2.0, 0.2), vec3(0.0, 6.5, 15.0), 0.62, 1.3));
}
vec2 map(vec3 p){
  float g = (p.y - ground(p.xz)) * (p.y > 0.25 ? 0.85 : 0.5);
  vec2 r = vec2(g, 0.0);
  float d = gem(p); if (d < r.x) r = vec2(d, 1.0);
  d = shank(p); if (d < r.x) r = vec2(d, 2.0);
  return r;
}
vec3 normal(vec3 p, float e){
  vec2 k = vec2(1.0, -1.0);
  return normalize(k.xyy * map(p + k.xyy * e).x + k.yyx * map(p + k.yyx * e).x + k.yxy * map(p + k.yxy * e).x + k.xxx * map(p + k.xxx * e).x);
}
vec3 heat(float h){ return uAccent * h * 1.5 + mix(uAccent, vec3(1.0), 0.75) * h * h * h * 1.8; }
vec3 sky(vec3 d){
  float strip = smoothstep(0.10, 0.02, abs(d.x + 0.25)) * smoothstep(0.1, 0.5, d.y);
  float strip2 = smoothstep(0.05, 0.01, abs(d.x - 0.5)) * smoothstep(0.1, 0.5, d.y);
  float hor = exp(-abs(d.y) * 14.0);
  return uFg * (0.015 + 0.10 * smoothstep(-0.1, 0.9, d.y) + strip * 0.8 + strip2 * 0.5) + mix(uAccent, uFg, 0.3) * hor * (0.10 + 0.3 * uBass) * smoothstep(-0.4, 1.0, d.z);
}
float seg2(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0)); }

void main(){
  vec3 ro, rd; ray(ro, rd);
  float t = 0.02, id = -1.0; vec3 tip = vec3(uTip, -0.75, -0.05), glow = vec3(0.0);
  if (ro.y > 7.0 && rd.y < 0.0) t = (ro.y - 7.0) / -rd.y;
  for (int i = 0; i < 110; i++){
    vec3 p = ro + rd * t; vec2 m = map(p);
    if (m.x < 0.0008 + 0.001 * t){ id = m.y; break; }
    if (t > 60.0 || (rd.y > 0.0 && p.y > 8.0)) break;
    t += m.x;
  }
  vec3 col = sky(rd) * vec3(0.5);
  float far = id < 0.0 ? 60.0 : t;
  if (id >= 0.0){
    vec3 p = ro + rd * t, n = normal(p, 0.002 + 0.0012 * t);
    vec3 rf = reflect(rd, n), L = tip - p; float ld = dot(L, L); L /= sqrt(ld);
    float fr = 0.06 + 0.94 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
    vec3 lamp = heat(uHeat) * (0.6 + uKick * 0.8);
    if (id < 0.5){
      float y = ground(p.xz); float age = gAge; vec4 h = gH;
      float cut = smoothstep(-0.03, -0.25, y);
      col = sky(rf) * (fr * 1.6 + 0.28) + lamp * (max(dot(n, L), 0.0) * 0.55 + pow(max(dot(rf, L), 0.0), 24.0) * 1.6) / (0.5 + ld * 0.16);
      // fresh lacquer is white hot and cools on its way to the camera; loud passages hold their heat
      float cool = age < 0.0 ? 0.0 : exp(-age * (1.5 - 1.0 * h.z)) * (0.35 + 0.9 * h.z) * uHeat;
      if (p.x > PITCH * 0.5) cool = h.z * h.z * 0.42 * exp(-age * 0.12);
      col += heat(cool) * cut * (0.5 + 0.5 * smoothstep(-1.0, -0.3, y));
      col += mix(uAccent, uFg, gSide) * smoothstep(0.2, 0.8, abs(mix(h.x, h.y, gSide))) * cut * 0.4 * exp(-max(age, 0.0) * 0.2); // the wave crest itself
      // diffraction on the walls: the rainbow a record shows under a lamp
      float df = dot(normalize(L - rd), vec3(0.0, 0.0, 1.0)) * 9.0 + p.x;
      col += (0.5 + 0.5 * cos(6.283 * (df + vec3(0.0, 0.33, 0.67)))) * cut * 0.05 * (0.4 + uHigh) * fr * 6.0;
    } else if (id < 1.5){
      vec3 rr = refract(rd, n, 0.42);
      float fac = pow(abs(dot(rr, normalize(vec3(0.3, -0.8, 0.5)))), 6.0) + pow(abs(rf.x), 14.0);
      // light trapped inside the stone: fold the refracted ray a few times, every fold is a facet
      vec3 g = rr; float in2 = 0.0;
      for (int j = 0; j < 4; j++){ g = abs(g) - vec3(0.34, 0.21, 0.27); g.xy = mat2(0.76, 0.65, -0.65, 0.76) * g.xy; g.yz = mat2(0.62, 0.785, -0.785, 0.62) * g.yz; in2 += smoothstep(0.05, 0.0, abs(g.x + 0.12 * p.y)) * (0.6 - 0.1 * float(j)); }
      col = sky(rf) * 1.6 + (uFg * 0.5 + heat(uHeat) * 0.4) * in2 + uFg * fac * 0.25 + heat(uHeat) * (0.03 + 1.1 * exp(-(p.y + 1.0) * 2.2)) * (0.4 + fac);
    } else {
      col = sky(rf) * 0.9 + uFg * 0.02 + lamp * max(dot(n, L), 0.0) / (0.6 + ld * 0.4);
    }
    col *= exp(-t * 0.03);
  }
  // bloom of the cut itself, only when nothing stands in front of it
  vec3 toT = tip - ro; float along = dot(toT, rd);
  float off = length(toT - rd * along);
  col += heat(uHeat) * 0.05 / (0.04 + off * off * 1.6) * smoothstep(-1.5, 0.0, far - along);
  float asp = uRes.x / uRes.y; vec2 s = vUv * vec2(asp, 1.0);
  for (int i = 0; i < ${SPARKS}; i++){
    if (uSparkI[i] < 0.01) continue;
    float d = seg2(s, uSpark[i].xy * vec2(asp, 1.0), uSpark[i].zw * vec2(asp, 1.0));
    col += mix(uAccent, vec3(1.0), uSparkI[i] * 0.7) * uSparkI[i] * (0.0000045 / (d * d + 0.0000035));
  }
  gl_FragColor = vec4(col * uOpacity, 1.0);
}`;

/** The whole side: one spiral, every point coloured by what the song did at that moment. tHist: (bass, mid, high, level). */
export const DISC_FRAG = /* glsl */ `${HEAD}
uniform sampler2D tLabel;
uniform float uShock; // 0..1 wave running outward that stands the song up
uniform float uCut, uTurns, uRise; // radius of the cutter, turns cut on this side, height of the relief
const float OUT = ${DISC.outer.toFixed(2)};
const float PITCH = ${DISC.pitch.toFixed(4)};
const float INNER = ${DISC.inner.toFixed(2)};
const float SIDE_TURNS = ${((DISC.outer - DISC.inner) / DISC.pitch).toFixed(3)};
const float REVS = ${(REV * COARSE_HZ).toFixed(1)};
const int COARSE_LAST = ${COARSE_N - 1};
float seg3(vec3 p, vec3 a, vec3 b){ vec3 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
vec3 heat(float h){ return uAccent * h * 1.5 + mix(uAccent, vec3(1.0), 0.75) * h * h * h * 1.8; }
// turns since a point was cut; ahead of the cutter lies the previous side, still waiting to be overwritten
float turnsAt(vec2 q, out float x){
  float r = length(q), a = fract(-atan(q.y, q.x) / 6.28318);
  x = (r - uCut) / PITCH - a;
  float k = floor(x + 0.5), tn = k + a;
  x -= k;
  return tn >= 0.0 ? tn : tn + SIDE_TURNS;
}
vec4 songAt(float turns){ return hist(turns * REVS + uFrac, COARSE_LAST); }
float relief(vec2 q){
  float r = length(q);
  if (r > OUT || r < INNER) return 0.0;
  float x; float tn = turnsAt(q, x); vec4 s = songAt(tn);
  float ghost = tn > uTurns ? 0.6 : 1.0;
  float y = (s.x * s.x * 0.85 + s.z * s.z * s.z * 0.15) * uRise * ghost * smoothstep(0.5, 0.28, abs(x)) * (1.0 + 0.6 * uKick * exp(-tn * 0.25));
  float front = mix(INNER - 1.0, OUT + 1.5, uShock) - r;
  y = y * smoothstep(-0.2, 0.8, front) + (1.0 - uShock) * 0.7 * exp(-front * front * 3.0) * smoothstep(0.5, 0.28, abs(x));
  return y * smoothstep(0.0, 0.06, tn);
}
float arm(vec3 p){
  vec3 head = vec3(uCut, 0.35, 0.0), piv = vec3(12.5, 1.1, 9.5);
  float d = seg3(p, head + vec3(0.12, 0.12, 0.7), piv) - 0.13;
  vec3 q = p - head - vec3(0.05, 0.05, 0.35); d = min(d, length(max(abs(q) - vec3(0.2, 0.1, 0.5), 0.0)) - 0.05);
  d = min(d, length(vec2(length(p.xz - piv.xz) - 0.0, 0.0)) - 0.55 + max(p.y - 1.5, 0.0) * 9.0);
  return d;
}
void main(){
  vec3 ro, rd; ray(ro, rd);
  vec3 col = uFg * 0.012 + uAccent * 0.05 * exp(-abs(rd.y) * 7.0) * (0.4 + uBass);
  vec2 sg = floor(vec2(atan(rd.x, rd.z), rd.y) * 160.0);
  col += uFg * step(0.9965, hash(sg)) * step(0.0, rd.y) * 0.5 * (0.3 + uHigh);
  // the song stands up from the lacquer: march the relief between its top and the plate
  float t = 1e5; vec3 p = ro;
  if (rd.y < 0.0){
    t = max((ro.y - 2.6) / -rd.y, 0.0);
    for (int i = 0; i < 80; i++){ p = ro + rd * t; float d = (p.y - relief(p.xz)) * 0.45; if (d < 0.002 * t || t > 60.0) break; t += d; }
  }
  float r = length(p.xz), a = fract(-atan(p.z, p.x) / 6.28318), hgt = relief(p.xz);
  vec3 tip = vec3(uCut, 0.05, 0.0);
  if (rd.y < 0.0 && r < OUT + 0.35){
    vec3 h = normalize(normalize(vec3(-6.0, 9.0, -4.0) - p) - rd);
    vec3 tang = vec3(-p.z, 0.0, p.x) / r;
    float an = pow(max(1.0 - pow(dot(h, tang), 2.0), 0.0), 60.0) * 0.5 + pow(max(1.0 - pow(dot(normalize(normalize(vec3(9.0, 7.0, 6.0) - p) - rd), tang), 2.0), 0.0), 40.0) * 0.2; // bow-tie sheen
    col = uFg * 0.01;
    if (r < OUT && r > INNER){
      float x; float turns = turnsAt(p.xz, x), w = fwidth(length(p.xz)) / PITCH;
      vec4 s = songAt(turns);
      float ghost = turns > uTurns ? 0.65 : 1.0;
      float line = mix(smoothstep(0.5, 0.15, abs(x)), 0.6, smoothstep(0.3, 1.0, w));
      vec3 s3 = s.xyz * s.xyz * s.xyz;
      vec3 ink = uAccent * s.x * s.x * 0.8 + mix(uAccent, uFg, 0.5) * s3.y * 0.18 + uFg * s3.z * 0.3;
      float fresh = exp(-turns * 5.0), top = smoothstep(0.05, 0.9, hgt);
      col += ink * ghost * line * (0.22 + 1.7 * top + 0.4 * uDrop + 0.35 * uKick * exp(-turns * 0.4)) + heat(fresh * uHeat) * line * 0.5;
      float fr = mix(INNER - 1.0, OUT + 1.5, uShock) - r;
      col += mix(uAccent, uFg, 0.4) * (1.0 - uShock) * exp(-fr * fr * 5.0) * line * 0.9;
      vec3 rb = 0.5 + 0.5 * cos(6.283 * (dot(h, tang) * 7.0 + r * 0.25 + vec3(0.0, 0.33, 0.67)));
      col += an * (uFg * 0.5 + rb * 0.45) * (0.35 + 0.65 * line) * (1.0 - 0.7 * top);
    } else if (r > INNER - 0.4) col += an * uFg * 0.35;
    if (r < 3.3){ // label: spins with the record
      float sp = -uTime * 6.28318 / ${REV.toFixed(2)}; vec2 q = mat2(cos(sp), -sin(sp), sin(sp), cos(sp)) * p.xz / 3.3;
      vec4 lb = texture(tLabel, vec2(q.x, -q.y) * 0.5 + 0.5);
      col = mix(uAccent * 0.5, vec3(0.0), lb.r) * (0.75 + 0.5 * uKick) + an * uFg * 0.08;
      if (r < 0.16) col = vec3(0.0);
    }
    col *= smoothstep(OUT + 0.35, OUT + 0.3, r);
    col += uFg * 0.25 * smoothstep(0.06, 0.0, abs(r - OUT - 0.27));
  }
  // light thrown up by the cutter
  vec3 toT = tip - ro; float along = dot(toT, rd), off = length(toT - rd * along);
  float ta = 0.5; bool hit = false;
  for (int i = 0; i < 48; i++){ float d = arm(ro + rd * ta); if (d < 0.004 * ta){ hit = true; break; } ta += d; if (ta > min(t, 60.0)) break; }
  if (hit && ta < t){
    vec3 q = ro + rd * ta; vec2 e = vec2(0.01, 0.0);
    vec3 n = normalize(vec3(arm(q + e.xyy) - arm(q - e.xyy), arm(q + e.yxy) - arm(q - e.yxy), arm(q + e.yyx) - arm(q - e.yyx)));
    vec3 rf = reflect(rd, n);
    col = uFg * (0.02 + 0.7 * smoothstep(0.75, 0.95, rf.y) + 0.25 * smoothstep(0.1, 0.0, abs(rf.x + 0.3))) + heat(uHeat) * 0.5 / (0.4 + dot(q - tip, q - tip));
  }
  col += heat(uHeat) * 0.035 / (0.02 + off * off);
  gl_FragColor = vec4(col * uOpacity, 1.0);
}`;
