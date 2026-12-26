import * as THREE from 'three';
import { Pass, Swap, makeRT } from './pass';
import { CAMMAP } from './glsl';

const HEAD = /* glsl */ `precision highp float; varying vec2 vUv; uniform vec2 uTexel;`;

const ADVECT = `${HEAD}
uniform sampler2D tVel, tSrc; uniform float uDt, uDiss; uniform vec2 uVelTexel;
void main(){
  vec2 coord = vUv - uDt * texture(tVel, vUv).xy * uVelTexel;
  gl_FragColor = texture(tSrc, coord) / (1.0 + uDiss * uDt);
}`;

const SPLAT = `${HEAD}
uniform sampler2D tSrc; uniform vec2 uPoint; uniform vec3 uValue; uniform float uRadius, uAspect;
void main(){
  vec2 p = vUv - uPoint; p.x *= uAspect;
  vec3 s = exp(-dot(p, p) / uRadius) * uValue;
  gl_FragColor = vec4(texture(tSrc, vUv).xyz + s, 1.0);
}`;

const CURL = `${HEAD}
uniform sampler2D tVel;
void main(){
  float L = texture(tVel, vUv - vec2(uTexel.x, 0.0)).y;
  float R = texture(tVel, vUv + vec2(uTexel.x, 0.0)).y;
  float T = texture(tVel, vUv + vec2(0.0, uTexel.y)).x;
  float B = texture(tVel, vUv - vec2(0.0, uTexel.y)).x;
  gl_FragColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`;

const VORT = `${HEAD}
uniform sampler2D tVel, tCurl; uniform float uCurl, uDt;
void main(){
  float L = texture(tCurl, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(tCurl, vUv + vec2(uTexel.x, 0.0)).x;
  float T = texture(tCurl, vUv + vec2(0.0, uTexel.y)).x;
  float B = texture(tCurl, vUv - vec2(0.0, uTexel.y)).x;
  float C = texture(tCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 1e-4;
  force *= uCurl * C; force.y *= -1.0;
  vec2 v = texture(tVel, vUv).xy + force * uDt;
  gl_FragColor = vec4(clamp(v, -1000.0, 1000.0), 0.0, 1.0);
}`;

const DIV = `${HEAD}
uniform sampler2D tVel;
void main(){
  float L = texture(tVel, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(tVel, vUv + vec2(uTexel.x, 0.0)).x;
  float T = texture(tVel, vUv + vec2(0.0, uTexel.y)).y;
  float B = texture(tVel, vUv - vec2(0.0, uTexel.y)).y;
  vec2 C = texture(tVel, vUv).xy;
  if (vUv.x - uTexel.x < 0.0) L = -C.x;
  if (vUv.x + uTexel.x > 1.0) R = -C.x;
  if (vUv.y + uTexel.y > 1.0) T = -C.y;
  if (vUv.y - uTexel.y < 0.0) B = -C.y;
  gl_FragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`;

const SCALE = `${HEAD} uniform sampler2D tSrc; uniform float uK; void main(){ gl_FragColor = texture(tSrc, vUv) * uK; }`;

const PRESSURE = `${HEAD}
uniform sampler2D tP, tDiv;
void main(){
  float L = texture(tP, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(tP, vUv + vec2(uTexel.x, 0.0)).x;
  float T = texture(tP, vUv + vec2(0.0, uTexel.y)).x;
  float B = texture(tP, vUv - vec2(0.0, uTexel.y)).x;
  float d = texture(tDiv, vUv).x;
  gl_FragColor = vec4((L + R + B + T - d) * 0.25, 0.0, 0.0, 1.0);
}`;

const GRAD = `${HEAD}
uniform sampler2D tP, tVel;
void main(){
  float L = texture(tP, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(tP, vUv + vec2(uTexel.x, 0.0)).x;
  float T = texture(tP, vUv + vec2(0.0, uTexel.y)).x;
  float B = texture(tP, vUv - vec2(0.0, uTexel.y)).x;
  vec2 v = texture(tVel, vUv).xy - vec2(R - L, T - B);
  gl_FragColor = vec4(v, 0.0, 1.0);
}`;

/** Adds camera optical flow into the velocity field (and a little dye where people move). */
const ADDFLOW = `${HEAD}
uniform sampler2D tSrc, tFlow; uniform float uK, uDye; uniform vec3 uColor;
${CAMMAP}
void main(){
  vec2 f = texture(tFlow, camUV(vUv, false)).xy;
  if (uCamMap.z > 0.5) f.x = -f.x;
  vec4 s = texture(tSrc, vUv);
  if (uDye > 0.5) gl_FragColor = vec4(s.rgb + uColor * min(length(f) * uK * 0.02, 0.2), 1.0);
  else gl_FragColor = vec4(s.xy + f * uK, 0.0, 1.0);
}`;

export interface Splat {
  x: number;
  y: number;
  dx: number;
  dy: number;
  color: THREE.Color;
  radius: number;
}

export class Fluid {
  vel: Swap;
  dye: Swap;
  pressure: Swap;
  private div: THREE.WebGLRenderTarget;
  private curl: THREE.WebGLRenderTarget;
  private p: Record<string, Pass>;
  private simW: number;
  private simH: number;
  private dyeW: number;
  private dyeH: number;
  readonly queue: Splat[] = [];

  constructor(aspect: number, simRes = 128, dyeRes = 512) {
    this.simH = simRes;
    this.simW = Math.round(simRes * aspect);
    this.dyeH = dyeRes;
    this.dyeW = Math.round(dyeRes * aspect);
    const o = { type: THREE.HalfFloatType };
    this.vel = new Swap(this.simW, this.simH, o);
    this.pressure = new Swap(this.simW, this.simH, o);
    this.dye = new Swap(this.dyeW, this.dyeH, o);
    this.div = makeRT(this.simW, this.simH, o);
    this.curl = makeRT(this.simW, this.simH, o);
    const t = () => ({ value: new THREE.Vector2(1 / this.simW, 1 / this.simH) });
    this.p = {
      advect: new Pass(ADVECT, { uTexel: t(), tVel: { value: null }, tSrc: { value: null }, uDt: { value: 0 }, uDiss: { value: 0 }, uVelTexel: t() }),
      splat: new Pass(SPLAT, { uTexel: t(), tSrc: { value: null }, uPoint: { value: new THREE.Vector2() }, uValue: { value: new THREE.Vector3() }, uRadius: { value: 0.01 }, uAspect: { value: aspect } }),
      curl: new Pass(CURL, { uTexel: t(), tVel: { value: null } }),
      vort: new Pass(VORT, { uTexel: t(), tVel: { value: null }, tCurl: { value: null }, uCurl: { value: 25 }, uDt: { value: 0 } }),
      div: new Pass(DIV, { uTexel: t(), tVel: { value: null } }),
      scale: new Pass(SCALE, { uTexel: t(), tSrc: { value: null }, uK: { value: 0.8 } }),
      pressure: new Pass(PRESSURE, { uTexel: t(), tP: { value: null }, tDiv: { value: null } }),
      grad: new Pass(GRAD, { uTexel: t(), tP: { value: null }, tVel: { value: null } }),
      addFlow: new Pass(ADDFLOW, { uTexel: t(), tSrc: { value: null }, tFlow: { value: null }, uK: { value: 0 }, uDye: { value: 0 }, uColor: { value: new THREE.Color() }, uCamMap: { value: new THREE.Vector4(1, 1, 1, 0) } }),
    };
  }

  get velocity() {
    return this.vel.read.texture;
  }
  get dyeTexture() {
    return this.dye.read.texture;
  }

  step(r: THREE.WebGLRenderer, dt: number, flow: THREE.Texture | null, flowK: number, camMap: THREE.Vector4, flowColor: THREE.Color) {
    const p = this.p;
    dt = Math.min(dt, 1 / 30);

    for (const s of this.queue.splice(0)) {
      p.splat.u.uRadius.value = s.radius;
      p.splat.u.uPoint.value.set(s.x, s.y);
      p.splat.u.tSrc.value = this.vel.read.texture;
      p.splat.u.uValue.value.set(s.dx, s.dy, 0);
      p.splat.render(r, this.vel.write);
      this.vel.swap();
      p.splat.u.tSrc.value = this.dye.read.texture;
      p.splat.u.uValue.value.set(s.color.r, s.color.g, s.color.b);
      p.splat.render(r, this.dye.write);
      this.dye.swap();
    }

    if (flow && flowK > 0) {
      p.addFlow.u.uCamMap.value.copy(camMap);
      p.addFlow.u.tFlow.value = flow;
      p.addFlow.u.uK.value = flowK;
      p.addFlow.u.uDye.value = 0;
      p.addFlow.u.tSrc.value = this.vel.read.texture;
      p.addFlow.render(r, this.vel.write);
      this.vel.swap();
      p.addFlow.u.uDye.value = 1;
      p.addFlow.u.uColor.value.copy(flowColor);
      p.addFlow.u.tSrc.value = this.dye.read.texture;
      p.addFlow.render(r, this.dye.write);
      this.dye.swap();
    }

    p.curl.u.tVel.value = this.vel.read.texture;
    p.curl.render(r, this.curl);
    p.vort.u.tVel.value = this.vel.read.texture;
    p.vort.u.tCurl.value = this.curl.texture;
    p.vort.u.uDt.value = dt;
    p.vort.render(r, this.vel.write);
    this.vel.swap();

    p.div.u.tVel.value = this.vel.read.texture;
    p.div.render(r, this.div);

    p.scale.u.tSrc.value = this.pressure.read.texture;
    p.scale.render(r, this.pressure.write);
    this.pressure.swap();
    p.pressure.u.tDiv.value = this.div.texture;
    for (let i = 0; i < 20; i++) {
      p.pressure.u.tP.value = this.pressure.read.texture;
      p.pressure.render(r, this.pressure.write);
      this.pressure.swap();
    }
    p.grad.u.tP.value = this.pressure.read.texture;
    p.grad.u.tVel.value = this.vel.read.texture;
    p.grad.render(r, this.vel.write);
    this.vel.swap();

    p.advect.u.uDt.value = dt;
    p.advect.u.tVel.value = this.vel.read.texture;
    p.advect.u.tSrc.value = this.vel.read.texture;
    p.advect.u.uDiss.value = 0.25;
    p.advect.u.uTexel.value.set(1 / this.simW, 1 / this.simH);
    p.advect.render(r, this.vel.write);
    this.vel.swap();

    p.advect.u.tVel.value = this.vel.read.texture;
    p.advect.u.tSrc.value = this.dye.read.texture;
    p.advect.u.uDiss.value = 0.9;
    p.advect.render(r, this.dye.write);
    this.dye.swap();
  }

  dispose() {
    this.vel.dispose();
    this.dye.dispose();
    this.pressure.dispose();
    this.div.dispose();
    this.curl.dispose();
    for (const k in this.p) this.p[k].dispose();
  }
}
