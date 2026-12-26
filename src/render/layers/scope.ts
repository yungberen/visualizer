import * as THREE from 'three';

const N = 1024;

/** XY oscilloscope (Lissajous) of the stereo signal; mono falls back to a delayed self-plot. */
export class Scope {
  readonly group = new THREE.Group();
  private pos = new Float32Array(N * 3);
  private attr: THREE.BufferAttribute;
  private lineMat: THREE.LineBasicMaterial;
  private ptMat: THREE.PointsMaterial;
  private spin = 0;

  constructor() {
    const geo = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(this.pos, 3);
    this.attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.attr);
    this.lineMat = new THREE.LineBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false });
    this.ptMat = new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false });
    const line = new THREE.Line(geo, this.lineMat);
    const pts = new THREE.Points(geo, this.ptMat);
    line.frustumCulled = pts.frustumCulled = false;
    this.group.add(line, pts);
  }

  update(l: Float32Array, r: Float32Array, stereo: boolean, level: number, dt: number, color: THREE.Color, accent: THREE.Color, opacity: number) {
    let peak = 0.02;
    for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    const gain = (0.9 + level * 0.5) / peak; // auto-scale to the signal so quiet inputs still draw large figures
    const delay = 17;
    for (let i = 0; i < N; i++) {
      const a = l[i] * gain;
      const b = stereo ? r[i] * gain : l[(i + delay) % N] * gain;
      // rotate 45° so mono reads as a diagonal line, stereo opens up
      this.pos[i * 3] = (a - b) * 0.7;
      this.pos[i * 3 + 1] = (a + b) * 0.7;
      this.pos[i * 3 + 2] = (i / N - 0.5) * 0.6;
    }
    this.attr.needsUpdate = true;
    this.spin += dt * 0.2;
    this.group.rotation.set(Math.sin(this.spin * 0.7) * 0.4, this.spin, 0);
    this.lineMat.color.copy(color).multiplyScalar(opacity * 0.35);
    this.ptMat.color.copy(accent).multiplyScalar(opacity * 0.22);
    this.group.visible = opacity > 0.01;
  }

  dispose() {
    this.lineMat.dispose();
    this.ptMat.dispose();
    (this.group.children[0] as THREE.Line).geometry.dispose();
  }
}
