import * as THREE from 'three';
import { Pass, Swap } from './pass';
import { CAMMAP, HASH, NOISE } from './glsl';
import { buildShape } from './shapes';

const SIM_COMMON = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tPos, tVel, tTarget, tMask, tFlow, tFluid, tFossil;
uniform float uShatter;
uniform float uTime, uDt, uCurl, uAttr, uAttrType, uMorph, uSil, uHand, uFlow, uFluid, uSpeed, uSpread;
uniform float uBass, uMid, uHigh, uKick, uBuild, uDrop, uAspect, uHasMask, uHasFlow, uHasFluid;
uniform vec4 uHands[2];
${HASH}
${NOISE}
${CAMMAP}
float maskAt(vec2 suv){ return texture(tMask, camUV(suv, true)).r; }
`;

const VEL_FRAG = /* glsl */ `
${SIM_COMMON}
vec3 attractorVel(vec3 p, float type){
  if (type < 0.5) { // Lorenz (scaled)
    vec3 q = p * 22.0 + vec3(0.0, 0.0, 24.0);
    vec3 d = vec3(10.0 * (q.y - q.x), q.x * (28.0 - q.z) - q.y, q.x * q.y - 8.0/3.0 * q.z);
    return d / 22.0 * 0.12;
  } else if (type < 1.5) { // Aizawa
    vec3 q = p * 1.6;
    float a = .95, b = .7, c = .6, d = 3.5, e = .25, f = .1;
    vec3 v = vec3((q.z - b) * q.x - d * q.y, d * q.x + (q.z - b) * q.y, c + a*q.z - q.z*q.z*q.z/3.0 - (q.x*q.x + q.y*q.y)*(1.0 + e*q.z) + f*q.z*q.x*q.x*q.x);
    return v / 1.6 * 0.5;
  } else if (type < 2.5) { // Thomas
    vec3 q = p * 3.5;
    float b = 0.19;
    vec3 v = vec3(sin(q.y) - b*q.x, sin(q.z) - b*q.y, sin(q.x) - b*q.z);
    return v / 3.5 * 1.6;
  }
  // Halvorsen
  vec3 q = p * 6.0;
  float a = 1.89;
  vec3 v = vec3(-a*q.x - 4.0*q.y - 4.0*q.z - q.y*q.y, -a*q.y - 4.0*q.z - 4.0*q.x - q.z*q.z, -a*q.z - 4.0*q.x - 4.0*q.y - q.x*q.x);
  return v / 6.0 * 0.12;
}
void main(){
  vec4 P = texture(tPos, vUv);
  vec4 V = texture(tVel, vUv);
  vec3 p = P.xyz, v = V.xyz;
  float seed = V.w;
  if (P.w <= 0.0) { gl_FragColor = vec4((hash33(vec3(seed, uTime, 1.7)) - 0.5) * 0.2, seed); return; }
  float rnd = hash11(seed * 17.3);
  vec3 force = vec3(0.0);

  vec3 c = curlNoise(p * (0.45 + uMid * 0.3) + vec3(0.0, uTime * 0.05, uTime * 0.03));
  force += c * uCurl * (0.9 + uMid * 1.6 + uBuild * 0.8);
  // slow vortex around Y: the curl field breaks it into bands instead of isotropic fog
  force += cross(vec3(0.0, 1.0, 0.0), p) * uCurl * (0.45 + uBass * 0.6) * (1.0 - uSil);
  // soft containment shell: keeps a dense, readable body instead of a screen-filling fog
  float rr = length(p);
  force -= normalize(p + 1e-4) * max(0.0, rr - uSpread) * 4.0 * (1.0 - uSil) * (1.0 - uMorph);

  if (uAttr > 0.001) {
    vec3 d = attractorVel(p, uAttrType);
    force += (d * (1.0 + uBass * 1.5) - v) * uAttr * 5.0;
  }
  if (uMorph > 0.001) {
    vec3 tgt = texture(tTarget, vUv).xyz;
    force += ((tgt - p) * 7.0 - v * 2.5) * uMorph;
  }

  vec3 dir = normalize(p + vec3(1e-4));
  force += dir * (uKick * 2.2 + uDrop * 9.0) * (0.3 + rnd);
  force -= p * uBuild * 2.0;

  vec2 suv = vec2(p.x / uAspect, p.y) * 0.5 + 0.5;
  if (uHasFlow > 0.5 && uFlow > 0.001) {
    vec2 fl = texture(tFlow, camUV(suv, false)).xy;
    if (uCamMap.z > 0.5) fl.x = -fl.x;
    force.xy += fl * uFlow * 2.5;
  }
  if (uHasFluid > 0.5 && uFluid > 0.001) {
    vec2 fv = texture(tFluid, suv).xy * 0.015;
    force.xy += (fv - v.xy) * uFluid * 4.0;
  }
  if (uSil > 0.001 && uHasMask > 0.5) {
    float e = 0.01;
    float m = maskAt(suv);
    vec2 g = vec2(maskAt(suv + vec2(e, 0.0)) - maskAt(suv - vec2(e, 0.0)), maskAt(suv + vec2(0.0, e)) - maskAt(suv - vec2(0.0, e)));
    force.xy += g * uSil * 3.0;              // hug the body outline
    force.xy += -g * uSil * (uKick * 6.0);   // kicks blow particles off the body
    force.y += uSil * (0.15 + uHigh * 0.4) * m;
  }
  for (int i = 0; i < 2; i++) {
    vec4 h = uHands[i];
    if (h.w > 0.5) {
      vec3 d = vec3(h.xy, 0.0) - p;
      float r2 = dot(d, d);
      force += normalize(d + 1e-4) * h.z * uHand * 2.5 / (0.08 + r2);
      force += cross(normalize(d + 1e-4), vec3(0.0, 0.0, 1.0)) * uHand * 0.8 / (0.1 + r2);
    }
  }
  v += force * uDt * uSpeed;
  v *= exp(-uDt * (1.1 + uMorph * 2.0 + uSil * 1.5));
  gl_FragColor = vec4(v, seed);
}
`;

const POS_FRAG = /* glsl */ `
${SIM_COMMON}
vec3 inSphere(vec3 r){
  float th = r.x * 6.2831853, ph = acos(2.0 * r.y - 1.0), rad = pow(r.z, 0.33);
  return vec3(sin(ph) * cos(th), cos(ph), sin(ph) * sin(th)) * rad;
}
vec3 spawn(float seed){
  vec3 r = hash33(vec3(seed * 91.7, uTime * 1.31, seed + uTime));
  // drop shatter: young fossil trails break into particles
  if (uShatter > 0.0) {
    for (int i = 0; i < 12; i++) {
      vec2 uv = hash22(vec2(seed * 17.3 + float(i) * 5.1, uTime * 0.93 + float(i) * 2.7));
      vec4 f = texture(tFossil, camUV(uv, true));
      if (f.b > 0.5 && f.r > 0.01) return vec3((uv.x * 2.0 - 1.0) * uAspect, uv.y * 2.0 - 1.0, (r.z - 0.5) * 0.08);
    }
  }
  if (uSil > 0.3 && uHasMask > 0.5) {
    for (int i = 0; i < 12; i++) {
      vec2 uv = hash22(vec2(seed * 13.1 + float(i) * 7.3, uTime * 0.71 + float(i) * 1.9));
      float m = maskAt(uv);
      float edge = min(min(maskAt(uv + vec2(0.012, 0.0)), maskAt(uv - vec2(0.012, 0.0))), min(maskAt(uv + vec2(0.0, 0.012)), maskAt(uv - vec2(0.0, 0.012))));
      if (m > 0.5 && (edge < 0.5 || r.x < 0.08)) return vec3((uv.x * 2.0 - 1.0) * uAspect, uv.y * 2.0 - 1.0, (r.z - 0.5) * 0.08);
    }
  }
  if (uMorph > 0.6) return texture(tTarget, vUv).xyz + (r - 0.5) * 0.08;
  // emit from a thin shell: the flow field then combs particles into filaments instead of uniform fog
  vec3 d = inSphere(r);
  return normalize(d + 1e-4) * uSpread * (0.92 + r.z * 0.08);
}
void main(){
  vec4 P = texture(tPos, vUv);
  vec4 V = texture(tVel, vUv);
  float seed = V.w;
  if (P.w <= 0.0) { gl_FragColor = vec4(spawn(seed), 1.0); return; }
  vec3 p = P.xyz + V.xyz * uDt;
  float rate = mix(0.12, 0.4, hash11(seed * 3.1)) * (1.0 + uSil * 2.5);
  float life = P.w - uDt * rate;
  if (dot(p, p) > 36.0) life = 0.0;
  // recycle a share of particles during the shatter so enough are free to burst from the fossils
  if (uShatter > 0.0 && hash11(seed * 7.7 + floor(uTime * 10.0)) < 0.06) life = 0.0;
  gl_FragColor = vec4(p, life);
}
`;

const RENDER_VERT = /* glsl */ `
attribute vec2 ref;
uniform sampler2D tPos, tVel;
uniform float uSize, uScale, uHigh, uBright, uTime, uRest;
uniform vec3 uFg, uAccent, uAccent2;
varying vec3 vColor;
${HASH}
void main(){
  vec4 P = texture(tPos, ref);
  vec4 V = texture(tVel, ref);
  vec4 mv = modelViewMatrix * vec4(P.xyz, 1.0);
  gl_Position = projectionMatrix * mv;
  float rnd = hash11(V.w * 7.13);
  float sp = length(V.xyz);
  float sparkle = step(1.0 - max(0.0, uHigh - 0.35) * 0.05, hash11(V.w + floor(uTime * 20.0)));
  float life = clamp(P.w, 0.0, 1.0);
  float a = smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.92, life);
  vec3 col = mix(uFg, uAccent, smoothstep(0.8, 2.4, sp) * 0.9);
  col = mix(col, uAccent2, step(0.99, rnd));
  // uRest: shapes/silhouettes hold particles still, so resting ones must stay lit
  float speedLum = mix(0.35, 1.0, uRest) + smoothstep(0.2, 1.6, sp) * 1.2;
  vColor = col * a * uBright * speedLum * (0.5 + rnd * 0.5 + sparkle * 3.0);
  gl_PointSize = clamp(uSize * uScale * (0.8 + rnd * 0.4) / max(0.1, -mv.z), 1.0, 6.0);
}
`;

const RENDER_FRAG = /* glsl */ `
varying vec3 vColor;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.1, length(d));
  gl_FragColor = vec4(vColor * a, 1.0);
}
`;

export class Particles {
  readonly w: number;
  readonly h: number;
  readonly count: number;
  pos: Swap;
  vel: Swap;
  readonly points: THREE.Points;
  private velPass: Pass;
  private posPass: Pass;
  private seedPass: Pass;
  private target: THREE.DataTexture;
  readonly renderMat: THREE.ShaderMaterial;
  private readBuf = new Float32Array(16 * 4);

  constructor(r: THREE.WebGLRenderer, count: number) {
    this.w = 1024;
    this.h = Math.max(1, Math.round(count / 1024));
    this.count = this.w * this.h;
    const o = { type: THREE.FloatType, filter: THREE.NearestFilter };
    this.pos = new Swap(this.w, this.h, o);
    this.vel = new Swap(this.w, this.h, o);

    const tex = (d: Float32Array) => {
      const t = new THREE.DataTexture(d, this.w, this.h, THREE.RGBAFormat, THREE.FloatType);
      t.minFilter = t.magFilter = THREE.NearestFilter;
      t.needsUpdate = true;
      return t;
    };
    this.target = tex(buildShape(0, this.count, 16 / 9));

    const black = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
    black.needsUpdate = true;
    const u = {
      tPos: { value: null },
      tVel: { value: null },
      tTarget: { value: this.target },
      tMask: { value: black },
      tFlow: { value: black },
      tFluid: { value: black },
      tFossil: { value: black },
      uShatter: { value: 0 },
      uTime: { value: 0 },
      uDt: { value: 0.016 },
      uCurl: { value: 1 },
      uAttr: { value: 0 },
      uAttrType: { value: 0 },
      uMorph: { value: 0 },
      uSil: { value: 0 },
      uHand: { value: 0 },
      uFlow: { value: 0 },
      uFluid: { value: 0 },
      uSpeed: { value: 1 },
      uSpread: { value: 1.2 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uHigh: { value: 0 },
      uKick: { value: 0 },
      uBuild: { value: 0 },
      uDrop: { value: 0 },
      uAspect: { value: 16 / 9 },
      uHasMask: { value: 0 },
      uHasFlow: { value: 0 },
      uHasFluid: { value: 0 },
      uHands: { value: [new THREE.Vector4(), new THREE.Vector4()] },
      uCamMap: { value: new THREE.Vector4(1, 1, 1, 0) },
    };
    this.velPass = new Pass(VEL_FRAG, u);
    this.posPass = new Pass(POS_FRAG, { ...u });

    // seed: random positions inside a sphere, staggered lives, per-particle seed in vel.w
    const p0 = new Float32Array(this.count * 4);
    const v0 = new Float32Array(this.count * 4);
    for (let i = 0; i < this.count; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const rad = Math.cbrt(Math.random()) * 1.2;
      p0[i * 4] = Math.sin(ph) * Math.cos(th) * rad;
      p0[i * 4 + 1] = Math.cos(ph) * rad;
      p0[i * 4 + 2] = Math.sin(ph) * Math.sin(th) * rad;
      p0[i * 4 + 3] = Math.random();
      v0[i * 4 + 3] = Math.random() * 1000;
    }
    this.seedPass = new Pass('varying vec2 vUv; uniform sampler2D tSrc; void main(){ gl_FragColor = texture(tSrc, vUv); }', {
      tSrc: { value: null },
    });
    for (const [data, sw] of [
      [p0, this.pos],
      [v0, this.vel],
    ] as const) {
      const t = tex(data);
      this.seedPass.u.tSrc.value = t;
      this.seedPass.render(r, sw.a);
      this.seedPass.render(r, sw.b);
      t.dispose();
    }

    const geo = new THREE.BufferGeometry();
    const ref = new Float32Array(this.count * 2);
    for (let i = 0; i < this.count; i++) {
      ref[i * 2] = ((i % this.w) + 0.5) / this.w;
      ref[i * 2 + 1] = (Math.floor(i / this.w) + 0.5) / this.h;
    }
    geo.setAttribute('ref', new THREE.BufferAttribute(ref, 2));
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.count * 3), 3));
    this.renderMat = new THREE.ShaderMaterial({
      vertexShader: RENDER_VERT,
      fragmentShader: RENDER_FRAG,
      uniforms: {
        tPos: { value: null },
        tVel: { value: null },
        uSize: { value: 1 },
        uScale: { value: 1 },
        uHigh: { value: 0 },
        uBright: { value: 1 },
        uRest: { value: 0 },
        uTime: { value: 0 },
        uFg: { value: new THREE.Color() },
        uAccent: { value: new THREE.Color() },
        uAccent2: { value: new THREE.Color() },
      },
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
    this.points = new THREE.Points(geo, this.renderMat);
    this.points.frustumCulled = false;
  }

  /** Shared uniforms of both sim passes. */
  get u() {
    return this.velPass.u;
  }

  setShape(id: number, aspect: number, word?: string) {
    const data = buildShape(id, this.count, aspect, word);
    (this.target.image.data as Float32Array).set(data);
    this.target.needsUpdate = true;
  }

  step(r: THREE.WebGLRenderer) {
    const vu = this.velPass.u;
    const pu = this.posPass.u;
    vu.tPos.value = this.pos.read.texture;
    vu.tVel.value = this.vel.read.texture;
    this.velPass.render(r, this.vel.write);
    this.vel.swap();
    // both passes share the same uniform objects; only the inputs change
    pu.tPos.value = this.pos.read.texture;
    pu.tVel.value = this.vel.read.texture;
    this.posPass.render(r, this.pos.write);
    this.pos.swap();
    this.renderMat.uniforms.tPos.value = this.pos.read.texture;
    this.renderMat.uniforms.tVel.value = this.vel.read.texture;
  }

  /** A few live particle positions (world space) for HUD target locks. */
  sample(r: THREE.WebGLRenderer, n = 12): { x: number; y: number; z: number; life: number }[] {
    const k = Math.min(16, n);
    r.readRenderTargetPixels(this.pos.read, 0, 0, k, 1, this.readBuf);
    const out = [];
    for (let i = 0; i < k; i++) {
      out.push({ x: this.readBuf[i * 4], y: this.readBuf[i * 4 + 1], z: this.readBuf[i * 4 + 2], life: this.readBuf[i * 4 + 3] });
    }
    return out;
  }

  dispose() {
    this.pos.dispose();
    this.vel.dispose();
    this.velPass.dispose();
    this.posPass.dispose();
    this.seedPass.dispose();
    this.target.dispose();
    this.points.geometry.dispose();
    this.renderMat.dispose();
  }
}
