import * as THREE from 'three';
import { Pass } from '../pass';
import { CAMMAP, HASH } from '../glsl';

const FRAG = /* glsl */ `
precision highp sampler2DArray;
varying vec2 vUv;
uniform sampler2D tVideo, tMask;
uniform sampler2DArray tMaskHist;
uniform float uOpacity, uEcho, uHead, uDepth, uHasMask, uTime, uKick, uHigh;
uniform vec3 uFg, uAccent, uAccent2;
${HASH}
${CAMMAP}
float histMask(vec2 suv, float delay){
  float layer = mod(uHead - delay + uDepth, uDepth);
  return texture(tMaskHist, vec3(camUV(suv, true), layer)).r;
}
float edgeAt(vec2 suv, float delay){
  float e = 0.006;
  float m = histMask(suv, delay);
  float n = (histMask(suv + vec2(e, 0.0), delay) + histMask(suv - vec2(e, 0.0), delay) + histMask(suv + vec2(0.0, e), delay) + histMask(suv - vec2(0.0, e), delay)) * 0.25;
  return clamp(abs(m - n) * 4.0, 0.0, 1.0);
}
void main(){
  vec3 col = vec3(0.0);
  if (uOpacity > 0.001) {
    float l = luma(texture(tVideo, camUV(vUv, false)).rgb);
    l = smoothstep(0.12, 0.85, l);
    l = floor(l * 6.0 + hash21(vUv * 800.0) * 0.6) / 6.0; // posterized, lightly dithered
    float m = uHasMask > 0.5 ? texture(tMask, camUV(vUv, true)).r : 1.0;
    col += uFg * l * mix(0.18, 0.9, m) * uOpacity;
    if (uHasMask > 0.5) {
      float e = 0.004;
      float n = (texture(tMask, camUV(vUv + vec2(e, 0.0), true)).r + texture(tMask, camUV(vUv - vec2(e, 0.0), true)).r
        + texture(tMask, camUV(vUv + vec2(0.0, e), true)).r + texture(tMask, camUV(vUv - vec2(0.0, e), true)).r) * 0.25;
      col += uAccent * clamp(abs(m - n) * 6.0, 0.0, 1.0) * uOpacity * (0.6 + uKick);
    }
  }
  if (uEcho > 0.001 && uHasMask > 0.5) {
    for (int k = 1; k <= 3; k++) {
      float fk = float(k);
      float delay = fk * 6.0;
      vec2 off = vec2(fk * 0.012 * sin(uTime * 0.5 + fk), fk * 0.004);
      float e = edgeAt(vUv + off, delay);
      vec3 tint = mix(uAccent, uAccent2, fk / 3.0);
      col += tint * e * uEcho * (1.1 - fk * 0.25);
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`;

/** Mono posterized camera image, silhouette outline and time-echo ghosts (screen space). */
export class CameraLayer {
  readonly pass: Pass;
  constructor() {
    this.pass = new Pass(
      FRAG,
      {
        tVideo: { value: null },
        tMask: { value: null },
        tMaskHist: { value: null },
        uOpacity: { value: 0 },
        uEcho: { value: 0 },
        uHead: { value: 0 },
        uDepth: { value: 24 },
        uHasMask: { value: 0 },
        uTime: { value: 0 },
        uKick: { value: 0 },
        uHigh: { value: 0 },
        uFg: { value: new THREE.Color() },
        uAccent: { value: new THREE.Color() },
        uAccent2: { value: new THREE.Color() },
        uCamMap: { value: new THREE.Vector4(1, 1, 1, 0) },
      },
      { blending: THREE.AdditiveBlending, transparent: true },
    );
  }
  get u() {
    return this.pass.u;
  }
  dispose() {
    this.pass.dispose();
  }
}
