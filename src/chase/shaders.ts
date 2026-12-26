import { CITY } from './route';
import { CURB, LAMP } from './city';

const f = (n: number) => n.toFixed(4);

/** shared uniforms block + noise + street-lamp lighting (positions mirror city.ts lampPositions) + flashlight + fog */
export const COMMON = /* glsl */ `
uniform vec3 uFg, uAccent, uLampCol;
uniform float uLampGain, uTime, uOpacity, uFog, uBass, uKick, uHigh;
uniform vec3 uSpotPos, uSpotDir; uniform float uSpotOn;
#define BLK ${f(CITY.block)}
#define CURB ${f(CURB)}
#define L_EVERY ${f(LAMP.every)}
#define L_FIRST ${f(LAMP.first)}
#define L_HEAD ${f(LAMP.head)}
#define L_Y ${f(LAMP.y - 0.12)}
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), q = fract(p); vec2 u = q * q * (3.0 - 2.0 * q);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float lampOne(vec3 P, vec3 N, vec3 V, vec3 L, float gloss, inout float spec){
  vec3 d = L - P; float r2 = max(dot(d, d), 0.04); vec3 l = d * inversesqrt(r2);
  float att = smoothstep(0.08, 0.5, l.y) / (1.0 + r2 * 0.045);
  if (gloss > 0.0) spec += pow(max(dot(N, normalize(l + V)), 0.0), gloss) * att * gloss * 0.015;
  return max(dot(N, l), 0.0) * att;
}
float lamps(vec3 P, vec3 N, vec3 V, float gloss, out float spec){
  spec = 0.0; float s = 0.0;
  float li = floor(P.x / BLK + 0.5) * BLK, lj = floor(P.z / BLK + 0.5) * BLK;
  float az = floor((P.z - L_FIRST) / L_EVERY + 0.5) * L_EVERY + L_FIRST;
  float ax = floor((P.x - L_FIRST) / L_EVERY + 0.5) * L_EVERY + L_FIRST;
  for (int k = -1; k <= 1; k++){
    float o = float(k) * L_EVERY;
    s += lampOne(P, N, V, vec3(li + L_HEAD, L_Y, az + o), gloss, spec);
    s += lampOne(P, N, V, vec3(li - L_HEAD, L_Y, az + o), gloss, spec);
    s += lampOne(P, N, V, vec3(ax + o, L_Y, lj + L_HEAD), gloss, spec);
    s += lampOne(P, N, V, vec3(ax + o, L_Y, lj - L_HEAD), gloss, spec);
  }
  spec *= uLampGain;
  return s * uLampGain;
}
float spot(vec3 P, vec3 N){
  vec3 d = P - uSpotPos; float r = length(d); vec3 l = d / max(r, 1e-3);
  float cone = smoothstep(0.955, 0.99, dot(l, uSpotDir));
  return uSpotOn * cone * max(dot(N, -l), 0.0) * 4.0 / (1.0 + r * r * 0.06);
}
vec3 light(vec3 P, vec3 N, vec3 V, float gloss, out vec3 specC){
  float sp; float lp = lamps(P, N, V, gloss, sp);
  specC = uLampCol * sp;
  float sky = 0.035 + 0.035 * N.y;
  return uFg * sky + uLampCol * lp * 1.7 + uFg * spot(P, N);
}
vec3 fogged(vec3 c, float d, float y){
  float k = exp(-d * uFog);
  vec3 haze = uFg * 0.013 + uLampCol * 0.012 * (1.0 - smoothstep(0.0, 30.0, y));
  return mix(haze, c, k);
}
vec3 skyRefl(vec3 R){ return uFg * (0.006 + 0.06 * pow(1.0 - clamp(R.y, 0.0, 1.0), 6.0)); }
`;

export const BOX_VERT = /* glsl */ `
attribute vec4 aInfo; // material, seed, pop flash, -
varying vec3 vW, vN, vLoc, vSz; varying vec4 vInfo; varying float vD;
void main(){
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = w.xyz; vInfo = aInfo; vLoc = position;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vSz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vec4 mv = viewMatrix * w; vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

/** every box in the city: facades by material, street furniture, parked cars, obstacles */
export const BOX_FRAG = /* glsl */ `
${COMMON}
varying vec3 vW, vN, vLoc, vSz; varying vec4 vInfo; varying float vD;
float bandAA(float v, float a, float b, float w){ return smoothstep(a - w, a + w, v) * (1.0 - smoothstep(b - w, b + w, v)); }
vec3 room(vec2 id, float seed, float bright){
  float r = hash12(id + seed * 91.0);
  vec3 tint = mix(vec3(1.0, 0.8, 0.58), vec3(0.72, 0.86, 1.0), step(0.62, r));
  float tv = step(0.93, r) * (0.6 + 0.4 * sin(uTime * 9.0 + r * 40.0) * sin(uTime * 3.1 + r * 11.0)); // a flickering TV
  return uFg * tint * bright * (0.55 + 0.45 * hash12(id * 1.7 + 3.0)) * (1.0 + tv) * (0.9 + uBass * 0.25);
}
void main(){
  float m = floor(vInfo.x + 0.5), seed = vInfo.y;
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  bool wall = abs(N.y) < 0.5;
  float a = abs(N.x) > 0.5 ? vW.z : vW.x;
  float y = vW.y;
  float px = max(max(fwidth(a), fwidth(y)), 1e-4);
  float n = vnoise(vec2(a, y) * 1.3 + seed * 13.0);
  vec3 alb = uFg * 0.1, emit = vec3(0.0);
  float gloss = 0.0, specK = 1.0;
  vec3 R = reflect(-V, N);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  // local face coordinates in metres (for small parts)
  vec2 fu = abs(N.x) > 0.5 ? vec2(vLoc.z * vSz.z, vLoc.y * vSz.y) : abs(N.z) > 0.5 ? vec2(vLoc.x * vSz.x, vLoc.y * vSz.y) : vec2(vLoc.x * vSz.x, vLoc.z * vSz.z);

  if (m == 0.0) { // glass curtain wall
    if (wall) {
      float fx = fract(a / 1.5), fy = fract(y / 3.6);
      vec2 id = vec2(floor(a / 1.5), floor(y / 3.6));
      float frame = 1.0 - bandAA(fx, 0.035, 0.965, px / 1.5) * bandAA(fy, 0.05, 0.99, px / 3.6);
      float r = hash12(id + seed * 57.0);
      float lit = step(0.66, r) * (0.18 + 0.3 * fract(r * 13.0));
      float strip = 0.45 + 0.55 * smoothstep(0.7, 0.92, fy);
      vec3 glassC = room(id, seed, lit) * strip * (1.0 - fres) + skyRefl(R) * fres * 3.0;
      alb = mix(uFg * 0.015, uFg * 0.11, frame);
      emit = glassC * (1.0 - frame);
      gloss = mix(140.0, 16.0, frame);
    } else alb = uFg * 0.07 * (0.7 + 0.6 * n);
  } else if (m == 1.0) { // office: ribbon windows over concrete spandrels
    if (wall) {
      float fy = fract(y / 3.6);
      vec2 id = vec2(floor(a / 3.2), floor(y / 3.6));
      float win = bandAA(fy, 0.34, 0.86, px / 3.6) * bandAA(fract(a / 1.6), 0.03, 0.97, px / 1.6);
      float r = hash12(id + seed * 31.0);
      float lit = step(0.55, r) * (0.22 + 0.3 * fract(r * 7.0));
      vec3 glassC = room(id, seed + 0.3, lit) * (0.5 + 0.5 * smoothstep(0.7, 0.86, fy)) * (1.0 - fres) + skyRefl(R) * fres * 2.0;
      alb = mix(uFg * 0.13 * (0.8 + 0.4 * n), uFg * 0.01, win);
      emit = glassC * win;
      gloss = mix(10.0, 120.0, win);
    } else alb = uFg * 0.08 * (0.7 + 0.6 * n);
  } else if (m == 2.0) { // brick walk-up: punched windows, sills, brick courses
    if (wall) {
      float fx = fract(a / 2.6), fy = fract(y / 3.0);
      vec2 id = vec2(floor(a / 2.6), floor(y / 3.0));
      float win = bandAA(fx, 0.27, 0.73, px / 2.6) * bandAA(fy, 0.3, 0.84, px / 3.0);
      float sill = bandAA(fx, 0.24, 0.76, px / 2.6) * bandAA(fy, 0.25, 0.3, px / 3.0);
      float row = floor(y / 0.075);
      float bx = fract((a + mod(row, 2.0) * 0.125) / 0.25), by = fract(y / 0.075);
      float mortar = (1.0 - bandAA(bx, 0.05, 0.95, px * 4.0) * bandAA(by, 0.14, 1.0, px * 13.0)) * (1.0 - smoothstep(0.012, 0.03, px));
      float brickVar = hash12(vec2(floor((a + mod(row, 2.0) * 0.125) / 0.25), row));
      vec3 brick = uFg * vec3(1.0, 0.78, 0.66) * 0.13 * (0.75 + 0.4 * brickVar) * (1.0 - mortar * 0.4);
      float r = hash12(id + seed * 77.0);
      float lit = step(0.52, r) * (0.2 + 0.4 * fract(r * 5.0));
      float curtain = smoothstep(0.3, 0.84, fy) * step(0.5, fract(r * 3.0)) * 0.5;
      vec3 glassC = room(id, seed, lit) * (1.0 - curtain) + skyRefl(R) * fres * 2.0;
      alb = mix(mix(brick, uFg * 0.2, sill), uFg * 0.01, win);
      emit = glassC * win;
      gloss = mix(0.0, 100.0, win);
    } else alb = uFg * 0.06 * (0.6 + 0.7 * n);
  } else if (m == 3.0) { // shop fronts at street level, plain wall above
    if (wall) {
      float bay = 4.6, fx = fract(a / bay);
      vec2 id = vec2(floor(a / bay), seed * 50.0);
      float r = hash12(id + 7.0);
      float glass = bandAA(fx, 0.05, 0.95, px / bay) * bandAA(y, 0.4, 3.0, px);
      float signB = bandAA(y, 3.2, 3.95, px) * bandAA(fx, 0.07, 0.93, px / bay);
      float open = step(0.3, r);
      vec3 shelf = room(id, seed, 0.22 + 0.2 * fract(r * 9.0)) * (0.55 + 0.45 * step(0.35, fract(y * 1.4))) * (0.8 + 0.2 * vnoise(vec2(a * 3.0, y * 2.0)));
      vec3 shutter = vec3(0.0);
      alb = uFg * 0.12 * (0.75 + 0.5 * n);
      if (open > 0.5) { emit += shelf * glass * (1.0 - fres) + skyRefl(R) * fres * glass * 2.0; alb = mix(alb, uFg * 0.01, glass); gloss = glass * 110.0; }
      else alb = mix(alb, uFg * 0.16 * (0.65 + 0.35 * step(0.5, fract(y / 0.1))), glass);
      float r2 = hash12(id + 13.0);
      if (r2 > 0.4) {
        vec2 g = floor(vec2((a - floor(a / bay) * bay) * 3.2, (y - 3.2) * 6.0));
        float letters = step(0.42, hash12(g + id)) * bandAA(y, 3.3, 3.85, px) * bandAA(fx, 0.16, 0.84, px / bay);
        float flick = 0.75 + 0.25 * step(0.08, fract(sin(uTime * 7.0 + r2 * 60.0) * 43.0));
        emit += mix(uFg, uAccent, step(0.65, r2)) * letters * flick * (0.9 + uBass * 0.5);
      }
      alb = mix(alb, uFg * 0.04, signB);
      if (y > 4.3) { // upper floors of low-rises: sparse windows
        float fy = fract(y / 3.0); vec2 wid = vec2(floor(a / 3.0), floor(y / 3.0));
        float w2 = bandAA(fract(a / 3.0), 0.3, 0.7, px / 3.0) * bandAA(fy, 0.3, 0.8, px / 3.0);
        float rr = hash12(wid + seed * 21.0);
        emit += room(wid, seed, step(0.6, rr) * 0.3) * w2;
        alb = mix(alb, uFg * 0.01, w2);
      }
    } else alb = uFg * 0.06 * (0.6 + 0.7 * n);
  } else if (m == 4.0) { // roof gear, tanks
    alb = uFg * 0.1 * (0.7 + 0.5 * n) * (wall ? (0.8 + 0.2 * step(0.5, fract(fu.y * 6.0))) : 1.0);
    gloss = 12.0;
  } else if (m == 5.0) { // sidewalk slab: tiles, curb edge
    vec2 e = (0.5 - abs(vLoc.xz)) * vSz.xz;
    float curb = 1.0 - step(0.3, min(e.x, e.y));
    if (wall) alb = uFg * 0.2 * (0.8 + 0.3 * n);
    else {
      vec2 t = fract(vW.xz / 1.5);
      float joint = (1.0 - bandAA(t.x, 0.02, 0.98, px) * bandAA(t.y, 0.02, 0.98, px)) * (1.0 - smoothstep(0.02, 0.06, px));
      alb = uFg * (0.085 + 0.03 * vnoise(vW.xz * 2.0) + 0.02 * hash12(floor(vW.xz / 1.5))) * (1.0 - joint * 0.35);
      alb = mix(alb, uFg * 0.2, curb);
    }
    gloss = 6.0;
  } else if (m == 6.0) { // low barricade plank: retro-reflective stripes
    float s = step(0.5, fract((fu.x + fu.y) * 2.2));
    alb = mix(uFg * 0.3, uAccent * 0.35, s);
    emit = mix(uFg, uAccent, s) * 0.08;
    gloss = 30.0;
  } else if (m == 7.0) { // dumpster
    alb = uFg * vec3(0.55, 0.75, 0.6) * 0.13 * (0.7 + 0.6 * n) * (wall ? 0.8 + 0.2 * step(0.5, fract(fu.x * 3.0)) : 1.0);
    gloss = 25.0;
  } else if (m == 8.0) { // car paint
    float r = fract(seed * 3.7);
    vec3 paint = uFg * mix(vec3(0.9, 0.95, 1.0), vec3(1.0, 0.85, 0.75), step(0.5, fract(seed * 7.1))) * (0.03 + 0.2 * r * r);
    alb = paint; gloss = 90.0;
    emit = skyRefl(R) * fres * 2.5;
  } else if (m == 9.0) { // cabin: glass with pillars
    if (wall) {
      float w = bandAA(fu.y, -0.24, 0.27, px) * bandAA(abs(N.x) > 0.5 ? vLoc.z : vLoc.x, -0.42, 0.42, px / max(vSz.x, vSz.z));
      alb = mix(uFg * 0.06, uFg * 0.008, w);
      emit = skyRefl(R) * fres * 3.0 * w;
      gloss = mix(60.0, 150.0, w);
    } else { alb = uFg * 0.08; gloss = 80.0; }
  } else if (m == 10.0) { // metal: poles, wheels, bins
    alb = uFg * (seed < 0.3 ? 0.03 : 0.08);
    gloss = seed < 0.3 ? 8.0 : 35.0;
  } else if (m == 11.0) { // lamp head: the bulb faces down
    emit = N.y < -0.5 ? uLampCol * 5.0 * uLampGain : uLampCol * 0.15;
    alb = uFg * 0.05;
  } else if (m == 12.0) { // traffic light housing with three lamps
    alb = uFg * 0.03;
    if (wall) {
      float cyc = mod(uTime + seed * 12.0, 12.0);
      vec3 cols[3]; cols[0] = uAccent; cols[1] = uFg * vec3(1.0, 0.72, 0.32); cols[2] = uFg * vec3(0.45, 1.0, 0.72);
      float on[3]; on[0] = step(7.0, cyc); on[1] = step(5.5, cyc) * (1.0 - step(7.0, cyc)); on[2] = 1.0 - step(5.5, cyc);
      for (int k = 0; k < 3; k++) {
        vec2 c = vec2(0.0, 0.34 - float(k) * 0.34);
        float d = length(fu - c);
        float bulb = 1.0 - smoothstep(0.1, 0.12, d);
        emit += cols[k] * bulb * (0.06 + on[k] * 2.2);
      }
    }
  } else if (m == 13.0) { // small emitters: head/tail lights, warning beacons
    if (seed < 1.0) emit = uFg * seed * 3.0;
    else if (seed < 2.0) emit = uAccent * (0.25 + (seed - 1.0) * 2.5);
    else emit = uAccent * 3.0 * step(0.82, fract(uTime * 0.6 + hash12(floor(vW.xz)) ));
    alb = uFg * 0.05;
  } else if (m == 14.0) { // billboard
    alb = uFg * 0.04;
    if (abs(N.z) > 0.5) {
      vec2 uv = vLoc.xy + 0.5;
      float frame = 1.0 - bandAA(uv.x, 0.03, 0.97, 0.005) * bandAA(uv.y, 0.06, 0.94, 0.01);
      vec2 g = floor(vec2(uv.x * 14.0 - uTime * 0.6, uv.y * 5.0));
      float art = mix(0.25 + 0.75 * smoothstep(0.0, 1.0, uv.y), step(0.55, hash12(g + seed * 9.0)), step(0.45, uv.y) * step(uv.y, 0.75));
      emit = mix(uFg, uAccent, step(0.5, seed)) * art * (1.0 - frame) * (0.7 + uBass * 0.6);
    }
  } else if (m == 15.0) { // parapet / trim
    alb = uFg * 0.15 * (0.75 + 0.4 * n);
  }
  vec3 specC; vec3 Lc = light(vW, N, V, gloss, specC);
  vec3 col = alb * Lc + specC * specK * (gloss > 0.0 ? 1.0 : 0.0) + emit;
  col += uAccent * vInfo.z * 1.6; // pop-up flash
  gl_FragColor = vec4(fogged(col, vD, y) * uOpacity, 0.0);
}`;

/** asphalt: grain, patches, cracks, worn markings, zebra crossings, manholes, puddles that mirror the lamps */
export const GROUND_VERT = /* glsl */ `
varying vec3 vW; varying float vD;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv; }`;
export const GROUND_FRAG = /* glsl */ `
${COMMON}
varying vec3 vW; varying float vD;
float lineAA(float v, float w, float px){ return 1.0 - smoothstep(w - px, w + px, abs(v)); }
void main(){
  vec2 g = vW.xz - floor(vW.xz / BLK + 0.5) * BLK;
  vec2 a = abs(g);
  bool onX = a.x < CURB, onZ = a.y < CURB; // onX: street running along z
  float px = max(fwidth(vW.x), fwidth(vW.z));
  float alb = 0.05 * (0.75 + 0.3 * vnoise(vW.xz * 0.6) + 0.18 * vnoise(vW.xz * 3.3) + 0.1 * hash12(floor(vW.xz * 18.0)));
  alb *= mix(1.0, 0.72, smoothstep(0.6, 0.64, vnoise(vW.xz * 0.11 + 7.0)));          // repaired patches
  float cr = abs(vnoise(vW.xz * 0.8 + 3.0) - 0.5);
  alb *= 1.0 - (1.0 - smoothstep(0.0, 0.014 + px * 0.4, cr)) * 0.55;                  // cracks
  float paint = 0.0;
  float worn = 0.55 + 0.45 * smoothstep(0.2, 0.65, vnoise(vW.xz * 1.7 + 11.0));
  if (onX && !onZ) {
    paint += lineAA(a.x - 1.5, 0.06, px) * step(fract(vW.z / 9.0), 0.33);              // lane dividers
    paint += lineAA(a.x - 4.0, 0.07, px);                                              // parking lane edge
  }
  if (onZ && !onX) {
    paint += lineAA(a.y - 1.5, 0.06, px) * step(fract(vW.x / 9.0), 0.33);
    paint += lineAA(a.y - 4.0, 0.07, px);
  }
  if (onX && a.y > CURB + 0.6 && a.y < CURB + 3.4) paint += step(0.5, fract(vW.x * 1.25)) * step(a.x, 4.6); // zebra
  if (onZ && a.x > CURB + 0.6 && a.x < CURB + 3.4) paint += step(0.5, fract(vW.z * 1.25)) * step(a.y, 4.6);
  if (onX && !onZ) paint += lineAA(a.y - (CURB + 4.2), 0.2, px) * step(a.x, 4.0) * step(0.0, g.x * sign(g.y)); // stop line
  if (onZ && !onX) paint += lineAA(a.x - (CURB + 4.2), 0.2, px) * step(a.y, 4.0) * step(0.0, -g.y * sign(g.x));
  paint = clamp(paint, 0.0, 1.0) * worn;
  // manholes mid-block on the centre line
  vec2 mh = vec2(onX ? g.x : g.y, (onX ? vW.z : vW.x) - (floor(((onX ? vW.z : vW.x) - 20.0) / BLK + 0.5) * BLK + 20.0));
  float md = length(mh);
  float manhole = (1.0 - smoothstep(0.38, 0.38 + px, md)) * (onX != onZ ? 1.0 : 0.0);
  alb = mix(alb, 0.035 + 0.02 * step(0.5, fract(mh.x * 6.0 + mh.y * 6.0)), manhole);
  alb += manhole * lineAA(md - 0.36, 0.025, px) * 0.05;
  float wet = smoothstep(0.6, 0.7, vnoise(vW.xz * 0.16 + 13.0));
  vec3 N = vec3(0.0, 1.0, 0.0), V = normalize(cameraPosition - vW);
  N = normalize(N + vec3(vnoise(vW.xz * 4.0 + uTime * 0.6) - 0.5, 0.0, vnoise(vW.xz * 4.0 - uTime * 0.5 + 9.0) - 0.5) * wet * 0.06); // ripples
  vec3 specC; vec3 Lc = light(vW, N, V, mix(4.0, 160.0, wet), specC);
  vec3 alb3 = uFg * mix(alb, 0.6, paint * 0.55) * (1.0 - wet * 0.45);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 col = alb3 * Lc + specC * mix(0.1, 0.7, wet) + skyRefl(reflect(-V, N)) * fres * wet * 3.0;
  col += uFg * paint * 0.012 * (1.0 + uKick * 2.0); // paint catches stray light
  gl_FragColor = vec4(fogged(col, vD, 0.0) * uOpacity, 0.0);
}`;

/** night sky: dark zenith, city glow at the horizon, low clouds lit from below */
export const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition); vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
export const SKY_FRAG = /* glsl */ `
${COMMON}
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = uFg * (0.004 + 0.05 * pow(1.0 - h, 7.0)) + uLampCol * 0.02 * pow(1.0 - h, 12.0);
  vec2 p = d.xz / (d.y + 0.12) * 1.6;
  float cl = smoothstep(0.45, 0.85, fbm(p + uTime * 0.01));
  col += uLampCol * cl * 0.018 * (1.0 - h * 0.7);
  gl_FragColor = vec4(col * uOpacity, 0.0);
}`;
