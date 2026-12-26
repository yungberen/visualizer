/** scene union, lighting and the per-pixel raymarch; materials: see the plan's material id table */
export const MARCH = /* glsl */ `
float vacBox(vec3 p, vec3 b){ vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }

vec2 map(vec3 p){
  vec2 r = sdRoom(p);
  // cat: world -> local (forward = (sin h, cos h) maps to +z); outside its box the box distance is a safe step.
  // Bound margins (here, mice, vacuum) are wide: soft shadows read a bound distance as a near miss and would band
  vec3 cp = catLocal(p);
  float cb = vacBox(cp - vec3(0.0, 1.05, 0.0), vec3(0.55, 1.05, 0.6));
  r = opU(r, cb > 0.35 ? vec2(cb, 2.0) : sdCat(cp, uCat.w));
  for (int i = 0; i < NMICE; i++) {
    vec4 s = uMiceS[i];
    if (s.w < 0.5) continue;
    vec3 mp = p - uMice[i].xyz;
    float mb = length(mp) - 0.2 * s.z;
    if (mb > 0.25) { r = opU(r, vec2(mb, 4.0)); continue; }
    mp.xz = rot2(-uMice[i].w) * mp.xz;
    r = opU(r, sdMouse(mp, s.z));
  }
  return opU(r, sdVac(p));
}

vec3 calcNormal(vec3 p){
  const vec2 k = vec2(1.0, -1.0);
  const float e = 0.0015;
  return normalize(k.xyy * map(p + k.xyy * e).x + k.yyx * map(p + k.yyx * e).x + k.yxy * map(p + k.yxy * e).x + k.xxx * map(p + k.xxx * e).x);
}

/** toward the lamp only: stops well short of the bulb, whose own nearness would read as penumbra everywhere */
float softShadow(vec3 ro, vec3 rd, float k){
  float tmax = length(uLamp - ro) - 0.35, res = 1.0, t = 0.02;
  for (int i = 0; i < 28; i++) {
    if (t > tmax) break;
    float h = map(ro + rd * t).x;
    res = min(res, k * h / t);
    if (res < 0.002) break;
    t += clamp(h, 0.01, 0.4);
  }
  return clamp(res, 0.0, 1.0);
}

float calcAO(vec3 p, vec3 n){
  float occ = 0.0, w = 1.0;
  for (int i = 0; i < 5; i++) {
    float h = 0.01 + 0.06 * float(i);
    occ += (h - map(p + n * h).x) * w;
    w *= 0.8;
  }
  return clamp(1.0 - 2.5 * occ, 0.0, 1.0);
}

vec3 matAlbedo(float m, vec3 p){
  if (m < 0.5) { // worn varnished floor boards
    float b = floor(p.x * 3.0);
    float grain = snoise(vec3(p.x * 3.0, b, p.z * 6.0));
    float seam = smoothstep(0.0, 0.02, abs(fract(p.x * 3.0) - 0.5) - 0.48);
    return vec3(0.34, 0.22, 0.13) * (0.75 + 0.25 * hash11(b)) * (0.88 + 0.12 * grain) * (1.0 - 0.6 * seam);
  }
  if (m < 1.5) { // faded striped wallpaper, dark skirting board, grimy ceiling
    if (p.y > ROOM_C - 0.01) return vec3(0.3, 0.28, 0.25);
    if (p.y < 0.14) return vec3(0.12, 0.08, 0.06);
    float along = abs(p.x) > abs(p.z) ? p.z : p.x;
    float stripe = 0.5 + 0.5 * sin(along * 18.0);
    vec3 base = mix(vec3(0.42, 0.36, 0.28), vec3(0.32, 0.18, 0.16), stripe * 0.6);
    return base * (0.8 + 0.2 * snoise(p * 2.5)) * (0.6 + 0.4 * smoothstep(0.0, 1.2, p.y));
  }
  if (m < 2.5) { // charcoal fur with faint tabby bands, paler muzzle and chest
    vec3 lp = catLocal(p);
    float band = smoothstep(0.3, 0.9, sin(lp.y * 38.0 + snoise(lp * 6.0) * 2.0));
    vec3 c = mix(vec3(0.075, 0.068, 0.065), vec3(0.035, 0.03, 0.03), band);
    float pale = smoothstep(0.08, 0.16, lp.z - abs(lp.x) * 0.6) * step(1.15, lp.y) * step(lp.y, 1.8);
    return mix(c, vec3(0.32, 0.29, 0.26), pale * 0.7);
  }
  if (m < 4.5) return vec3(0.32, 0.25, 0.2) * (0.85 + 0.15 * snoise(p * 120.0));
  if (m < 5.5) return vec3(0.75, 0.42, 0.42);
  if (m < 6.5) return vec3(0.025);
  if (m < 7.5) return mix(vec3(0.55), uAccent, 0.55);
  return vec3(0.06);
}

float matRough(float m){ return m < 0.5 ? 0.22 : m < 1.5 ? 0.85 : m < 2.5 ? 0.55 : m < 3.5 ? 0.05 : m < 5.5 ? 0.6 : m < 6.5 ? 0.35 : m < 7.5 ? 0.22 : 0.05; }

vec3 matEmit(float m, vec3 p){
  if (m > 9.5) return vec3(1.0, 0.85, 0.6) * 14.0 * lampFlicker();
  if (m > 8.5) return uAccent * (1.2 + 1.5 * uKick + uSuck) * 2.5;
  if (m > 2.5 && m < 3.5) {
    vec3 e = catEye(p);
    if (length(e) > 0.05) return vec3(0.0); // a mouse eye: lit, not glowing
    float slit = smoothstep(0.003, 0.006, abs(e.x) - (0.002 + 0.004 * uKick)) + step(0.016, abs(e.y));
    float iris = 1.0 - smoothstep(0.0, 0.026, length(e.xy));
    return mix(uAccent, vec3(1.0, 0.9, 0.4), 0.35) * (2.0 + 6.0 * iris) * clamp(slit, 0.0, 1.0) * (1.0 + 0.5 * uKick);
  }
  return vec3(0.0);
}

/** GGX + Lambert for one light of radiance rad from direction L */
vec3 brdf(vec3 p, vec3 n, vec3 rd, float m, vec3 L, vec3 rad){
  float ndl = max(dot(n, L), 0.0);
  vec3 h = normalize(L - rd);
  float a = matRough(m); a *= a;
  float ndh = max(dot(n, h), 0.0), dn = ndh * ndh * (a * a - 1.0) + 1.0;
  float spec = a * a / (PI * dn * dn) * 0.25;
  float f = 0.04 + 0.96 * pow(1.0 - max(dot(h, -rd), 0.0), 5.0);
  vec3 c = rad * ndl * (matAlbedo(m, p) / PI * 3.0 + spec * f);
  if (m > 1.5 && m < 2.5) { // fur: Kajiya-Kay sheen along hair running down the body
    vec3 T = normalize(vec3(0.0, 1.0, 0.0) - n * n.y + 1e-4);
    float th = dot(T, h);
    c += rad * pow(sqrt(max(1.0 - th * th, 0.0)), 40.0) * 0.12 * ndl;
  }
  return c;
}

/** bulb (warm, swinging) */
vec3 lampLight(vec3 p, vec3 n, vec3 rd, float m, out vec3 L){
  vec3 d = uLamp - p; float dist = length(d); L = d / dist;
  return brdf(p, n, rd, m, L, vec3(1.0, 0.82, 0.6) * 24.0 * lampFlicker() / (1.0 + dist * dist));
}

/** neon strip on the back wall: coloured fill, unshadowed, keeps silhouettes readable */
vec3 neonLight(vec3 p, vec3 n, vec3 rd, float m){
  vec3 a = neonA(), b = neonB(), ba = b - a;
  vec3 q = a + ba * clamp(dot(p - a, ba) / dot(ba, ba), 0.0, 1.0);
  vec3 d = q - p; float dist = length(d);
  return brdf(p, n, rd, m, d / dist, uAccent * (5.0 + 6.0 * uKick) / (1.0 + dist * dist * 0.6));
}

vec3 shade(vec3 p, vec3 n, vec3 rd, float mat){
  vec3 L;
  vec3 direct = lampLight(p, n, rd, mat, L);
  float sh = softShadow(p + n * 0.01, L, 10.0);
  float ao = calcAO(p, n);
  vec3 alb = matAlbedo(mat, p);
  vec3 amb = alb * (mix(vec3(0.1, 0.09, 0.12), uFg * 0.3, 0.5) * (0.6 + 0.4 * n.y) + vec3(0.04)) * ao;
  vec3 col = direct * sh * mix(0.5, 1.0, ao) + neonLight(p, n, rd, mat) * ao + amb + matEmit(mat, p);
  float fres = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  if (mat > 1.5 && mat < 2.5) { // fur rim, thin ears glow red against the bulb
    col += fres * (uAccent * 0.6 + vec3(1.0, 0.8, 0.6) * 0.4 * lampFlicker()) * 1.2;
    vec3 lp = catLocal(p);
    if (lp.y > 1.86) col += vec3(1.0, 0.25, 0.15) * pow(max(dot(rd, L), 0.0), 3.0) * 1.5 * lampFlicker();
  }
  if (mat > 3.5 && mat < 5.5) col += fres * vec3(1.0, 0.85, 0.7) * 0.5 + alb * 0.3 * max(-dot(n, L), 0.0);
  if (mat > 7.5 && mat < 8.5) col += fres * vec3(0.7, 0.8, 1.0) * 1.5;
  // trip: oily iridescent sheen sliding over everything
  col += uTrip * fres * (0.5 + 0.5 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + fres * 2.0 + uTime * 0.25))) * 0.8;
  return col;
}

/** distance + material along a ray; .x < 0 = miss */
vec2 trace(vec3 ro, vec3 rd, float tmax, int steps){
  float t = 0.0;
  for (int i = 0; i < 96; i++) {
    if (i >= steps || t > tmax) break;
    vec2 h = map(ro + rd * t);
    if (h.x < 0.0015 * t + 0.0005) return vec2(t, h.y);
    t += h.x;
  }
  return vec2(-1.0, 0.0);
}

void main(){
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0);
  vec3 ro = uCamPos, rd;
  if (uFish > 0.0) { // equidistant fisheye: screen radius maps linearly to angle off the lens axis
    float r = length(uv), th = r * uFish;
    rd = normalize(uCamMat * vec3(r > 1e-5 ? uv / r * sin(th) : vec2(0.0), -cos(th)));
  } else rd = normalize(uCamMat * vec3(uv * tan(uFov * 0.5), -1.0));
  warpRay(ro, rd);
  vec2 hit = trace(ro, rd, 20.0, 96);
  vec3 col = vec3(0.0);
  float t = 20.0;
  if (hit.x > 0.0) {
    t = hit.x;
    vec3 p = ro + rd * t, n = calcNormal(p);
    col = shade(p, n, rd, hit.y);
  }
  col = applyFog(col, ro, rd, t);
  // trip: hue drift and a vignette that breathes with the bass
  float hue = uTrip * 0.6 * sin(uTime * 0.4);
  col = mix(col, col.gbr, max(hue, 0.0));
  col = mix(col, col.brg, max(-hue, 0.0));
  vec2 q = vUv - 0.5;
  col *= 1.0 - dot(q, q) * (1.1 - 0.5 * uBass);
  // alpha carries the hit distance for the composite (depth of field, particle occlusion)
  gl_FragColor = vec4(max(col * 1.25, 0.0), t / 20.0);
}
`;
