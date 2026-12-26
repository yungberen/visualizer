import { HASH } from '../glsl';

/**
 * Every surface adds its depth, the far sides with plus and the near sides with minus. What is left
 * is how much of each material a ray went through.
 */
export const THICK_VERT = /* glsl */ `
attribute vec3 aMat, aMove, aPivot; attribute vec4 aAt;  // place, size
uniform sampler2D tBands; uniform float uTime, uSwim, uFlip; uniform vec3 uEye;
varying vec3 vP; varying vec3 vMat;
void main(){
  vec3 p = position; float loud = texelFetch(tBands, ivec2(clamp(int(aMove.y + 0.5), 0, 31), 0), 0).r; int kind = int(aMove.x + 0.5); vMat = aMat;
  if (kind == 1) { float a = uTime * aMove.z, c = cos(a), s = sin(a); vec2 q = p.xy - aPivot.xy; p.xy = aPivot.xy + vec2(c * q.x - s * q.y, s * q.x + c * q.y); }
  else if (kind == 2) p = aPivot + (p - aPivot) * (1.0 + aMove.z * loud);
  else if (kind == 3) p.y += aMove.z * loud * loud;
  else if (kind == 4) vMat *= 0.45 + aMove.z * loud * 0.8;
  p *= aAt.w;
  // something this long bends as it swims
  if (uSwim > 0.0) { float t = smoothstep(-5.0, 7.0, p.x); p.y += uSwim * (t * t * 1.5 * sin(p.x * 0.38 - uTime * 2.1) + 0.25 * sin(uTime * 2.1 - 1.0)); }
  p += aAt.xyz; vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const THICK_FRAG = /* glsl */ `
varying vec3 vP; varying vec3 vMat; uniform vec3 uEye; uniform float uRef;
void main(){ float d = distance(vP, uEye) - uRef; gl_FragColor = vec4(vMat * (gl_FrontFacing ? -d : d), 1.0); }`;

/** Turns thickness into the colours of an airport scanner, or into a film from the hospital */
export const SCAN_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tThick; uniform vec3 uTint, uAccent; uniform float uNight, uTime, uAspect, uScan, uPower, uJolt; uniform vec2 uPx;
${HASH}
vec3 thick(vec2 u){ return max(texture2D(tThick, u).rgb, 0.0); }
void main(){
  vec2 u = vUv; float row = floor(u.y * 240.0);
  // the picture tears for a moment when it is hit hard
  u.x += uJolt * 0.03 * (hash21(vec2(floor(u.y * 26.0), floor(uTime * 24.0))) - 0.5) * step(0.55, hash21(vec2(floor(u.y * 26.0), floor(uTime * 24.0) + 7.0)));
  vec3 t = thick(u), blur = (thick(u + uPx * vec2(2.5, 0.0)) + thick(u - uPx * vec2(2.5, 0.0)) + thick(u + uPx * vec2(0.0, 2.5)) + thick(u - uPx * vec2(0.0, 2.5))) * 0.25;
  t = max(t + (t - blur) * 1.6, 0.0) * uPower;
  // thick things stop getting darker so quickly
  t = 1.9 * (1.0 - exp(-t * 0.62));
  vec3 c = exp(-t.r * vec3(0.10, 0.62, 1.75)) * exp(-t.g * vec3(1.55, 0.34, 1.15)) * exp(-t.b * vec3(2.3, 1.15, 0.30));
  vec3 paper = mix(vec3(0.965, 0.97, 0.975), uTint, 0.10); c *= paper * (0.985 + 0.015 * sin(row * 3.14159)) + 0.012 * (hash21(vec2(gl_FragCoord.xy) + fract(uTime) * 91.0) - 0.5);
  float l = dot(1.0 - exp(-t * vec3(0.75, 1.0, 1.2)), vec3(0.62, 0.72, 0.62)); vec3 film = mix(vec3(0.008, 0.014, 0.03), vec3(0.78, 0.92, 1.0), clamp(pow(l, 0.85) * 1.15, 0.0, 1.2)) + vec3(0.25, 0.10, 0.0) * smoothstep(0.75, 1.2, l);
  film *= 0.9 + 0.1 * sin(row * 3.14159);
  c = mix(c, film, uNight);
  float line = exp(-abs(vUv.x - uScan) * 160.0); c = mix(c, uAccent, line * mix(0.55, 0.3, uNight));
  gl_FragColor = vec4(c, 1.0);
}`;

/** The boxes the machine draws around whatever it thinks it knows */
export const TAG_VERT = /* glsl */ `
attribute vec4 aBox; attribute vec2 aTag;  // middle and half size; which label, how sure
varying vec2 vQ; flat varying vec2 vHalf; flat varying vec2 vTag; uniform vec3 uCamX, uCamY; uniform float uZoom;
void main(){ vQ = position.xy; vHalf = aBox.zw; vTag = aTag; vec2 q = position.xy * aBox.zw; if (position.y > 1.0) q = vec2(-aBox.z + (position.x + 1.0) * 0.95 * uZoom, aBox.w + (position.y - 1.0) * uZoom); gl_Position = projectionMatrix * viewMatrix * vec4(vec3(aBox.xy, 0.0) + uCamX * q.x + uCamY * q.y, 1.0); }`;
export const TAG_FRAG = /* glsl */ `
varying vec2 vQ; flat varying vec2 vHalf; flat varying vec2 vTag; uniform sampler2D tLabels; uniform vec3 uAccent; uniform float uRows, uTime, uZoom;
void main(){
  float show = clamp(vTag.y, 0.0, 1.0), a = 0.0; vec2 d = (1.0 - abs(vQ)) * vHalf, w = vec2(0.022 * uZoom);
  if (vQ.y <= 1.0) {
    // corners first, then the whole frame
    float frame = 1.0 - step(w.x, min(d.x, d.y)), corner = step(1.0 - 0.32 * show, abs(vQ.x)) * step(1.0 - 0.32 * show, abs(vQ.y)); a = frame * max(corner, 0.35 * step(0.7, show)) + 0.05 * show;
  } else {
    float x = (vQ.x + 1.0) * 0.5, y = (vQ.y - 1.04) / 0.27; if (x < 1.0 && y > 0.0 && y < 1.0) { a = step(x, show * 1.4) * texture2D(tLabels, vec2(x, 1.0 - (vTag.x + 1.0 - y) / uRows)).a; }
  }
  gl_FragColor = vec4(uAccent, a * step(0.01, show));
}`;
