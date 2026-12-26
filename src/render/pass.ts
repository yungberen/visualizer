import * as THREE from 'three';
import { FULLSCREEN_VERT } from './glsl';

const quadGeo = new THREE.PlaneGeometry(2, 2);
const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** A fullscreen shader pass. */
export class Pass {
  readonly material: THREE.ShaderMaterial;
  private scene = new THREE.Scene();
  constructor(frag: string, uniforms: Record<string, THREE.IUniform>, opts: Partial<THREE.ShaderMaterialParameters> = {}) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: frag,
      uniforms,
      depthTest: false,
      depthWrite: false,
      ...opts,
    });
    const mesh = new THREE.Mesh(quadGeo, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }
  get u() {
    return this.material.uniforms;
  }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null, layer = 0, clear = true) {
    r.setRenderTarget(target, layer);
    r.autoClear = clear;
    r.render(this.scene, orthoCam);
    r.autoClear = true;
  }
  dispose() {
    this.material.dispose();
  }
}

export interface RTOpts {
  type?: THREE.TextureDataType;
  filter?: THREE.MagnificationTextureFilter;
  depth?: boolean;
  samples?: number;
  format?: THREE.PixelFormat;
}

export function makeRT(w: number, h: number, o: RTOpts = {}) {
  const rt = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
    type: o.type ?? THREE.HalfFloatType,
    format: o.format ?? THREE.RGBAFormat,
    minFilter: o.filter ?? THREE.LinearFilter,
    magFilter: o.filter ?? THREE.LinearFilter,
    depthBuffer: o.depth ?? false,
    samples: o.samples ?? 0,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
  rt.texture.generateMipmaps = false;
  return rt;
}

/** Ping-pong pair. */
export class Swap {
  a: THREE.WebGLRenderTarget;
  b: THREE.WebGLRenderTarget;
  constructor(w: number, h: number, o: RTOpts = {}) {
    this.a = makeRT(w, h, o);
    this.b = makeRT(w, h, o);
  }
  get read() {
    return this.a;
  }
  get write() {
    return this.b;
  }
  swap() {
    const t = this.a;
    this.a = this.b;
    this.b = t;
  }
  dispose() {
    this.a.dispose();
    this.b.dispose();
  }
}
