import { TIERS } from '../../jello/sim';
import { HASH } from '../glsl';

const N = TIERS.length;

export const JELLO_FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec3 uCamPos, uCamX, uCamY, uCamZ, uSun, uInks[5];
uniform float uTan, uAspect, uTime, uKick, uHigh, uNight, uSwim, uTop, uInside;
uniform vec4 uFoot[${N}];  // x, z of the foot, its height, height of the tier now
uniform vec4 uHead[${N}];  // x, z of the top, twist at the foot, twist at the top
uniform vec2 uWide[${N}];  // radius now, how much it bulges
uniform vec3 uLeap;        // fish in the air: how far out, how high, nose up; y = 0: none
uniform vec4 uCherry;      // place, stem lean
${HASH}
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float box2(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }

/** into the resting frame of tier i: y runs 0..1 inside it */
vec3 local(vec3 p, int i){
  float t = (p.y - uFoot[i].z) / uFoot[i].w, k = clamp(t, -0.2, 1.2);
  p.xz -= mix(uFoot[i].xy, uHead[i].xy, k * k * (3.0 - 2.0 * k));
  p.xz *= rot(mix(uHead[i].z, uHead[i].w, k));
  return vec3(p.x, t, p.z);
}
/** a different mould for every tier */
float tier(vec3 p, int i){
  vec3 q = local(p, i); float H = uFoot[i].w, R = uWide[i].x, r = length(q.xz), a = atan(q.z, q.x), t = clamp(q.y, 0.0, 1.0);
  float f = i == 0 ? abs(sin(a * 9.0)) * 0.13 : i == 1 ? 0.06 * sin(a * 16.0 + t * 5.0) : i == 2 ? abs(sin(a * 6.0)) * 0.15 : i == 3 ? 0.05 * cos(a * 14.0) : 0.12 * pow(abs(cos(a * 2.5)), 0.7);
  float w = R * (1.03 - 0.17 * t * t) + uWide[i].y * 4.0 * t * (1.0 - t) + f * R * (0.35 + 0.65 * (1.0 - t * t)) - 0.08;
  w += 0.012 * uHigh * sin(t * 40.0 - uTime * 30.0);
  return box2(vec2(r - w * 0.5, (q.y - 0.5) * H), vec2(w * 0.5, H * 0.5), min(0.2, H * 0.3));
}
int gI;
float jelly(vec3 p){
  float d = 1e3; gI = 0;
  for (int i = 0; i < ${N}; i++) {
    float lo = uFoot[i].z, hi = lo + uFoot[i].w, far = max(lo - p.y, p.y - hi);
    if (far > d || far > 0.7) { d = min(d, max(far, 0.35)); continue; }
    float e = tier(p, i); if (e < d) { d = e; gI = i; }
  }
  return d;
}
float cherry(vec3 p, out float stem){
  vec3 q = p - uCherry.xyz; float r = length(q);
  vec3 s = q - vec3(uCherry.w * q.y * q.y * 0.9 + 0.1 * q.y, 0.0, 0.0);
  stem = max(length(s.xz) - 0.018 - 0.02 * smoothstep(0.7, 0.8, q.y), max(-q.y, q.y - 0.8));
  return length(q + vec3(0.0, 0.05 * exp(-dot(q.xz, q.xz) * 60.0) * step(0.0, q.y), 0.0)) - 0.235;
}
float stand(vec3 p){
  float r = length(p.xz), a = atan(p.z, p.x);
  float lip = 2.35 + 0.06 * cos(a * 24.0);
  float plate = box2(vec2(r - lip * 0.5, p.y + 0.09 - 0.05 * smoothstep(1.8, 2.4, r)), vec2(lip * 0.5, 0.055), 0.05);
  float foot = max(r - 0.16 - 0.85 * pow(clamp((-p.y - 0.75) / 0.62, 0.0, 1.0), 2.0) - 0.5 * pow(clamp((p.y + 0.45) / 0.4, 0.0, 1.0), 2.0) - 0.09 * exp(-pow((p.y + 0.72) * 9.0, 2.0)), max(p.y + 0.1, -p.y - 1.4));
  return min(plate, foot * 0.7);
}
const float TABLE = -1.4;

float fishBody(inout vec3 q, float id){
  const float sz = 0.36; q /= sz;
  float wag = sin(uTime * 9.0 + id * 1.7 - q.x * 2.5) * (0.12 - 0.22 * min(q.x, 0.0)); q.z += wag * step(q.x, 0.3) * 0.6;
  float body = length(q * vec3(0.95, 1.65, 2.6)) - 0.72;
  float tail = max(max(abs(q.z) - 0.03, abs(q.y) - 0.1 - 0.7 * clamp(-q.x - 0.65, 0.0, 1.0)), max(q.x + 0.6, -q.x - 1.35 - 0.2 * abs(q.y)));
  float fin = max(max(abs(q.z) - 0.025, abs(q.x + 0.1) - 0.32 + 0.3 * q.y), max(-q.y, q.y - 0.72));
  return min(min(body * 0.4, tail * 0.8), fin * 0.8) * sz;
}
/** goldfish going round inside the lowest tier */
float fish(vec3 p, out vec3 q){
  const int i = 0; const float n = 4.0; vec3 l = local(p, i);
  float a = atan(l.z, l.x) - uSwim, sec = 6.2832 / n, id = floor(a / sec); a = mod(a, sec) - sec * 0.5;
  float r = length(l.xz), R = uWide[i].x * (0.6 + 0.12 * sin(id * 2.3 + uTime));
  q = vec3(a * R, (l.y - 0.48 - 0.12 * sin(uTime * 1.4 + id * 2.0)) * uFoot[i].w, r - R);
  return fishBody(q, id);
}
/** the same fish thrown clear of the tower: each one on its own arc */
float flyer(vec3 p, out vec3 q){
  float best = 1e3; q = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float id = float(i), a = id * 1.5708 + uSwim + 0.4; vec3 c = vec3(cos(a) * (1.2 + uLeap.x * 1.5), uLeap.y * (0.85 + 0.12 * sin(id * 2.4)) + 0.5, sin(a) * (1.3 + uLeap.x * 1.5));
    vec3 r = p - c; float far = length(r) - 1.1; if (far > best || far > 0.5) { best = min(best, max(far, 0.3)); continue; }
    // nose along the arc, whatever way that is
    r.xz *= rot(a + 1.5708); r.xy *= rot(uLeap.z + 0.3 * sin(id * 3.0)); vec3 k = r / 1.8; float d = fishBody(k, id) * 1.8; if (d < best) { best = d; q = k; }
  }
  return best;
}
vec3 fishSkin(vec3 q){
  vec3 c = mix(mix(uInks[2], uInks[3], 0.3), uInks[0], smoothstep(0.0, -0.4, q.y) * 0.8);
  c = mix(c, uInks[0], smoothstep(0.1, 0.0, abs(q.x - 0.05) - 0.12) * 0.8);
  c *= 0.72 + 0.4 * smoothstep(-0.5, 0.5, q.y) + 0.12 * smoothstep(0.2, 0.0, abs(q.z));
  c *= 1.0 - 0.16 * smoothstep(0.25, 0.0, length(fract(vec2(q.x * 7.0 + 0.5 * floor(q.y * 8.0), q.y * 8.0)) - 0.5) - 0.3) * step(q.x, 0.2) * step(-0.6, q.x);
  float e = length(q.xy - vec2(0.42, 0.1)); c = mix(c, vec3(0.98), smoothstep(0.02, 0.0, e - 0.13)); return mix(c, vec3(0.02), smoothstep(0.02, 0.0, e - 0.07));
}

/** wallpaper: rows of nested arches that ring with the kick */
vec3 paper(vec2 p, float blur){
  p *= 0.34; vec2 g = vec2(floor(p.x), 0.0); float row = floor(p.y * 1.0), d = 9.0;
  vec3 col = uInks[3]; p.x += 0.5 * mod(row, 2.0);
  // arches of the row in front cover the one behind, like scales
  for (int k = 1; k >= 0; k--) {
    float rw = row - float(k); vec2 q = vec2(fract(p.x + 0.5 * float(k)) - 0.5, p.y - rw);
    float r = length(vec2(q.x, max(q.y - 0.5, 0.0))) * 2.0;
    if (r < 1.0) { float s = r * 4.0 - uKick * 0.35, w = blur * 3.0 + 0.02, f = fract(s); int n = int(mod(floor(s) + rw * 2.0 + 8.0, 4.0)), m = int(mod(floor(s) + rw * 2.0 + 7.0, 4.0));
      vec3 a = n == 0 ? uInks[2] : n == 1 ? uInks[0] : n == 2 ? uInks[3] : uInks[1], b = m == 0 ? uInks[2] : m == 1 ? uInks[0] : m == 2 ? uInks[3] : uInks[1];
      col = mix(b, a, smoothstep(0.0, w * 2.0, f)); }
  }
  return col;
}
vec3 cloth(vec2 p, float w){
  float a = smoothstep(-w, w, sin(p.x * 3.2)), b = smoothstep(-w, w, sin(p.y * 3.2));
  return mix(uInks[0], uInks[4], 0.42 * a + 0.42 * b);
}
/** everything but jelly, cherry and stand */
vec3 room(vec3 ro, vec3 rd){
  float tw = (-7.5 - ro.z) / rd.z, tt = (TABLE - ro.y) / rd.y; vec3 col;
  if (rd.z < 0.0 && (rd.y >= 0.0 || tw < tt)) {
    vec3 p = ro + rd * tw; col = mix(paper(p.xy + vec2(0.0, 0.4), 0.16), uInks[3], 0.38);
    float sh = length((p.xy - vec2(2.6, uTop * 0.45)) * vec2(1.0, 0.55)); col *= 0.62 + 0.38 * smoothstep(1.0, 4.4, sh);
    col *= 1.0 - 0.45 * exp(-(p.y - TABLE) * 1.6);
    col = mix(col, col * (0.05 + 0.5 * vec3(0.3, 0.5, 1.0) * exp(-length(p.xy - vec2(0.0, 1.8)) * 0.25) * (0.9 + 0.9 * uKick)), uNight);
  } else if (rd.y < 0.0) {
    vec3 p = ro + rd * tt; float r = length(p.xz - vec2(0.35, -0.2));
    col = cloth(p.xz, clamp(0.02 * tt + uInside * 0.9, 0.05, 1.0));
    // the light that came through the jelly is coloured
    float s = exp(-pow(r / 2.3, 4.0)); vec3 tint = mix(uInks[2], uInks[3], 0.35);
    float ca = 0.5 + 0.5 * sin(p.x * 7.0 + 2.0 * sin(p.z * 5.0 + uTime * 2.0) + uKick * 3.0);
    vec2 c2 = p.xz - vec2(2.0, -1.4); col *= mix(vec3(1.0), vec3(0.34), s);
    float cs = exp(-dot(c2, c2) * 0.28); col = mix(col, col * tint * (1.0 + 1.2 * ca * ca), cs * 0.8);
    col = mix(col, col * (0.05 + vec3(0.25, 0.6, 1.0) * 1.5 * exp(-length(p.xz) * 0.42) * (0.7 + 0.6 * uKick)), uNight);
  } else col = uInks[3] * mix(0.8, 0.05, uNight);
  return col;
}
/** what a shiny surface sees: a warm room with one big window */
vec3 mirror(vec3 d){
  vec3 c = mix(uInks[4] * 0.5, uInks[0] * 0.8, smoothstep(-0.4, 0.6, d.y));
  vec3 w = normalize(vec3(-0.62, 0.55, 0.62)), x = normalize(cross(vec3(0, 1, 0), w)), y = cross(w, x);
  float k = dot(d, w); vec2 q = vec2(dot(d, x), dot(d, y)) / max(k, 0.01);
  float pane = step(0.0, k) * smoothstep(0.03, 0.0, max(abs(q.x) - 0.42, abs(q.y) - 0.52)) * smoothstep(0.0, 0.03, min(abs(q.x), abs(q.y)) - 0.03);
  return c * mix(1.0, 0.06, uNight) + pane * mix(2.6, 0.5, uNight);
}
vec3 flavour(int i){ return i == 0 ? mix(uInks[4], vec3(0.6, 1.0, 0.9), 0.5) * 1.15 : i == 1 ? uInks[0] : i == 2 ? uInks[2] : i == 3 ? uInks[3] : uInks[2]; }
float clear(int i){ return i == 0 ? 0.3 : 0.75; }
float milk(int i){ return i == 1 ? 1.0 : i == 3 ? 0.35 : 0.0; }

float hard(vec3 p, out int id){ float st, c = cherry(p, st), s = stand(p); id = c < s ? 1 : 2; if (st < min(c, s)) id = 3; return min(min(c, st), s); }
vec3 normalH(vec3 p){ vec2 e = vec2(0.002, -0.002); int i; return normalize(e.xyy * hard(p + e.xyy, i) + e.yyx * hard(p + e.yyx, i) + e.yxy * hard(p + e.yxy, i) + e.xxx * hard(p + e.xxx, i)); }
vec3 normalJ(vec3 p){ vec2 e = vec2(0.004, -0.004); return normalize(e.xyy * jelly(p + e.xyy) + e.yyx * jelly(p + e.yyx) + e.yxy * jelly(p + e.yxy) + e.xxx * jelly(p + e.xxx)); }

/** cherry and stand, or the room behind them */
vec3 solid(vec3 ro, vec3 rd, int steps, float tmax){
  float t = 0.0, d; int id = 0;
  for (int i = 0; i < steps; i++) { d = hard(ro + rd * t, id); if (d < 0.002 * (1.0 + t) || t > tmax) break; t += d * 0.85; }
  if (t > tmax || d > 0.02) return room(ro, rd);
  vec3 p = ro + rd * t, n = normalH(p), r = reflect(rd, n); float l = max(dot(n, uSun), 0.0), f = pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
  float day = mix(1.0, 0.08, uNight);
  if (id == 1) return uInks[2] * (0.25 + 0.6 * l) * day + mirror(r) * (0.09 + 0.6 * f);
  if (id == 3) return uInks[4] * (0.25 + 0.5 * l) * day;
  float under = exp(-pow(length(p.xz) / 1.9, 6.0)) * step(-0.1, p.y);      // milk glass, tinted by the jelly on it
  vec3 c = mix(uInks[0], uInks[2], 0.55 * under);
  return c * (0.45 + 0.15 * n.y + 0.45 * l) * day + mirror(r) * (0.06 + 0.5 * f) + uNight * vec3(0.05, 0.14, 0.3) * (0.4 + 0.6 * uKick);
}
void main(){
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0) * uTan;
  vec3 rd = normalize(uCamZ + uv.x * uCamX + uv.y * uCamY), ro = uCamPos;
  // march inside a cylinder around the tower only
  vec2 o = ro.xz, v = rd.xz; float A = dot(v, v), B = dot(o, v), C = dot(o, o) - 9.0, D = B * B - A * C, t = 1e3, d = 1.0; bool hit = false;
  if (D > 0.0) {
    float s = sqrt(D), far = (-B + s) / A; t = max((-B - s) / A, 0.0);
    for (int i = 0; i < 90; i++) {
      vec3 p = ro + rd * t; d = jelly(p);
      if (d < 0.0012 * (1.0 + t)) { hit = true; break; }
      t += d * 0.62; if (t > far || (p.y > uTop + 0.6 && rd.y > 0.0) || (p.y < -0.4 && rd.y < 0.0)) break;
    }
  }
  vec3 col;
  float th = 0.0; int id; bool first = false;
  if (uInside > 0.5) { hit = true; t = 0.0; }
  if (hit && uInside < 0.5) { // a cherry or a plate rim in front of it
    float s = 0.0; for (int i = 0; i < 26; i++) { float h = hard(ro + rd * s, id); if (h < 0.003 * (1.0 + s)) { first = true; break; } s += h * 0.9; if (s > t) break; }
    first = first && s < t;
  }
  vec3 fq; float ft = 0.0; bool air = false;
  if (uLeap.y > 0.05 && uInside < 0.5) for (int i = 0; i < 60; i++) { float h = flyer(ro + rd * ft, fq); if (h < 0.004) { air = !hit || ft < t; break; } ft += h * 0.85; if (ft > 16.0) break; }
  if (air) col = fishSkin(fq) * (0.95 + 0.25 * max(rd.y, 0.0));
  else if (!hit || first) col = solid(ro, rd, 80, 30.0);
  else {
    vec3 p = ro + rd * t, n = normalJ(p); float F = 0.03 + 0.97 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
    vec3 refl = mirror(reflect(rd, n)), rf = uInside > 0.5 ? rd : refract(rd, n, 1.0 / 1.3), q = uInside > 0.5 ? p : p - n * 0.02, trans = vec3(1.0), glow = vec3(0.0); float path = 0.0; bool caught = false;
    float jit = hash21(gl_FragCoord.xy) * 0.04;
    for (int i = 0; i < 30; i++) {
      float e = jelly(q); if (e > 0.004 && path > 0.06) break;
      int k = gI; vec3 fl = flavour(k); float m = milk(k), ds = clamp(-e * 0.8, 0.07, 0.24) + (i == 0 ? jit : 0.0);
      if (k == 0 && uLeap.y < 0.05) {
        float fd = fish(q, fq);
        if (fd < 0.012) { vec3 fc = fishSkin(fq); glow += trans * fc * mix(0.95, 0.5, uNight); trans = vec3(0.0); caught = true; break; }
        ds = min(ds, max(fd, 0.03));
      }
      // tonic water: everything clear glows blue at night
      vec3 soak = mix((1.0 - fl) * 1.15 * clear(k) + 0.03, vec3(5.0), m), lit = fl * (0.35 + 0.75 * exp(e * 2.2) + 0.5 * max(dot(n, uSun), 0.0) * exp(-path * 1.5));
      vec3 tonic = mix(fl, vec3(0.12, 0.55, 1.0), 0.62) * (1.5 + 1.6 * uKick) * (0.8 + 0.4 * sin(q.y * 6.0 - uTime * 3.0)) / clear(k);
      vec3 a = exp(-soak * ds); float dens = mix(0.42 * (k == 0 ? 0.5 : 0.75), 5.0, m);
      glow += trans * mix(lit * (m > 0.5 ? 0.85 : 0.75), tonic * mix(1.5, 0.6, m), uNight) * (1.0 - exp(-dens * ds));
      trans *= a * exp(-dens * 0.35 * ds); q += rf * ds; path += ds;
      if (max(trans.r, max(trans.g, trans.b)) < 0.02) break;
    }
    vec3 back = vec3(0.0);
    if (!caught && max(trans.r, max(trans.g, trans.b)) > 0.02) { vec3 out_ = normalize(mix(rf, rd, 0.35));
      if (uInside > 0.5) { // looking out from within: the wall bends the room, and mirrors it at a flat angle
        vec3 m = normalJ(q), o2 = refract(rf, -m, 1.3); out_ = dot(o2, o2) < 0.1 ? reflect(rf, -m) : o2; q += m * 0.03;
        glow += trans * 0.25 * max(mirror(reflect(rf, m)) - 0.9, 0.0);
      }
      back = solid(q, out_, 40, 14.0); }
    col = glow + trans * back;
    float body = 0.86 + 0.14 * dot(n, uSun);
    if (uInside > 0.5) { gl_FragColor = vec4(glow + trans * back, 1.0); return; }
    col = col * body * (1.0 - F) + refl * F * 0.9 + max(refl - 1.0, 0.0) * 0.35;
  }
  gl_FragColor = vec4(col, 1.0);
}`;
