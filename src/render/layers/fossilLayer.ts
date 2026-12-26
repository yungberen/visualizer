import * as THREE from 'three';
import { Pass } from '../pass';
import { CAMMAP, HASH } from '../glsl';
import { FOSSIL, type FossilField } from '../../vision/fossil';

const FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tFossil;
uniform float uOpacity, uTime, uBuild, uCrack;
uniform vec3 uFg, uAccent;
${HASH}
${CAMMAP}
vec4 F(vec2 suv){ return texture(tFossil, camUV(suv, true)); }
void main(){
  vec2 uv = vUv;
  // build-up: the strata tremble
  float tick = floor(uTime * 30.0);
  uv += (vec2(hash21(vec2(tick, 1.7)), hash21(vec2(tick, 9.2))) - 0.5) * uBuild * 0.004;
  vec4 f = F(uv);
  float t = f.r;
  if (t < ${(FOSSIL.capThick * 0.5).toFixed(3)}) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float ageS = f.g * ${FOSSIL.erode.toFixed(1)};

  // relief: thickness as a height field, hard light from the top-left
  float e = 0.004;
  float gx = F(uv + vec2(e, 0.0)).r - F(uv - vec2(e, 0.0)).r;
  float gy = F(uv + vec2(0.0, e)).r - F(uv - vec2(0.0, e)).r;
  vec3 n = normalize(vec3(-gx * 5.0, -gy * 5.0, 1.0));
  float light = clamp(dot(n, normalize(vec3(-0.6, 0.7, 0.45))), 0.0, 1.0);

  // contour lines: iso-lines of thickness, plus the outer rim
  float lv = t * 4.0;
  float w = max(fwidth(lv), 1e-4);
  float toLine = 0.5 - abs(fract(lv) - 0.5);
  float contour = (1.0 - smoothstep(0.0, w * 1.3, toLine)) * step(0.5, lv); // no line at t = 0: the rim draws the edge
  float rim = 1.0 - smoothstep(0.0, max(fwidth(t), 1e-4) * 1.5, abs(t - ${FOSSIL.capThick.toFixed(3)}));
  float lines = max(contour, rim);

  // fresh = accent, hardened = grey stone with grain
  float hard = smoothstep(${FOSSIL.fresh.toFixed(1)}, ${FOSSIL.harden.toFixed(1)}, ageS);
  float grain = hash21(floor(vUv * vec2(640.0, 360.0)));
  vec3 stone = uFg * 0.6 * mix(1.0, 0.55 + grain * 0.6, hard); // 0.35 vanished under the post contrast curve
  vec3 col = mix(uAccent, stone, hard);

  float body = t * (0.2 + light * 0.8) * 0.3; // faint relief fill: lines carry the shape
  vec3 c = col * (body + lines * (0.45 + light * 0.55));
  c *= 1.0 + (1.0 - smoothstep(0.0, ${FOSSIL.fresh.toFixed(1)}, ageS)) * 0.8; // newest trail glows

  // breaking cells flicker in accent; hardened strata flash a white crack on the drop
  float spark = step(0.86, hash21(floor(vUv * vec2(320.0, 180.0)) + floor(uTime * 24.0)));
  c += uAccent * f.b * (lines * 1.5 + spark * 0.8); // lines and sparks, not a solid fill: a flat block reads as a blackout-sized blob
  c += vec3(1.0) * uCrack * hard * lines * step(0.55, hash21(floor(vUv * vec2(48.0, 27.0)) + floor(uTime * 12.0)));

  gl_FragColor = vec4(c * min(uOpacity, 0.7), 1.0);
}`;

/** Draws the FossilField as relief + contour lines (screen space, under the particles). */
export class FossilLayer {
  readonly pass: Pass;
  private tex: THREE.DataTexture | null = null;

  constructor() {
    this.pass = new Pass(
      FRAG,
      {
        tFossil: { value: null },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uBuild: { value: 0 },
        uCrack: { value: 0 },
        uFg: { value: new THREE.Color() },
        uAccent: { value: new THREE.Color() },
        uCamMap: { value: new THREE.Vector4(1, 1, 1, 0) },
      },
      { blending: THREE.AdditiveBlending, transparent: true },
    );
  }

  get u() {
    return this.pass.u;
  }

  get texture() {
    return this.tex;
  }

  upload(field: FossilField) {
    if (!this.tex || this.tex.image.width !== field.w || this.tex.image.height !== field.h) {
      this.tex?.dispose();
      this.tex = new THREE.DataTexture(new Float32Array(field.w * field.h * 4), field.w, field.h, THREE.RGBAFormat, THREE.FloatType);
      this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
      this.u.tFossil.value = this.tex;
    }
    field.packRGBA(this.tex.image.data as Float32Array);
    this.tex.needsUpdate = true;
  }

  dispose() {
    this.tex?.dispose();
    this.pass.dispose();
  }
}
