import * as THREE from 'three';
import { SPECTRUM_BINS } from '../../audio/audioEngine';

const ROWS = 160;

const VERT = /* glsl */ `
attribute vec2 cell; // x: bin 0..1 across, y: row 0..ROWS-1 (0 = nearest)
uniform sampler2D tSpec; uniform float uHead, uRows, uHeight, uBass;
varying float vH; varying float vFade;
void main(){
  float across = cell.x * 2.0 - 1.0;
  float bin = abs(across);                    // low frequencies in the middle valley
  float row = mod(uHead - cell.y + uRows, uRows);
  float h = texture(tSpec, vec2(bin * 0.98 + 0.01, (row + 0.5) / uRows)).r;
  h = pow(h, 1.6) * (0.6 + bin * 0.8);
  vH = h;
  vec3 p = vec3(across * 7.0, h * uHeight * (1.0 + uBass * 0.4), -cell.y * 0.16);
  vFade = smoothstep(uRows, uRows * 0.35, cell.y) * smoothstep(0.0, 4.0, cell.y);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = 2.0;
}`;

const FRAG = /* glsl */ `
uniform vec3 uFg, uAccent; uniform float uOpacity;
varying float vH; varying float vFade;
void main(){
  vec3 c = mix(uFg * 0.55, uAccent * 1.6, smoothstep(0.45, 0.9, vH));
  gl_FragColor = vec4(c * vFade * uOpacity * (0.25 + vH * 1.4), 1.0);
}`;

/** Rolling spectrogram displaced into an endless landscape; the camera flies over it. */
export class Terrain {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.05, 100);
  private tex: THREE.DataTexture;
  private data: Float32Array;
  private head = 0;
  private mat: THREE.ShaderMaterial;
  private t = 0;

  constructor() {
    this.data = new Float32Array(SPECTRUM_BINS * ROWS);
    this.tex = new THREE.DataTexture(this.data, SPECTRUM_BINS, ROWS, THREE.RedFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    this.tex.wrapT = THREE.RepeatWrapping;
    this.tex.needsUpdate = true;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        tSpec: { value: this.tex },
        uHead: { value: 0 },
        uRows: { value: ROWS },
        uHeight: { value: 1.4 },
        uBass: { value: 0 },
        uFg: { value: new THREE.Color() },
        uAccent: { value: new THREE.Color() },
        uOpacity: { value: 1 },
      },
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
    const COLS = 96;
    const cells: number[] = [];
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS - 1; c++) cells.push(c / (COLS - 1), r, (c + 1) / (COLS - 1), r);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('cell', new THREE.Float32BufferAttribute(cells, 2));
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((cells.length / 2) * 3), 3));
    const lines = new THREE.LineSegments(lineGeo, this.mat);
    lines.frustumCulled = false;
    this.scene.add(lines);
    const pts: number[] = [];
    for (let r = 0; r < ROWS; r += 2) for (let c = 0; c < COLS; c++) pts.push(c / (COLS - 1), r);
    const ptGeo = new THREE.BufferGeometry();
    ptGeo.setAttribute('cell', new THREE.Float32BufferAttribute(pts, 2));
    ptGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((pts.length / 2) * 3), 3));
    const points = new THREE.Points(ptGeo, this.mat);
    points.frustumCulled = false;
    this.scene.add(points);
  }

  update(spectrum: Float32Array, dt: number, bass: number, energy: number, aspect: number, fg: THREE.Color, accent: THREE.Color, opacity: number) {
    this.head = (this.head + 1) % ROWS;
    this.data.set(spectrum, this.head * SPECTRUM_BINS);
    this.tex.needsUpdate = true;
    const u = this.mat.uniforms;
    u.uHead.value = this.head;
    u.uBass.value = bass;
    u.uFg.value.copy(fg);
    u.uAccent.value.copy(accent);
    u.uOpacity.value = opacity;
    this.t += dt * (0.25 + energy * 0.5);
    const c = this.camera;
    c.aspect = aspect;
    c.position.set(Math.sin(this.t * 0.5) * 1.2, 1.1 + Math.sin(this.t * 0.31) * 0.35, 1.2);
    c.lookAt(Math.sin(this.t * 0.4) * 0.8, 0.2, -12);
    c.rotation.z += Math.sin(this.t * 0.27) * 0.08;
    c.updateProjectionMatrix();
  }

  dispose() {
    this.tex.dispose();
    this.mat.dispose();
    this.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
