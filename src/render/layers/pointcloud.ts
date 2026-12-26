import * as THREE from 'three';
import { HASH } from '../glsl';

const COLS = 320;
const ROWS = 180;

const VERT = /* glsl */ `
attribute vec2 cell;
uniform sampler2D tSrc; uniform float uDepth, uBass, uTime, uAspect, uMirror, uHasSrc, uKick;
varying float vL;
${HASH}
void main(){
  vec2 uv = cell;
  vec2 suv = vec2(uMirror > 0.5 ? 1.0 - uv.x : uv.x, uv.y);
  float l;
  if (uHasSrc > 0.5) l = luma(texture(tSrc, suv).rgb);
  else { // no source: slow interference pattern
    vec2 q = (uv - 0.5) * vec2(uAspect, 1.0) * 6.0;
    l = 0.5 + 0.5 * sin(length(q) * 2.0 - uTime * 1.5) * cos(q.x * 0.7 + uTime * 0.4);
    l *= l;
  }
  vL = l;
  vec3 p = vec3((uv.x * 2.0 - 1.0) * uAspect, uv.y * 2.0 - 1.0, (l - 0.35) * uDepth * (1.0 + uBass * 0.8));
  p.z += (hash21(cell * 91.0 + floor(uTime * 12.0)) - 0.5) * uKick * 0.25;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = step(0.08, l) * (1.0 + l * 3.0) * 2.4 / max(0.4, -mv.z);
}`;

const FRAG = /* glsl */ `
uniform vec3 uFg, uAccent; uniform float uOpacity;
varying float vL;
void main(){
  vec3 c = mix(uFg, uAccent * 1.3, smoothstep(0.7, 0.95, vL));
  gl_FragColor = vec4(c * vL * uOpacity, 1.0);
}`;

/** The camera image (or a fallback pattern) as a luminance-displaced 3D point grid. */
export class PointCloud {
  readonly points: THREE.Points;
  private mat: THREE.ShaderMaterial;

  constructor() {
    const cells = new Float32Array(COLS * ROWS * 2);
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        const i = (y * COLS + x) * 2;
        cells[i] = (x + 0.5) / COLS;
        cells[i + 1] = (y + 0.5) / ROWS;
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('cell', new THREE.BufferAttribute(cells, 2));
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COLS * ROWS * 3), 3));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        tSrc: { value: null },
        uDepth: { value: 1.2 },
        uBass: { value: 0 },
        uKick: { value: 0 },
        uTime: { value: 0 },
        uAspect: { value: 16 / 9 },
        uMirror: { value: 1 },
        uHasSrc: { value: 0 },
        uFg: { value: new THREE.Color() },
        uAccent: { value: new THREE.Color() },
        uOpacity: { value: 1 },
      },
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
  }

  get u() {
    return this.mat.uniforms;
  }

  dispose() {
    this.mat.dispose();
    this.points.geometry.dispose();
  }
}
