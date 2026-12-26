import * as THREE from 'three';
import { Pass, Swap, makeRT } from './pass';

const LUM = /* glsl */ `
varying vec2 vUv; uniform sampler2D tVideo; uniform vec2 uTexel;
float l(vec2 o){ return dot(texture(tVideo, vUv + o).rgb, vec3(0.299, 0.587, 0.114)); }
void main(){
  float s = l(vec2(0.0)) * 0.4 + (l(vec2(uTexel.x, 0.0)) + l(vec2(-uTexel.x, 0.0)) + l(vec2(0.0, uTexel.y)) + l(vec2(0.0, -uTexel.y))) * 0.15;
  gl_FragColor = vec4(s, 0.0, 0.0, 1.0);
}`;

/** Gradient-constraint optical flow (single-scale Horn–Schunck step), output in uv/second. */
const FLOW = /* glsl */ `
varying vec2 vUv; uniform sampler2D tCur, tPrev, tLast; uniform vec2 uTexel; uniform float uInvDt;
void main(){
  float c = texture(tCur, vUv).r;
  float ix = (texture(tCur, vUv + vec2(uTexel.x, 0.0)).r - texture(tCur, vUv - vec2(uTexel.x, 0.0)).r) * 0.5;
  float iy = (texture(tCur, vUv + vec2(0.0, uTexel.y)).r - texture(tCur, vUv - vec2(0.0, uTexel.y)).r) * 0.5;
  float it = c - texture(tPrev, vUv).r;
  vec2 d = -it * vec2(ix, iy) / (ix * ix + iy * iy + 0.0004);
  d = clamp(d, vec2(-4.0), vec2(4.0)) * uTexel * uInvDt;
  vec2 last = texture(tLast, vUv).xy;
  gl_FragColor = vec4(mix(last, d, 0.35), 0.0, 1.0);
}`;

const BLUR = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir;
void main(){
  vec4 s = texture(tSrc, vUv) * 0.29;
  s += (texture(tSrc, vUv + uDir) + texture(tSrc, vUv - uDir)) * 0.24;
  s += (texture(tSrc, vUv + 2.0 * uDir) + texture(tSrc, vUv - 2.0 * uDir)) * 0.115;
  gl_FragColor = s;
}`;

export class OpticalFlow {
  readonly w = 192;
  readonly h = 108;
  private lum: Swap;
  private flow: Swap;
  private tmp: THREE.WebGLRenderTarget;
  private lumPass: Pass;
  private flowPass: Pass;
  private blurPass: Pass;

  constructor() {
    this.lum = new Swap(this.w, this.h);
    this.flow = new Swap(this.w, this.h);
    this.tmp = makeRT(this.w, this.h);
    const texel = new THREE.Vector2(1 / this.w, 1 / this.h);
    this.lumPass = new Pass(LUM, { tVideo: { value: null }, uTexel: { value: texel } });
    this.flowPass = new Pass(FLOW, { tCur: { value: null }, tPrev: { value: null }, tLast: { value: null }, uTexel: { value: texel }, uInvDt: { value: 60 } });
    this.blurPass = new Pass(BLUR, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
  }

  get texture() {
    return this.flow.read.texture;
  }

  update(r: THREE.WebGLRenderer, video: THREE.Texture, dt: number) {
    this.lumPass.u.tVideo.value = video;
    this.lumPass.render(r, this.lum.write);
    this.lum.swap();
    const f = this.flowPass.u;
    f.tCur.value = this.lum.read.texture;
    f.tPrev.value = this.lum.write.texture;
    f.tLast.value = this.flow.read.texture;
    f.uInvDt.value = 1 / Math.max(1 / 120, dt);
    this.flowPass.render(r, this.flow.write);
    this.flow.swap();
    const b = this.blurPass.u;
    b.tSrc.value = this.flow.read.texture;
    b.uDir.value.set(1.5 / this.w, 0);
    this.blurPass.render(r, this.tmp);
    b.tSrc.value = this.tmp.texture;
    b.uDir.value.set(0, 1.5 / this.h);
    this.blurPass.render(r, this.flow.read);
  }

  dispose() {
    this.lum.dispose();
    this.flow.dispose();
    this.tmp.dispose();
    this.lumPass.dispose();
    this.flowPass.dispose();
    this.blurPass.dispose();
  }
}
