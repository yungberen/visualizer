import { HASH } from '../glsl';

const SKY = /* glsl */ `
uniform vec3 uInks[5], uSkyA, uSkyB, uDeep, uSun, uEye; uniform float uNight, uTime, uBase, uKick;
vec3 sky(vec3 d){
  float h = smoothstep(0.0, 0.7, d.y + 0.08); vec3 c = mix(uSkyB, uSkyA, h);
  c = mix(c, uDeep, smoothstep(0.02, -0.5, d.y));
  float s = max(dot(d, normalize(vec3(uSun.x, uSun.y * 0.35, uSun.z))), 0.0);
  c = mix(c, vec3(1.0, 0.96, 0.86), smoothstep(0.9925, 0.9935, s) + 0.28 * pow(s, 14.0));
  return mix(c, c * vec3(0.05, 0.07, 0.17) + vec3(0.004, 0.006, 0.02), uNight);
}`;

export const SKY_FRAG = /* glsl */ `
varying vec2 vUv; uniform vec3 uCamX, uCamY, uCamZ; uniform float uTan, uAspect;
${HASH}${SKY}
void main(){
  vec2 uv = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0) * uTan; vec3 d = normalize(uCamZ + uv.x * uCamX + uv.y * uCamY);
  vec3 c = sky(d);
  if (uNight > 0.01) { vec2 q = floor(vec2(atan(d.z, d.x) * 260.0, d.y * 420.0)); c += uInks[0] * step(0.9975, hash21(q)) * hash21(q + 3.0) * uNight; }
  gl_FragColor = vec4(c, 1.0);
}`;

/** Towers and pads. aRow: 0 = pad, 1 = the shaft under it */
export const TOWN_VERT = /* glsl */ `
attribute vec4 aPos;   // pad centre, seconds since it was built
attribute vec4 aFace;  // which way it looks, seconds since a ball hit it
attribute vec4 aLook;  // random, wall, colour, free
uniform float uPart, uRound;
varying vec3 vP, vN, vL; varying float vHit; flat varying vec4 vLook; flat varying float vTop;
void main(){
  float born = aPos.w, grow = born <= 0.0 ? 0.0 : 1.0 - exp(-born * 11.0) * cos(born * 26.0);
  float wall = aLook.y, isRound = step(aLook.x, 0.5) * (1.0 - wall), hide = uRound > 0.5 ? 1.0 - isRound : isRound;
  float dip = exp(-aFace.w * 7.0) * sin(min(aFace.w * 24.0, 60.0)) * 0.3;
  vec3 n = normalize(aFace.xyz), p, m; vL = position;
  float fat = 0.85 + 0.4 * fract(aLook.x * 7.3);
  if (uPart > 1.5) hide = uRound > 0.5 ? step(0.5, fract(aLook.x * 17.0)) : step(fract(aLook.x * 17.0), 0.5);
  if (uPart < 0.5) {
    vec3 x = normalize(abs(n.y) > 0.95 ? cross(n, vec3(0, 0, 1)) : cross(vec3(0, 1, 0), n)), z = cross(x, n);
    mat3 M = mat3(x, n, z); float s = grow * (wall > 0.5 ? 1.15 : 0.95 * fat + 0.25) * (1.0 + 0.22 * exp(-aFace.w * 9.0));
    p = M * (position * vec3(s, 1.0, s)) + aPos.xyz - n * dip; m = M * normal; vTop = 1.0;
  } else if (uPart > 1.5) {
    // the house next door: lower, with a roof
    float a = fract(aLook.x * 31.0) * 6.283, w = 0.62 + 0.5 * fract(aLook.x * 53.0), top = aPos.y - 2.6 - 3.5 * fract(aLook.x * 71.0) - max(0.0, 1.0 - grow) * 16.0, roof = step(2.5, uPart);
    p = position * mix(vec3(w, 1.0, w), vec3(w * 1.18, w * 1.7, w * 1.18), roof) + vec3(aPos.x + cos(a) * 1.75, top, aPos.z + sin(a) * 1.75); m = normal; vTop = top;
  } else {
    // the shaft stands upright whatever its pad does, and comes up out of the haze
    float w = (wall > 0.5 ? 0.8 : fat * 0.92) * mix(0.72, 1.0, smoothstep(0.0, 1.6, -position.y)), top = aPos.y - 0.32 - max(0.0, 1.0 - grow) * 14.0 - max(dip, 0.0) * 0.8;
    vec3 off = -n * 0.3; off.y = 0.0;
    p = vec3(position.x * w, position.y + top, position.z * w) + vec3(aPos.x, 0.0, aPos.z) + off; m = normal; vTop = top;
  }
  if (hide > 0.5) p = vec3(0.0, -1e4, 0.0);
  vP = p; vN = m; vHit = aFace.w; vLook = aLook;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const SHADE = /* glsl */ `
uniform sampler2D tShadow; uniform mat4 uSunMat;
float shade(vec3 p, vec3 n){
  vec3 s = (uSunMat * vec4(p + n * 0.06, 1.0)).xyz * 0.5 + 0.5; if (any(greaterThan(abs(s - 0.5), vec3(0.499)))) return 1.0;
  float l = 0.0; vec2 px = 1.3 / vec2(textureSize(tShadow, 0));
  for (int i = 0; i < 9; i++) l += step(s.z - 0.0015, texture2D(tShadow, s.xy + vec2(i % 3 - 1, i / 3 - 1) * px).r);
  return l / 9.0;
}`;

export const TOWN_FRAG = /* glsl */ `
varying vec3 vP, vN, vL; varying float vHit; flat varying vec4 vLook; flat varying float vTop;
uniform float uPart, uHigh;
${HASH}${SKY}${SHADE}
void main(){
  vec3 n = normalize(vN), V = normalize(uEye - vP); float hit = exp(-vHit * 5.0), depth = uBase - vP.y;
  int k = int(vLook.z); vec3 wallC = k == 0 ? uInks[0] : k == 1 ? mix(uInks[2], uInks[0], 0.35) : k == 2 ? mix(uInks[3], uInks[0], 0.3) : mix(uInks[4], uInks[0], 0.3);
  vec3 base = wallC, lamp = vec3(0.0);
  if (uPart < 0.5) {
    float r = max(abs(vL.x), abs(vL.z)), rr = length(vL.xz);
    base = mix(uInks[0], k == 1 ? uInks[3] : k == 2 ? uInks[4] : uInks[2], step(0.62, vLook.y < 0.5 ? rr : r));
    lamp = mix(uInks[2], uInks[3], 0.5) * hit * mix(0.5, 1.6, uNight);
  } else if (uPart > 2.5) {
    base = k == 0 ? uInks[2] : k == 1 ? uInks[4] : k == 2 ? uInks[1] : uInks[3];
    base *= 0.9 + 0.1 * step(0.5, fract(vL.y * 7.0));
  } else {
    float down = vTop - vP.y, side = abs(n.x) > abs(n.z) ? vL.z : vL.x, ang = abs(n.x) > 0.99 || abs(n.z) > 0.99 ? side * 1.6 : atan(vL.z, vL.x) * 1.27;
    // cornice, then floors of arched windows
    base = mix(base, uInks[0], smoothstep(0.02, 0.0, abs(down - 1.75) - 0.12));
    vec2 g = vec2(ang * 1.25, (down - 2.4) / 1.5), id = floor(g), q = fract(g) - 0.5; q.x *= 0.8; q.y = -q.y;
    float w = length(vec2(q.x, max(q.y - 0.02, 0.0))) - 0.17; w = max(w, -q.y - 0.3);
    float aa = fwidth(w) + 1e-3, on = smoothstep(aa, -aa, w) * step(0.0, down - 2.4) * step(0.35, hash21(id + vLook.x * 91.0)) * (1.0 - smoothstep(0.15, 0.6, aa * 4.0));
    base = mix(base, uInks[1], on * 0.85);
    float lit = step(0.45 - 0.3 * uHigh, hash21(id * 1.7 + vLook.x * 37.0));
    lamp = vec3(1.0, 0.72, 0.35) * on * lit * uNight * (1.5 + uKick) + uInks[3] * hit * 0.4 * exp(-down * 0.35);
    base *= 1.0 - 0.3 * smoothstep(0.9, 0.0, down) * step(uPart, 1.5);
  }
  float sun = max(dot(n, uSun), 0.0) * shade(vP, n);
  vec3 cool = mix(uSkyA, vec3(1.0), 0.35);
  vec3 day = base * (cool * (0.42 + 0.16 * n.y) + vec3(1.0, 0.93, 0.82) * 0.68 * sun);
  vec3 col = mix(day, base * vec3(0.10, 0.13, 0.26) * (0.6 + 0.8 * sun + 0.3 * n.y), uNight) + lamp;
  // the town stands in haze
  float d = length(uEye - vP), haze = clamp(1.0 - exp(-max(depth - 7.0, 0.0) * 0.07) + 1.0 - exp(-d * d * 0.000022), 0.0, 1.0);
  col = mix(col, sky(-V), haze);
  gl_FragColor = vec4(col, 1.0);
}`;

export const BALL_VERT = /* glsl */ `
attribute vec4 aBall;  // place, size
attribute vec4 aMove;  // velocity, kind: 0 ball, 1 leader, 2 trail dot
varying vec3 vP, vN; flat varying vec2 vKind;
void main(){
  float s = length(aMove.xyz); vec3 d = s > 0.01 ? aMove.xyz / s : vec3(0, 1, 0), p = position;
  float k = aMove.w > 1.5 ? 0.0 : min(s * 0.016, 0.35), a = dot(p, d);
  p += d * a * k - (p - d * a) * k * 0.4;
  vN = normalize(normal); vP = p * aBall.w + aBall.xyz; vKind = vec2(aMove.w, float(gl_InstanceID));
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;

export const BALL_FRAG = /* glsl */ `
varying vec3 vP, vN; flat varying vec2 vKind;
${SKY}${SHADE}
void main(){
  vec3 n = normalize(vN), V = normalize(uEye - vP), r = reflect(-V, n);
  int c = int(mod(vKind.y, 3.0)); vec3 base = vKind.x > 1.5 ? uInks[2] : vKind.x > 0.5 || c == 0 ? uInks[2] : c == 1 ? uInks[3] : uInks[4];
  float sun = max(dot(n, uSun), 0.0), f = 0.05 + 0.6 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
  vec3 col = base * (0.42 + 0.14 * n.y + 0.62 * sun) + sky(r) * f + pow(max(dot(r, uSun), 0.0), 90.0) * 0.8;
  col = mix(col, base * (0.9 + 0.8 * uKick) + f * 0.4, uNight * 0.9);
  if (vKind.x > 1.5) col = mix(base, base * 1.3, uNight);
  gl_FragColor = vec4(col, 1.0);
}`;
