export const FLOORS = 22;
export const FLOOR_H = 1.2;
/** half width of the block, windows per side */
export const HALF = 2.7;
export const COLS = 4;

/**
 * An apartment block on a wet street. Floors are separate boxes turning on one axis, traced analytically.
 * uFloor[i] = (cos, sin of the floor's turn, how loud its band is, how wild its tenants dance).
 */
export const NEIGHBORS_FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec4 uFloor[${FLOORS}];
uniform vec3 uCamPos, uCamX, uCamY, uCamZ, uFg, uAccent, uAccent2;
uniform vec2 uRes, uStar; // uStar: (floor, column) of the window that never goes dark
uniform float uTan, uTime, uBeat, uBass, uKick, uHigh, uDrop, uTense, uOpacity;
const float FH = ${FLOOR_H.toFixed(2)};
const float H = ${HALF.toFixed(2)};
const float CW = ${((HALF * 2) / COLS).toFixed(4)};
const int N = ${FLOORS};

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }

// the other blocks of the street reuse the same floors, shifted and mirrored: x, z, floor shift, mirror
const vec4 BLOCK[5] = vec4[5](vec4(0.0, 0.0, 0.0, 1.0), vec4(-13.0, -7.0, 5.0, -1.0), vec4(14.0, -9.0, 11.0, -1.0), vec4(-27.0, -20.0, 8.0, 1.0), vec4(28.0, -24.0, 3.0, 1.0));
vec4 floorOf(int b, int f){
  vec4 B = BLOCK[b]; vec4 F = uFloor[(f + int(B.z)) % N]; F.y *= B.w; F.zw = uFloor[f].zw; // own turn, same lights: the whole street goes dark together
  if (b > 0) F.xy = vec2(F.x * 0.8 - F.y * 0.6, F.y * 0.8 + F.x * 0.6);
  return F;
}
struct Hit { float t; int f; int b; vec3 p; vec3 n; vec3 rd; };
// floors do not overlap in y and a ray only moves one way in y, so the first floor hit in order is the nearest
Hit traceBlock(vec3 ro, vec3 rd, int bl){
  ro.xz -= BLOCK[bl].xy;
  Hit h; h.t = -1.0; h.f = -1; h.b = bl;
  float R = H * 1.4143, a = dot(rd.xz, rd.xz), b = dot(ro.xz, rd.xz), c = dot(ro.xz, ro.xz) - R * R, disc = b * b - a * c;
  if (disc < 0.0) return h;
  disc = sqrt(disc); float t0 = max((-b - disc) / a, 0.0), t1 = (-b + disc) / a;
  if (t1 < 0.0) return h;
  float top = float(N) * FH;
  float y0 = ro.y + rd.y * t0;
  if (y0 > top){ if (rd.y >= 0.0) return h; t0 = (top - ro.y) / rd.y; y0 = top - 1e-4; if (t0 > t1) return h; }
  if (y0 < 0.0){ if (rd.y <= 0.0) return h; t0 = -ro.y / rd.y; y0 = 1e-4; if (t0 > t1) return h; }
  int f = int(clamp(floor(y0 / FH), 0.0, float(N - 1))), s = rd.y > 0.0 ? 1 : -1;
  for (int i = 0; i < N; i++){
    if (f < 0 || f >= N) break;
    vec4 F = floorOf(bl, f); mat2 m = mat2(F.x, -F.y, F.y, F.x);
    vec3 o = vec3(m * ro.xz, ro.y - (float(f) + 0.5) * FH).xzy, d = vec3(m * rd.xz, rd.y).xzy;
    vec3 inv = 1.0 / d, n = inv * o, k = abs(inv) * vec3(H, FH * 0.5, H);
    vec3 ta = -n - k, tb = -n + k; float tn = max(max(ta.x, ta.y), ta.z), tf = min(min(tb.x, tb.y), tb.z);
    if (tn < tf && tn > 0.0){ h.t = tn; h.f = f; h.p = o + d * tn; h.rd = d; h.n = -sign(d) * step(ta.yzx, ta.xyz) * step(ta.zxy, ta.xyz); return h; }
    if ((s > 0 ? float(f + 1) * FH - ro.y : float(f) * FH - ro.y) / (abs(rd.y) < 1e-4 ? 1e-4 * float(s) : rd.y) > t1) break;
    f += s;
  }
  return h;
}

Hit trace(vec3 ro, vec3 rd){
  Hit h = traceBlock(ro, rd, 0);
  for (int i = 1; i < 5; i++){ Hit q = traceBlock(ro, rd, i); if (q.t > 0.0 && (h.t < 0.0 || q.t < h.t)) h = q; }
  return h;
}

float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
// tapered limb
float limb(vec2 p, vec2 a, vec2 b, float ra, float rb){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - mix(ra, rb, h); }
// a tenant, feet at the origin, about 0.85 tall. returns distances to (skin, top, legs or skirt, hair)
vec4 dancer(vec2 p, float ph, float st, float wild){
  float s = sin(ph), b = abs(cos(ph)) * 0.06 * wild, mir = st > 0.5 ? -1.0 : 1.0; p.x *= mir;
  float kind = fract(st * 7.3); bool dress = kind > 0.55;
  vec2 hip = vec2(0.05 * s * wild, 0.38 + b), chest = vec2(-0.035 * s * wild, 0.58 + b), head = chest + vec2(0.03 * s * wild, 0.17);
  // legs: weight shifts from foot to foot, the free knee comes up
  float l1 = max(0.0, s) * wild, l2 = max(0.0, -s) * wild;
  vec2 kl = vec2(-0.085 - 0.03 * l1, 0.2 + 0.07 * l1 + b * 0.4), kr = vec2(0.085 + 0.03 * l2, 0.2 + 0.07 * l2 + b * 0.4);
  vec2 fl = vec2(-0.09 + 0.02 * l1, 0.02 + 0.10 * l1), fr = vec2(0.09 - 0.02 * l2, 0.02 + 0.10 * l2);
  float legs = min(smin(limb(p, hip - vec2(0.03, 0.0), kl, 0.05, 0.038), limb(p, kl, fl, 0.036, 0.026), 0.03), smin(limb(p, hip + vec2(0.03, 0.0), kr, 0.05, 0.038), limb(p, kr, fr, 0.036, 0.026), 0.03));
  legs = min(legs, min(seg(p, fl, fl + vec2(-0.035, -0.005)), seg(p, fr, fr + vec2(0.035, -0.005))) - 0.018);
  // arms by temperament: both up, one up one down, elbows out
  float up = st < 0.33 ? 1.0 : st < 0.66 ? 0.5 + 0.5 * s : 0.15, up2 = st < 0.33 ? 1.0 : st < 0.66 ? 0.5 - 0.5 * s : 0.15;
  up = mix(-0.9, 1.0, up * smoothstep(0.1, 0.7, wild)); up2 = mix(-0.9, 1.0, up2 * smoothstep(0.1, 0.7, wild));
  vec2 sl = chest + vec2(-0.075, 0.045), sr = chest + vec2(0.075, 0.045);
  vec2 el = sl + vec2(-0.085, 0.075 * up), er = sr + vec2(0.085, 0.075 * up2);
  vec2 hl = el + vec2(0.01 + 0.055 * s * wild, 0.125 * (up + 0.25)), hr = er + vec2(-0.01 + 0.055 * s * wild, 0.125 * (up2 + 0.25));
  float fore = min(limb(p, el, hl, 0.026, 0.02), limb(p, er, hr, 0.026, 0.02)); fore = min(fore, min(length(p - hl), length(p - hr)) - 0.026);
  float top = smin(limb(p, hip, chest, 0.062, 0.085), min(limb(p, sl, el, 0.036, 0.03), limb(p, sr, er, 0.036, 0.03)), 0.035);
  float skin = min(fore, min(length((p - head) * vec2(1.12, 1.0)) - 0.062, seg(p, chest, head) - 0.026));
  if (dress){ // skirt swings late
    vec2 q = p - hip; q.x += 0.05 * sin(ph - 0.9) * wild * smoothstep(0.05, -0.2, q.y); float w = mix(0.065, 0.16, clamp(-q.y / 0.2, 0.0, 1.0));
    skin = min(skin, legs); legs = max(abs(q.x) - w, max(q.y - 0.05, -q.y - 0.19)) * 0.8;
  }
  vec2 hq = p - head; float hair = max(length((hq - vec2(0.0, 0.014)) * vec2(1.05, 1.0)) - 0.072, -(hq.y - 0.012 + 0.03 * abs(hq.x) * 10.0));
  if (dress) hair = smin(hair, limb(p, head + vec2(0.045, 0.02), head + vec2(0.075 + 0.05 * sin(ph - 1.2) * wild, -0.12), 0.036, 0.02), 0.03);
  else if (kind < 0.2) hair = min(hair, seg(p, head + vec2(-0.09, 0.028), head + vec2(0.075, 0.028)) - 0.012); // cap
  return vec4(skin, top, legs, hair);
}
// a cat on the sill, tail keeping time
float cat(vec2 p, float ph){
  p.x += 0.012 * sin(ph) * smoothstep(0.1, 0.3, p.y); // nods along
  float d = smin(length((p - vec2(0.0, 0.075)) * vec2(1.0, 0.95)) - 0.082, length((p - vec2(-0.005, 0.155)) * vec2(1.25, 0.9)) - 0.062, 0.05);
  vec2 h = p - vec2(-0.01, 0.245); d = min(d, length(h * vec2(0.95, 1.08)) - 0.056);
  h.x = abs(h.x) - 0.034; // ears
  d = min(d, max(max(dot(h - vec2(0.004, 0.088), vec2(0.88, 0.47)), dot(h - vec2(0.004, 0.088), vec2(-0.82, 0.57))), -h.y));
  d = max(d, -p.y);
  vec2 t = vec2(0.15, 0.03), t2 = t + vec2(0.05, 0.09 + 0.02 * sin(ph)), t3 = t2 + vec2(-0.03 + 0.05 * sin(ph), 0.075);
  return min(d, min(seg(p, vec2(0.05, 0.02), t), min(seg(p, t, t2), seg(p, t2, t3))) - 0.015);
}

vec3 sky(vec3 d){
  float el = max(d.y, 0.0);
  vec3 c = mix(uAccent * (0.13 + 0.05 * uBass) + uFg * 0.02, uFg * 0.006 + uAccent * 0.012, smoothstep(0.0, 0.55, el));
  vec3 md = normalize(vec3(0.05, 0.42, -1.0)); float mr = acos(clamp(dot(d, md), -1.0, 1.0));
  float disc = smoothstep(0.235, 0.230, mr);
  vec2 mq = vec2(dot(d, vec3(1.0, 0.0, 0.0)), d.y) * 9.0;
  float crater = 0.5 + 0.25 * sin(mq.x * 1.7 + sin(mq.y * 2.3)) + 0.25 * sin(mq.y * 2.9 + 1.7 * sin(mq.x * 1.1 + 2.0));
  c += mix(uFg, uAccent, 0.35) * (disc * (0.16 + 0.10 * crater) + 0.05 * exp(-max(mr - 0.23, 0.0) * 6.0) * (1.0 + uBass));
  // the rest of the city: far blocks with a few lights that follow the treble
  for (int i = 0; i < 2; i++){
    float fi = float(i), a = atan(d.x, d.z) * (26.0 - fi * 9.0), id = floor(a + fi * 0.37);
    float hh = (0.05 + 0.15 * hash(vec2(id, 3.0 + fi))) * (1.0 + 0.5 * fi);
    if (d.y < hh && d.y > -0.05){
      c = mix(vec3(0.004) + uAccent * 0.012, c, 0.25 - 0.2 * fi);
      vec2 g = vec2(fract(a + fi * 0.37) * 5.0, d.y * (150.0 - fi * 50.0)), w = floor(g);
      vec2 q = fract(g); float on = step(0.80 - 0.18 * uHigh, hash(w + id * 7.0)) * step(0.25, q.x) * step(q.x, 0.8) * step(0.3, q.y) * step(q.y, 0.8) * step(0.5, w.x) * step(w.x, 3.5);
      c += mix(uFg, uAccent, step(0.5, hash(w.yx + id))) * on * (0.10 + 0.08 * fi);
    }
  }
  return c;
}

vec3 room(vec3 p, vec3 rd, vec2 id, vec4 F, vec2 c, float lit){
  // p: on the glass, x across (-CW/2..), y up from the floor, z into the room
  float h = hash(id * 1.37 + 2.0), h2 = hash(id + 9.1), depth = 1.5;
  vec3 inv = 1.0 / rd;
  float tx = ((rd.x > 0.0 ? CW * 0.5 : -CW * 0.5) - p.x) * inv.x, ty = ((rd.y > 0.0 ? FH - 0.1 : 0.0) - p.y) * inv.y, tz = depth * inv.z;
  float t = min(tx, min(ty, tz)); vec3 q = p + rd * t;
  vec3 tint = h < 0.45 ? uFg : h < 0.8 ? uAccent : uAccent2;
  tint = mix(tint, vec3(dot(tint, vec3(0.333))), 0.12);
  bool star = id == uStar;
  float power = star ? 1.0 : lit;
  vec3 lamp = vec3(0.0, FH - 0.22, 0.75);
  float ld = dot(q - lamp, q - lamp);
  vec3 wall = tint * (0.10 + 0.34 / (0.35 + ld * 1.7));
  if (t == tz){ // back wall: a picture, or a door
    vec2 w = q.xy - vec2(0.3 * sign(h2 - 0.5), 0.62);
    if (h2 < 0.6) wall *= mix(0.25, 1.0, smoothstep(0.0, 0.01, max(abs(w.x) - 0.14, abs(w.y) - 0.1)));
    else wall *= mix(0.45, 1.0, smoothstep(0.0, 0.01, max(abs(w.x) - 0.17, w.y - 0.15)));
  } else if (t == ty) wall *= rd.y > 0.0 ? 1.2 : 0.5 + 0.2 * step(0.5, fract(q.x * 4.0));
  // mirror-ball rooms
  if (h2 > 0.80){
    vec3 b = normalize(q - vec3(0.0, FH - 0.35, 0.75)); vec2 sp = vec2(atan(b.x, b.z) * 3.2 + uTime * 1.3, b.y * 5.0);
    float dot_ = smoothstep(0.32, 0.16, length(fract(sp) - 0.5)) * step(0.35, hash(floor(sp) + id));
    wall = wall * 0.45 + mix(uFg, uAccent, hash(floor(sp))) * dot_ * (0.5 + 0.9 * uKick);
    float tb = (0.75) * inv.z; vec2 bp = (p + rd * tb).xy - vec2(0.0, FH - 0.3);
    wall = mix(wall, uFg * (0.4 + step(0.5, fract(bp.x * 30.0)) * step(0.5, fract(bp.y * 30.0 + uTime))), smoothstep(0.085, 0.075, length(bp)) * step(tb, t));
  } else if (h2 < 0.10) wall = wall * 0.25 + mix(uFg, uAccent2, 0.5) * (0.12 + 0.25 * hash(vec2(floor(uTime * 9.0), h))) * smoothstep(1.6, 0.0, length(q - vec3(0.4, 0.3, 0.3))); // someone watches TV
  vec3 col = wall;
  // tenants: one or two flat figures standing in the room
  float wild = star ? max(F.w, 0.35) : F.w;
  float people = h2 < 0.10 ? 0.0 : star ? 1.0 : 1.0 + step(0.45, h);
  for (float i = 0.0; i < people; i++){
    float z = 0.42 + i * 0.4, tp = z * inv.z; if (tp > t) continue;
    vec2 g = (p + rd * tp).xy; float r = hash(id + i * 3.7);
    g.x -= star ? 0.0 : (people > 1.5 ? mix(-0.28, 0.28, i) : 0.0) + (r - 0.5) * 0.2;
    g /= 1.02 + 0.12 * r;
    vec4 d = dancer(g, uBeat * 3.14159 + (r - 0.5) * 0.7, r, wild);
    float e = 0.003 + 0.0015 * tp, sel = fract(r * 5.7);
    // lamp overhead: shoulders and hair bright, shoes dark; the thin edge keeps bodies apart from the wall
    float l = (0.35 + 0.85 * smoothstep(0.0, 0.85, g.y)) * (0.8 + 0.4 * uKick);
    vec3 cTop = sel < 0.4 ? uFg * 0.75 : sel < 0.7 ? uAccent * 0.95 : uAccent2 * 0.8, cLeg = sel < 0.5 ? uAccent * 0.16 + 0.01 : uFg * 0.13;
    if (h < 0.45 && sel < 0.4) cTop = uAccent * 0.9;
    vec3 cSkin = mix(vec3(0.62, 0.40, 0.29), vec3(0.24, 0.13, 0.08), fract(r * 11.0));
    float all_ = min(min(d.x, d.y), min(d.z, d.w));
    col = mix(col, col * 0.25, smoothstep(0.03, 0.0, all_));
    col = mix(col, cSkin * l, smoothstep(e, -e, d.x));
    col = mix(col, cLeg * l, smoothstep(e, -e, d.z));
    col = mix(col, cTop * l * (0.75 + 0.25 * smoothstep(-0.05, 0.0, d.y)), smoothstep(e, -e, d.y));
    col = mix(col, cSkin * 0.12, smoothstep(e, -e, d.w));
  }
  if (h > 0.86 || star){ // cat on the sill, always closest to the glass
    float tp = 0.05 * inv.z; vec2 g = (p + rd * tp).xy - vec2(star ? 0.36 : 0.25 * sign(h2 - 0.4), 0.17);
    float d = cat(g, uBeat * 3.14159);
    vec3 fur = vec3(0.006); vec2 ey = vec2(abs(g.x + 0.01 + 0.012 * sin(uBeat * 3.14159)) - 0.022, g.y - 0.25);
    fur += uAccent * 2.0 * smoothstep(0.010, 0.006, length(ey)) * step(0.06, fract(uTime * 0.23 + h * 5.0));
    col = mix(col, fur, smoothstep(0.006, -0.004, d));
  }
  float curtain = smoothstep(0.0, 0.02, abs(p.x) - CW * mix(0.5, 0.30, step(0.55, hash(id + 4.4))));
  col = mix(col, tint * 0.16 * (0.7 + 0.3 * sin(p.x * 70.0)), curtain);
  return col * power * (star ? 1.0 : 0.45 + 0.9 * lit) + tint * 0.004;
}

vec3 facade(Hit h, out float gloss){
  vec4 F = floorOf(h.b, h.f); gloss = 0.0;
  float fl = float(h.f);
  if (abs(h.n.y) > 0.5) // tops and undersides the turning floors expose: light strip along the edge
    return uFg * 0.02 + uAccent * (0.02 + 0.5 * F.z * smoothstep(0.35, 0.0, H - max(abs(h.p.x), abs(h.p.z))));
  bool xf = abs(h.n.x) > 0.5; float sgn = xf ? h.n.x : h.n.z;
  float u = xf ? -h.p.z * sgn : h.p.x * sgn; float face = (xf ? 0.0 : 1.0) + (sgn > 0.0 ? 0.0 : 2.0);
  float c = floor((u + H) / CW), x = u + H - (c + 0.5) * CW, y = h.p.y + FH * 0.5;
  vec2 id = vec2(fl, c + face * ${COLS.toFixed(1)} + float(h.b) * 40.0);
  float lit = smoothstep(-0.10, 0.12, F.z * 1.15 - hash(id * 2.3 + 0.7));
  vec3 rl = vec3(xf ? -h.rd.z * sgn : h.rd.x * sgn, h.rd.y, -(xf ? h.rd.x : h.rd.z) * sgn);
  float fr = max(abs(x) - CW * 0.41, max(0.16 - y, y - FH + 0.14));
  vec3 col;
  if (fr < 0.0){
    col = room(vec3(x, y, 0.0), rl, id, F, vec2(0.0), lit);
    float mull = abs(x - 0.33 * sign(hash(id + 6.6) - 0.5)); col *= smoothstep(0.012, 0.02, mull);
    gloss = 0.06 + 0.94 * pow(1.0 - clamp(rl.z, 0.0, 1.0), 5.0);
  } else {
    // concrete catches its own windows
    float spill = exp(-fr * 16.0) * max(lit, id == uStar ? 1.0 : 0.0);
    col = (uFg * 0.030 + uAccent * 0.022) * (0.7 + 0.3 * hash(floor(vec2(u, y) * 38.0))) + mix(uFg, uAccent, 0.5) * spill * 0.10;
    float neon = smoothstep(0.035, 0.012, abs(y - 0.045));
    col += uAccent * neon * (0.03 + 1.1 * F.z * F.z + uDrop + uTense * (0.55 + 0.45 * sin(uBeat * 6.28318 - fl * 0.6)));
    gloss = 0.03;
  }
  return col;
}

vec3 shade(vec3 ro, vec3 rd, out float dist){
  Hit h = trace(ro, rd); dist = h.t < 0.0 ? 200.0 : h.t;
  if (h.t < 0.0) return sky(rd);
  float g; vec3 c = facade(h, g);
  if (g > 0.0){
    vec4 F = floorOf(h.b, h.f); vec3 n = vec3(F.x * h.n.x - F.y * h.n.z, h.n.y, F.y * h.n.x + F.x * h.n.z);
    c += sky(reflect(rd, n)) * g;
  }
  return mix(c, sky(vec3(rd.x, 0.02, rd.z)), 1.0 - exp(-h.t * 0.010));
}

void main(){
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0) * uTan;
  vec3 ro = uCamPos, rd = normalize(uCamX * uv.x + uCamY * uv.y - uCamZ);
  float d; vec3 col = shade(ro, rd, d);
  if (rd.y < 0.0){
    float tg = -ro.y / rd.y;
    if (tg < d){ // wet street: the block again, broken up by raindrop rings
      vec3 p = ro + rd * tg; vec2 n = vec2(0.0);
      for (int i = 0; i < 2; i++){
        vec2 g = p.xz * (1.3 + float(i) * 0.9) + float(i) * 5.3, id = floor(g); float ph = fract(uTime * 0.9 + hash(id)); vec2 q = fract(g) - 0.5 - (vec2(hash(id + 1.0), hash(id + 2.0)) - 0.5) * 0.4;
        float l = length(q); n += q / max(l, 0.01) * sin((l - ph * 0.45) * 60.0) * exp(-abs(l - ph * 0.45) * 22.0) * (1.0 - ph) * 0.10;
      }
      n += (vec2(hash(floor(p.xz * 30.0)), hash(floor(p.zx * 30.0))) - 0.5) * 0.02;
      n *= 1.0 / (1.0 + tg * 0.08);
      vec3 nn = normalize(vec3(n.x, 1.0, n.y)); float d2;
      vec3 r = shade(p + vec3(0.0, 0.01, 0.0), reflect(rd, nn), d2);
      float fr = 0.25 + 0.75 * pow(1.0 - max(-rd.y, 0.0), 3.0);
      col = r * fr * 0.8 + uFg * 0.004;
      col = mix(col, sky(vec3(rd.x, 0.02, rd.z)), 1.0 - exp(-tg * 0.02));
    }
  }
  // rain: three depths of falling streaks
  for (int i = 0; i < 3; i++){
    float z = 1.0 + float(i) * 0.9; vec2 g = vec2(uv.x / uTan * 26.0 * z + uv.y * 2.0, uv.y / uTan * 1.6 * z + uTime * (7.0 - float(i)));
    vec2 id = floor(g); float r = hash(id + float(i) * 17.0); vec2 q = fract(g);
    col += (uFg * 0.5 + uAccent * 0.3) * step(0.86, r) * smoothstep(0.10, 0.0, abs(q.x - 0.5)) * smoothstep(0.0, 0.3, q.y) * smoothstep(0.5, 0.3, q.y) * 0.07 * (1.0 + uHigh);
  }
  gl_FragColor = vec4(col * uOpacity, 1.0);
}`;
