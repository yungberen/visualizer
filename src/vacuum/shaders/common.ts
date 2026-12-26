import { MICE, ROOM } from '../choreo';

/** uniforms + room constants; every other part reads these */
export const HEADER = /* glsl */ `
#define PI 3.14159265
#define ROOM_H ${ROOM.half.toFixed(2)}
#define ROOM_C ${ROOM.ceiling.toFixed(2)}
#define NMICE ${MICE}
varying vec2 vUv;
uniform vec2 uRes;
uniform float uTime, uOpacity, uFov;
uniform vec3 uCamPos;
uniform mat3 uCamMat;
uniform vec4 uCat;
uniform vec3 uGrip, uBin, uNozzle, uRight;
uniform vec4 uMice[NMICE];
uniform vec4 uMiceS[NMICE];
uniform float uSuck, uKick, uBass, uHigh, uBuild, uDrop, uTrip, uFlicker, uSafe;
uniform vec3 uFg, uAccent, uLamp;
/** fisheye half-angle (rad) for the security camera; 0 = rectilinear */
uniform float uFish;
`;

export const SDF_LIB = /* glsl */ `
float sdSphere(vec3 p, float r){ return length(p) - r; }
float sdCapsule(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - r; }
float sdRoundCone(vec3 p, vec3 a, vec3 b, float r1, float r2){
  vec3 ba = b - a; float l2 = dot(ba, ba), rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1.0 / l2;
  vec3 pa = p - a; float y = dot(pa, ba), z = y - l2;
  vec3 xv = pa * l2 - ba * y; float x2 = dot(xv, xv), y2 = y * y * l2, z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
float sdEllipsoid(vec3 p, vec3 r){ float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / k1; }
float sdRoundBox(vec3 p, vec3 b, float r){ vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float sdCappedCylinder(vec3 p, float h, float r){ vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)); }
float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float smax(float a, float b, float k){ return -smin(-a, -b, k); }
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec2 opU(vec2 a, vec2 b){ return a.x < b.x ? a : b; }
`;
