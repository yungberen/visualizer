import { HASH } from '../../render/glsl';

/** particle budget: dust motes, vortex debris spiralling into the nozzle, fluff burst out of the bin on a drop */
export const DUST = 1600;
export const VORTEX = 900;
export const BURST = 300;

/**
 * Procedural particles, no CPU state: every position is a function of time and a per-particle seed.
 * Projected like the raymarch (rectilinear, or equidistant fisheye for the security camera) and occluded by its depth.
 */
export const PART_VERT = /* glsl */ `
attribute vec4 seed;
uniform float uTime, uSuck, uR, uBurstT, uPx, uFish, uAspect, uFov, uKind0, uKind1;
uniform vec3 uNozzle, uBin, uLamp;
varying vec3 vCol;
varying float vDist;
${HASH}

void main(){
  float id = position.x, s1 = seed.x, s2 = seed.y, s3 = seed.z, s4 = seed.w;
  vec3 p; vec3 col; float size;
  if (id < uKind0) { // dust drifting through the room, lit where the bulb reaches
    p = vec3((s1 * 2.0 - 1.0) * 4.5, 0.1 + s2 * 3.0, (s3 * 2.0 - 1.0) * 4.5);
    p += 0.25 * vec3(sin(uTime * 0.21 + s4 * 40.0), 0.5 * sin(uTime * 0.13 + s1 * 30.0), cos(uTime * 0.17 + s2 * 50.0));
    vec3 lp = p - uLamp;
    float cone = smoothstep(0.2, -0.2, length(lp.xz) - 0.3 - max(-lp.y, 0.0) * 0.55);
    float glow = 0.06 + 2.2 * exp(-length(lp) * 1.1) + cone * 0.9;
    float tw = 0.6 + 0.4 * sin(uTime * (2.0 + s4 * 5.0) + s1 * 60.0);
    col = vec3(1.0, 0.85, 0.65) * glow * tw;
    size = 0.006 + 0.008 * s4;
  } else if (id < uKind1) { // debris on a shrinking spiral into the nozzle
    float ph = fract(uTime * (0.35 + 0.7 * s1) * (0.4 + uSuck) + s2);
    float r = mix(uR * (0.8 + 0.6 * s3), 0.02, pow(ph, 1.4));
    float a = s3 * 6.2832 + ph * (10.0 + 6.0 * s4) * (0.6 + uSuck);
    p = uNozzle + vec3(cos(a) * r, mix(0.02 + s4 * 0.5, 0.03, ph), sin(a) * r);
    col = vec3(0.8, 0.78, 0.74) * (0.25 + 0.9 * uSuck) * smoothstep(0.0, 0.15, ph) * (1.0 - ph * 0.5);
    size = 0.004 + 0.006 * s1;
  } else { // fluff bursting out of the bin, falling back to the floor
    float t = uBurstT;
    vec3 dir = normalize(vec3(s1 - 0.5, 0.3 + s2, s3 - 0.5));
    float sp = 1.5 + 3.5 * s4;
    p = uBin + dir * sp * t + vec3(0.0, -2.2 * t * t, 0.0);
    p.y = max(p.y, 0.01);
    float on = t >= 0.0 ? 1.0 - smoothstep(1.0, 2.2, t) : 0.0;
    col = mix(vec3(1.0, 0.9, 0.8), vec3(1.0, 0.5, 0.4), s1) * 2.5 * on;
    size = (0.01 + 0.012 * s2) * on;
  }
  vec4 vp = viewMatrix * vec4(p, 1.0);
  vDist = length(vp.xyz);
  vCol = col;
  if (uFish > 0.0) {
    float th = acos(clamp(-vp.z / vDist, -1.0, 1.0));
    vec2 dxy = vp.xy / max(length(vp.xy), 1e-5) * th / uFish;
    gl_Position = vec4(dxy / vec2(uAspect, 1.0), 0.5, 1.0);
    if (th > 1.55) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = max(size * uPx / (vDist * uFish), 1.0);
  } else {
    gl_Position = projectionMatrix * vp;
    gl_PointSize = max(size * uPx / (vDist * tan(uFov * 0.5)), 1.0);
  }
}
`;

export const PART_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uRes;
varying vec3 vCol;
varying float vDist;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.1, length(c));
  float depth = texture2D(tDepth, gl_FragCoord.xy / uRes).a * 20.0;
  if (vDist > depth + 0.03 || a <= 0.0) discard;
  gl_FragColor = vec4(vCol * a, 1.0);
}
`;
