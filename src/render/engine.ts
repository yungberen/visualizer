import * as THREE from 'three';
import type { FrameState } from '../state';
import { Particles } from './particles';
import { Fluid } from './fluid';
import { OpticalFlow } from './flow';
import { Terrain } from './layers/terrain';
import { Scope } from './layers/scope';
import { PointCloud } from './layers/pointcloud';
import { CameraLayer } from './layers/cameraLayer';
import { FossilLayer } from './layers/fossilLayer';
import { Chase } from './layers/chase';
import { Weave } from './layers/weave';
import { Abyss } from './layers/abyss';
import { Vacuum } from './layers/vacuum';
import { Choir } from './layers/choir';
import { Groove } from './layers/groove';
import { Neighbors } from './layers/neighbors';
import { Marrow } from './layers/marrow';
import { Popup } from './layers/popup';
import { Zoetrope } from './layers/zoetrope';
import { Iris } from './layers/iris';
import { Airhead } from './layers/airhead';
import { Domino } from './layers/domino';
import { Yarn } from './layers/yarn';
import { Jello } from './layers/jello';
import { Ricochet } from './layers/ricochet';
import { Starlings } from './layers/starlings';
import { Penrose } from './layers/penrose';
import { Umbra } from './layers/umbra';
import { Xray } from './layers/xray';
import { Crash } from './layers/crash';
import { Vitray } from './layers/vitray';
import { Ebru } from './layers/ebru';
import { Globe } from './layers/globe';
import { Popcorn } from './layers/popcorn';
import { Metro } from './layers/metro';
import { Zen } from './layers/zen';
import { Bricks } from './layers/bricks';
import { Chalk } from './layers/chalk';
import { Doner } from './layers/doner';
import { Tribun } from './layers/tribun';
import { Laundry } from './layers/laundry';
import { Amphora } from './layers/amphora';
import { Matryoshka } from './layers/matryoshka';
import { Carpet } from './layers/carpet';
import { Cards } from './layers/cards';
import { Museum } from './layers/museum';
import { Pinball } from './layers/pinball';
import { Sailor } from './layers/sailor';
import { Mitosis } from './layers/mitosis';
import { Mouth } from './layers/mouth';
import { FossilField } from '../vision/fossil';
import { Post } from './post';
import { Pass, makeRT } from './pass';
import { clamp, lerp, smoothstep } from '../util/math';

THREE.ColorManagement.enabled = false;

const MASK_DEPTH = 24;

const DYE_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tDye; uniform float uOpacity;
void main(){ vec3 c = texture(tDye, vUv).rgb; gl_FragColor = vec4(c * c * 1.6 * uOpacity, 1.0); }`;

export interface ScreenTarget {
  x: number;
  y: number;
  z: number;
  id: number;
  /** label lines; default is the particle id + coordinates */
  label?: string[];
}

/** Owns every GPU resource. Rebuilt from scratch when the output moves to another window. */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  private world = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.01, 100);
  private sceneRT: THREE.WebGLRenderTarget;
  private particles: Particles;
  private fluid: Fluid;
  private flow = new OpticalFlow();
  private terrain = new Terrain();
  private scope = new Scope();
  private cloud = new PointCloud();
  private camLayer = new CameraLayer();
  private chase = new Chase();
  private weave = new Weave();
  private abyss = new Abyss();
  private vacuum = new Vacuum((Math.random() * 1e6) | 0); // a different cut sequence every run
  private choir = new Choir();
  private groove = new Groove();
  private neighbors = new Neighbors();
  private marrow = new Marrow();
  private popup = new Popup();
  private zoetrope = new Zoetrope();
  private iris = new Iris();
  private airhead = new Airhead();
  private domino = new Domino();
  private yarn = new Yarn();
  private jello = new Jello();
  private ricochet = new Ricochet();
  private starlings = new Starlings();
  private penrose = new Penrose();
  private umbra = new Umbra();
  private xray = new Xray();
  private crash = new Crash();
  private vitray = new Vitray();
  private ebru = new Ebru();
  private globe = new Globe();
  private popcorn = new Popcorn();
  private metro = new Metro();
  private zen = new Zen();
  private bricks = new Bricks();
  private chalk = new Chalk();
  private doner = new Doner();
  private tribun = new Tribun();
  private laundry = new Laundry();
  private amphora = new Amphora();
  private matryoshka = new Matryoshka();
  private carpet = new Carpet();
  private cards = new Cards();
  private museum = new Museum();
  private pinball = new Pinball();
  private sailor = new Sailor();
  private mitosis = new Mitosis();
  private mouth = new Mouth();
  /** layers whose shaders are not compiled yet; compiling on the cut would freeze the picture for ~0.15 s */
  private cold: { render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, w: number, h: number): void }[] =
    [this.zoetrope, this.mouth, this.mitosis, this.sailor, this.pinball, this.museum, this.cards, this.carpet, this.matryoshka, this.amphora, this.laundry, this.tribun, this.doner, this.chalk, this.bricks, this.zen, this.metro, this.popcorn, this.globe, this.ebru, this.vitray, this.crash, this.xray, this.umbra, this.penrose, this.starlings, this.ricochet, this.jello, this.yarn, this.domino, this.airhead, this.iris, this.popup, this.neighbors, this.groove, this.choir, this.vacuum, this.chase];
  private tiny = makeRT(64, 36, { depth: true });
  /** static: survives the engine rebuild when output moves to another window, so the night's strata stay */
  private static fossil = new FossilField(256, 144);
  private fossilLayer = new FossilLayer();
  private fossilOn = false;
  private crack = 0;
  private post = new Post();
  private dyePass = new Pass(DYE_FRAG, { tDye: { value: null }, uOpacity: { value: 0 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private copyPass = new Pass('varying vec2 vUv; uniform sampler2D tSrc; void main(){ gl_FragColor = vec4(texture(tSrc, vUv).rrr, 1.0); }', { tSrc: { value: null } });
  private videoTex: THREE.VideoTexture | null = null;
  private video: HTMLVideoElement | null = null;
  private maskTex: THREE.DataTexture | null = null;
  private maskHist = new THREE.WebGLArrayRenderTarget(256, 144, MASK_DEPTH, { type: THREE.UnsignedByteType });
  private maskHead = 0;
  private maskVersion = -1;
  private overlayTex: THREE.CanvasTexture | null = null;
  /** fraction of the frame the person mask covers: lights resting silhouette particles only when someone is there */
  private maskCover = 0;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private camMap = new THREE.Vector4(1, 1, 1, 0);
  private fg = new THREE.Color();
  private accent = new THREE.Color();
  private accent2 = new THREE.Color();
  private az = 0;
  private lastCut = 0;
  private shapeKey = '';
  private splatTimer = 0;
  private prevHands = new Map<string, { x: number; y: number }>();
  private blackLevel = 0;
  private w = 1;
  private h = 1;
  readonly targets: ScreenTarget[] = [];
  readonly particleCount: number;

  constructor(readonly canvas: HTMLCanvasElement, particleCount: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.particles = new Particles(this.renderer, particleCount);
    this.particleCount = this.particles.count;
    this.fluid = new Fluid(16 / 9);
    this.sceneRT = makeRT(2, 2, { depth: true, samples: 4 });
    this.world.add(this.particles.points, this.cloud.points, this.scope.group);
  }

  setSize(cssW: number, cssH: number, pixelRatio: number) {
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(cssW, cssH, false);
    const w = Math.max(2, Math.round(cssW * pixelRatio));
    const h = Math.max(2, Math.round(cssH * pixelRatio));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.sceneRT.setSize(w, h);
    this.post.setSize(w, h);
    this.chase.setSize(w, h);
    this.weave.setSize(w, h);
    this.abyss.setSize(w, h);
    this.cam.aspect = w / h;
    this.fluid.dispose();
    this.fluid = new Fluid(w / h);
    this.shapeKey = '';
  }

  get size() {
    return { w: this.w, h: this.h };
  }

  setVideo(video: HTMLVideoElement | null) {
    if (video === this.video) return;
    this.videoTex?.dispose();
    this.video = video;
    this.videoTex = video ? new THREE.VideoTexture(video) : null;
    if (this.videoTex) this.videoTex.colorSpace = THREE.NoColorSpace;
  }

  /** three allocates fixed-size GPU storage per texture: a source that changes size needs a fresh allocation */
  private srcSize = new WeakMap<THREE.Texture, string>();
  private reallocOnResize(tex: THREE.Texture | null, w: number, h: number) {
    if (!tex) return;
    const k = `${w}x${h}`;
    const prev = this.srcSize.get(tex);
    if (prev === k) return;
    if (prev !== undefined) tex.dispose();
    this.srcSize.set(tex, k);
  }

  setOverlay(c: HTMLCanvasElement | null) {
    if (c === this.overlayCanvas) return;
    this.overlayTex?.dispose();
    this.overlayCanvas = c;
    this.overlayTex = c ? new THREE.CanvasTexture(c) : null;
    if (this.overlayTex) {
      this.overlayTex.minFilter = THREE.LinearFilter;
      this.overlayTex.generateMipmaps = false;
    }
  }

  private updateCamMap(mirror: boolean) {
    const sa = this.w / this.h;
    const ca = this.video && this.video.videoWidth ? this.video.videoWidth / this.video.videoHeight : 16 / 9;
    if (sa > ca) this.camMap.set(1, ca / sa, mirror ? 1 : 0, 0);
    else this.camMap.set(sa / ca, 1, mirror ? 1 : 0, 0);
  }

  private updateMask(fs: FrameState) {
    const v = fs.vision;
    if (!v.mask || v.maskVersion === this.maskVersion) return;
    this.maskVersion = v.maskVersion;
    if (!this.maskTex || this.maskTex.image.width !== v.maskW || this.maskTex.image.height !== v.maskH) {
      this.maskTex?.dispose();
      this.maskTex = new THREE.DataTexture(new Float32Array(v.maskW * v.maskH), v.maskW, v.maskH, THREE.RedFormat, THREE.FloatType);
      this.maskTex.minFilter = this.maskTex.magFilter = THREE.LinearFilter;
    }
    (this.maskTex.image.data as Float32Array).set(v.mask);
    let sum = 0;
    for (let i = 0; i < v.mask.length; i += 7) sum += v.mask[i];
    this.maskCover = (sum * 7) / v.mask.length;
    this.maskTex.needsUpdate = true;
    this.maskHead = (this.maskHead + 1) % MASK_DEPTH;
    this.copyPass.u.tSrc.value = this.maskTex;
    this.copyPass.render(this.renderer, this.maskHist, this.maskHead);
    if (fs.scene.fossil > 0.01) Engine.fossil.deposit(v.mask, v.maskW, v.maskH);
  }

  private renderFossils(fs: FrameState) {
    const field = Engine.fossil;
    const on = fs.scene.fossil > 0.01;
    if (!on && this.fossilOn) field.pause();
    this.fossilOn = on;
    if (!on) return;
    const a = fs.audio;
    if (a.dropHit) {
      field.shatter();
      this.crack = 1;
    }
    this.crack = Math.max(0, this.crack - fs.dt / 0.4);
    field.step(fs.dt);
    this.fossilLayer.upload(field);
    const u = this.fossilLayer.u;
    u.uOpacity.value = fs.scene.fossil;
    u.uTime.value = fs.t;
    u.uBuild.value = a.buildup * fs.modes.intensity;
    u.uCrack.value = this.crack;
    u.uFg.value.copy(this.fg);
    u.uAccent.value.copy(this.accent);
    u.uCamMap.value.copy(this.camMap);
    this.fossilLayer.pass.render(this.renderer, this.sceneRT, 0, false);
  }

  private updateRig(fs: FrameState) {
    const sp = fs.scene;
    const a = fs.audio;
    const k = fs.modes.intensity;
    if (fs.cut > 0.95 && this.lastCut <= 0.95) this.az += (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 1.5);
    this.lastCut = fs.cut;
    this.az += sp.orbit * fs.dt * (0.4 + a.level * 1.2 * k + a.drop * 3);
    const fovRad = (sp.fov * Math.PI) / 180;
    const dFront = 1 / Math.tan(fovRad / 2);
    const orbit = new THREE.Vector3(Math.sin(this.az) * sp.radius, sp.height, Math.cos(this.az) * sp.radius);
    const front = new THREE.Vector3(0, 0, dFront);
    const pos = orbit.lerp(front, sp.frontal);
    const t = fs.t;
    const amp = sp.shake * (0.015 + a.bass * 0.04 * k);
    pos.x += Math.sin(t * 1.7) * Math.sin(t * 0.63) * amp;
    pos.y += Math.sin(t * 1.31 + 1) * Math.cos(t * 0.71) * amp;
    this.cam.position.copy(pos);
    this.cam.fov = sp.fov * (1 - a.kick * 0.05 * k * (1 - sp.frontal * 0.7)) * (1 - fs.cut * 0.1);
    this.cam.aspect = this.w / this.h;
    this.cam.lookAt(0, 0, 0);
    this.cam.rotation.z += Math.sin(t * 0.37) * 0.03 * sp.shake;
    this.cam.updateProjectionMatrix();
  }

  private queueSplats(fs: FrameState) {
    const a = fs.audio;
    const sp = fs.scene;
    if (sp.fluid < 0.01 && sp.fluidPush < 0.01) return;
    const col = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
    const add = (x: number, y: number, ang: number, force: number, c: THREE.Color, radius: number) =>
      this.fluid.queue.push({ x, y, dx: Math.cos(ang) * force, dy: Math.sin(ang) * force, color: c, radius });
    if (a.kickHit) add(0.2 + Math.random() * 0.6, 0.2 + Math.random() * 0.6, Math.random() * 6.28, 500 + a.kick * 900, col(this.fg, 0.5 + a.bass), 0.003);
    if (a.snareHit) add(Math.random(), Math.random(), Math.random() * 6.28, 400, col(this.accent, 0.6), 0.0015);
    if (a.dropHit)
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        add(0.5, 0.5, ang, 1800, col(i % 2 ? this.accent : this.fg, 1.2), 0.004);
      }
    this.splatTimer -= fs.dt;
    if (this.splatTimer < 0) {
      this.splatTimer = 0.4;
      add(0.5 + Math.sin(fs.t * 0.3) * 0.3, 0.5 + Math.cos(fs.t * 0.23) * 0.3, fs.t, 250, col(this.fg, 0.15), 0.002);
    }
    for (const h of fs.vision.hands) {
      const prev = this.prevHands.get(h.side);
      if (prev) {
        const dx = (h.x - prev.x) / Math.max(fs.dt, 1e-3);
        const dy = (h.y - prev.y) / Math.max(fs.dt, 1e-3);
        if (dx * dx + dy * dy > 0.05) this.fluid.queue.push({ x: h.x, y: h.y, dx: dx * 120, dy: dy * 120, color: col(h.open > 0.5 ? this.accent : this.fg, 0.4), radius: 0.002 });
      }
      this.prevHands.set(h.side, { x: h.x, y: h.y });
    }
  }

  render(fs: FrameState) {
    const r = this.renderer;
    const sp = fs.scene;
    const a = fs.audio;
    const k = fs.modes.intensity;
    this.fg.setRGB(...fs.palette.fg);
    this.accent.setRGB(...fs.palette.accent);
    this.accent2.setRGB(...fs.palette.accent2);
    this.updateCamMap(fs.modes.mirror);
    this.updateMask(fs);
    this.updateRig(fs);

    const hasVideo = !!(this.videoTex && fs.vision.active && this.video && this.video.readyState >= 2);
    if (hasVideo) this.reallocOnResize(this.videoTex, this.video!.videoWidth, this.video!.videoHeight);
    const hasMask = hasVideo && !!this.maskTex;
    if (hasVideo) this.flow.update(r, this.videoTex!, fs.dt);

    // fluid
    const fluidOn = sp.fluid > 0.01 || sp.fluidPush > 0.01;
    if (fluidOn) {
      this.queueSplats(fs);
      this.fluid.step(r, fs.dt, hasVideo ? this.flow.texture : null, hasVideo ? 130 : 0, this.camMap, this.accent);
    }

    // morph target
    const word = fs.textTarget.word;
    const key = `${sp.shape}|${sp.shape === 4 ? word + fs.textTarget.version : ''}|${this.w}x${this.h}`;
    if (key !== this.shapeKey && sp.morph > 0.01) {
      this.shapeKey = key;
      this.particles.setShape(sp.shape, this.w / this.h, word);
    }

    // particles
    const pu = this.particles.u;
    if (sp.particles > 0.01) {
      pu.uTime.value = fs.t;
      pu.uDt.value = Math.min(fs.dt, 1 / 30);
      pu.uCurl.value = sp.curl;
      pu.uAttr.value = sp.attractor;
      pu.uAttrType.value = sp.attractorType;
      pu.uMorph.value = sp.morph;
      pu.uSil.value = hasMask ? sp.silhouette : 0;
      pu.uHand.value = sp.hand;
      pu.uFlow.value = sp.flow;
      pu.uFluid.value = fluidOn ? sp.fluidPush : 0;
      pu.uSpeed.value = sp.pSpeed;
      pu.uSpread.value = sp.pSpread;
      pu.uBass.value = a.bass * k;
      pu.uMid.value = a.mid * k;
      pu.uHigh.value = a.high * k;
      pu.uKick.value = a.kick * k;
      pu.uBuild.value = a.buildup;
      pu.uDrop.value = a.drop > 0.6 ? a.drop * k : 0;
      pu.uAspect.value = this.w / this.h;
      pu.uHasMask.value = hasMask ? 1 : 0;
      pu.uHasFlow.value = hasVideo ? 1 : 0;
      pu.uHasFluid.value = fluidOn ? 1 : 0;
      pu.tMask.value = hasMask ? this.maskTex : pu.tMask.value;
      const shatter = Engine.fossil.shatterProgress;
      pu.uShatter.value = this.fossilOn && shatter >= 0 && this.fossilLayer.texture ? 1 - shatter : 0;
      if (this.fossilLayer.texture) pu.tFossil.value = this.fossilLayer.texture;
      pu.tFlow.value = hasVideo ? this.flow.texture : pu.tFlow.value;
      pu.tFluid.value = fluidOn ? this.fluid.velocity : pu.tFluid.value;
      pu.uCamMap.value.copy(this.camMap);
      const hands = pu.uHands.value as THREE.Vector4[];
      hands.forEach((v) => v.set(0, 0, 0, 0));
      fs.vision.hands.slice(0, 2).forEach((h, i) => {
        const aspect = this.w / this.h;
        hands[i].set((h.x * 2 - 1) * aspect, h.y * 2 - 1, h.open > 0.45 ? 1 : -1.5, 1);
      });
      this.particles.step(r);
      const ru = this.particles.renderMat.uniforms;
      ru.uSize.value = sp.pSize * (1 + a.bass * 0.4 * k);
      ru.uScale.value = (this.h / 1080) * 2.4;
      ru.uHigh.value = a.high * k;
      ru.uBright.value = sp.particles * sp.pBright * 0.55 * Math.sqrt(262144 / this.particleCount) * (1 + a.kick * 0.5 * k);
      ru.uRest.value = Math.max(sp.morph, sp.silhouette * (fs.vision.active ? smoothstep(0.01, 0.06, this.maskCover) : 0));
      ru.uTime.value = fs.t;
      ru.uFg.value.copy(this.fg);
      ru.uAccent.value.copy(this.accent);
      ru.uAccent2.value.copy(this.accent2);
    }
    this.particles.points.visible = sp.particles > 0.01;

    // point cloud
    const cu = this.cloud.u;
    this.cloud.points.visible = sp.cloud > 0.01;
    if (this.cloud.points.visible) {
      cu.tSrc.value = hasVideo ? this.videoTex : null;
      cu.uHasSrc.value = hasVideo ? 1 : 0;
      cu.uAspect.value = hasVideo && this.video ? this.video.videoWidth / this.video.videoHeight : this.w / this.h;
      cu.uMirror.value = fs.modes.mirror ? 1 : 0;
      cu.uDepth.value = 1.3;
      cu.uBass.value = a.bass * k;
      cu.uKick.value = a.kick * k;
      cu.uTime.value = fs.t;
      cu.uFg.value.copy(this.fg);
      cu.uAccent.value.copy(this.accent);
      cu.uOpacity.value = sp.cloud * (0.8 + a.level * 0.4);
    }

    this.scope.update(a.waveL, a.waveR, a.stereo, a.level, fs.dt, this.fg, this.accent, sp.scope);
    this.terrain.update(a.spectrum, fs.dt, a.bass, a.level, this.w / this.h, this.fg, this.accent, sp.terrain);
    if (sp.chase > 0.01) this.chase.update(a, fs.dt, this.w / this.h, this.fg, this.accent, sp.chase);
    if (sp.weave > 0.01) this.weave.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.weave);
    if (sp.abyss > 0.01) this.abyss.update(a, fs.dt, this.w / this.h, this.fg, this.accent, sp.abyss, fs.modes.safe);
    if (sp.vacuum > 0.01) this.vacuum.update(a, fs.dt, this.w / this.h, this.fg, this.accent, sp.vacuum, fs.modes.safe);
    if (sp.choir > 0.01) this.choir.update(a, fs.dt, this.w / this.h, this.fg, this.accent, sp.choir, fs.modes.safe);
    this.groove.listen(a, fs.dt);
    if (sp.groove > 0.01) this.groove.update(a, fs.dt, this.w / this.h, this.fg, this.accent, sp.groove, fs.modes.safe);
    if (sp.neighbors > 0.01) this.neighbors.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.neighbors, fs.modes.safe);
    if (sp.marrow > 0.01) this.marrow.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.marrow, fs.modes.safe);
    if (sp.popup > 0.01) this.popup.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.popup, fs.modes.safe);
    const sculpted = this.zoetrope.warm();
    if (this.cold.length && fs.frame % 12 === 0 && (this.cold.length > 1 || sculpted)) {
      r.autoClear = false;
      this.cold.pop()!.render(r, this.tiny, 64, 36);
      r.autoClear = true;
    }
    if (sp.zoetrope > 0.01) this.zoetrope.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.zoetrope, fs.modes.safe);
    if (sp.iris > 0.01) this.iris.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.iris, fs.modes.safe);
    if (sp.airhead > 0.01) this.airhead.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.airhead, fs.modes.safe);
    if (sp.domino > 0.01) this.domino.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.domino, fs.modes.safe);
    if (sp.yarn > 0.01) this.yarn.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.yarn, fs.modes.safe);
    if (sp.jello > 0.01) this.jello.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.jello, fs.modes.safe);
    if (sp.ricochet > 0.01) this.ricochet.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.ricochet, fs.modes.safe);
    if (sp.starlings > 0.01) this.starlings.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.starlings, fs.modes.safe);
    if (sp.penrose > 0.01) this.penrose.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.penrose, fs.modes.safe);
    if (sp.umbra > 0.01) this.umbra.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.umbra, fs.modes.safe);
    if (sp.xray > 0.01) this.xray.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.xray, fs.modes.safe);
    if (sp.crash > 0.01) this.crash.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.crash, fs.modes.safe);
    if (sp.vitray > 0.01) this.vitray.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.vitray, fs.modes.safe);
    if (sp.ebru > 0.01) this.ebru.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.ebru, fs.modes.safe);
    if (sp.globe > 0.01) this.globe.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.globe, fs.modes.safe);
    if (sp.popcorn > 0.01) this.popcorn.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.popcorn, fs.modes.safe);
    if (sp.metro > 0.01) this.metro.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.metro, fs.modes.safe);
    if (sp.zen > 0.01) this.zen.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.zen, fs.modes.safe);
    if (sp.bricks > 0.01) this.bricks.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.bricks, fs.modes.safe);
    if (sp.chalk > 0.01) this.chalk.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.chalk, fs.modes.safe);
    if (sp.doner > 0.01) this.doner.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.doner, fs.modes.safe);
    if (sp.tribun > 0.01) this.tribun.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.tribun, fs.modes.safe);
    if (sp.laundry > 0.01) this.laundry.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.laundry, fs.modes.safe);
    if (sp.amphora > 0.01) this.amphora.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.amphora, fs.modes.safe);
    if (sp.matryoshka > 0.01) this.matryoshka.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.matryoshka, fs.modes.safe);
    if (sp.carpet > 0.01) this.carpet.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.carpet, fs.modes.safe);
    if (sp.cards > 0.01) this.cards.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.cards, fs.modes.safe);
    if (sp.museum > 0.01) this.museum.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.museum, fs.modes.safe);
    if (sp.pinball > 0.01) this.pinball.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.pinball, fs.modes.safe);
    if (sp.sailor > 0.01) this.sailor.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.sailor, fs.modes.safe);
    if (sp.mitosis > 0.01) this.mitosis.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.mitosis, fs.modes.safe);
    if (sp.mouth > 0.01) this.mouth.update(a, fs.dt, this.w / this.h, this.fg, this.accent, this.accent2, sp.mouth, fs.modes.safe);

    // compose scene
    r.setRenderTarget(this.sceneRT);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, true);
    if (hasVideo && (sp.camera > 0.01 || sp.echo > 0.01)) {
      const u = this.camLayer.u;
      u.tVideo.value = this.videoTex;
      u.tMask.value = this.maskTex;
      u.tMaskHist.value = this.maskHist.texture;
      u.uHasMask.value = hasMask ? 1 : 0;
      u.uOpacity.value = sp.camera;
      u.uEcho.value = sp.echo;
      u.uHead.value = this.maskHead;
      u.uDepth.value = MASK_DEPTH;
      u.uTime.value = fs.t;
      u.uKick.value = a.kick;
      u.uHigh.value = a.high;
      u.uFg.value.copy(this.fg);
      u.uAccent.value.copy(this.accent);
      u.uAccent2.value.copy(this.accent2);
      u.uCamMap.value.copy(this.camMap);
      this.camLayer.pass.render(r, this.sceneRT, 0, false);
    }
    this.renderFossils(fs);
    if (fluidOn && sp.fluid > 0.01) {
      this.dyePass.u.tDye.value = this.fluid.dyeTexture;
      this.dyePass.u.uOpacity.value = sp.fluid;
      this.dyePass.render(r, this.sceneRT, 0, false);
    }
    r.setRenderTarget(this.sceneRT);
    r.autoClear = false;
    r.render(this.world, this.cam);
    if (sp.terrain > 0.01) r.render(this.terrain.scene, this.terrain.camera);
    if (sp.chase > 0.01) this.chase.render(r, this.sceneRT);
    if (sp.abyss > 0.01) this.abyss.render(r, this.sceneRT);
    if (sp.vacuum > 0.01) {
      this.vacuum.adapt(fs.dt * 1000);
      this.vacuum.render(r, this.sceneRT, this.w, this.h);
    }
    if (sp.choir > 0.01) {
      this.choir.res.adapt(fs.dt * 1000);
      this.choir.render(r, this.sceneRT, this.w, this.h);
    }
    if (sp.groove > 0.01) {
      this.groove.res.adapt(fs.dt * 1000);
      this.groove.render(r, this.sceneRT, this.w, this.h);
    }
    if (sp.neighbors > 0.01) {
      this.neighbors.res.adapt(fs.dt * 1000);
      this.neighbors.render(r, this.sceneRT, this.w, this.h);
    }
    if (sp.marrow > 0.01) r.render(this.marrow.scene, this.marrow.camera);
    if (sp.popup > 0.01) this.popup.render(r, this.sceneRT);
    if (sp.zoetrope > 0.01) this.zoetrope.render(r, this.sceneRT);
    if (sp.iris > 0.01) {
      this.iris.res.adapt(fs.dt * 1000);
      this.iris.render(r, this.sceneRT, this.w, this.h);
    }
    if (sp.airhead > 0.01) this.airhead.render(r, this.sceneRT);
    if (sp.domino > 0.01) this.domino.render(r, this.sceneRT);
    if (sp.yarn > 0.01) this.yarn.render(r, this.sceneRT);
    if (sp.jello > 0.01) {
      this.jello.res.adapt(fs.dt * 1000);
      this.jello.render(r, this.sceneRT);
    }
    if (sp.ricochet > 0.01) this.ricochet.render(r, this.sceneRT);
    if (sp.starlings > 0.01) this.starlings.render(r, this.sceneRT);
    if (sp.penrose > 0.01) this.penrose.render(r, this.sceneRT);
    if (sp.umbra > 0.01) this.umbra.render(r, this.sceneRT);
    if (sp.xray > 0.01) this.xray.render(r, this.sceneRT);
    if (sp.crash > 0.01) this.crash.render(r, this.sceneRT);
    if (sp.vitray > 0.01) this.vitray.render(r, this.sceneRT);
    if (sp.ebru > 0.01) this.ebru.render(r, this.sceneRT);
    if (sp.globe > 0.01) this.globe.render(r, this.sceneRT);
    if (sp.popcorn > 0.01) this.popcorn.render(r, this.sceneRT);
    if (sp.metro > 0.01) this.metro.render(r, this.sceneRT);
    if (sp.zen > 0.01) this.zen.render(r, this.sceneRT);
    if (sp.bricks > 0.01) this.bricks.render(r, this.sceneRT);
    if (sp.chalk > 0.01) this.chalk.render(r, this.sceneRT);
    if (sp.doner > 0.01) this.doner.render(r, this.sceneRT);
    if (sp.tribun > 0.01) this.tribun.render(r, this.sceneRT);
    if (sp.laundry > 0.01) this.laundry.render(r, this.sceneRT);
    if (sp.amphora > 0.01) this.amphora.render(r, this.sceneRT);
    if (sp.matryoshka > 0.01) this.matryoshka.render(r, this.sceneRT);
    if (sp.carpet > 0.01) this.carpet.render(r, this.sceneRT);
    if (sp.cards > 0.01) this.cards.render(r, this.sceneRT);
    if (sp.museum > 0.01) this.museum.render(r, this.sceneRT);
    if (sp.pinball > 0.01) this.pinball.render(r, this.sceneRT);
    if (sp.sailor > 0.01) this.sailor.render(r, this.sceneRT);
    if (sp.mitosis > 0.01) this.mitosis.render(r, this.sceneRT);
    if (sp.mouth > 0.01) this.mouth.render(r, this.sceneRT);
    if (sp.weave > 0.01) {
      r.clearDepth();
      r.render(this.weave.scene, this.weave.camera);
    }
    r.autoClear = true;

    if (sp.chase > 0.05) {
      const c = this.chase;
      this.targets.length = 0;
      const lock = (p: THREE.Vector3, id: number, label: string[]) => {
        if (p.z < 1 && Math.abs(p.x - 0.5) < 0.47 && Math.abs(p.y - 0.5) < 0.46) this.targets.push({ x: p.x, y: p.y, z: p.z, id, label });
      };
      lock(c.screen.runner, 0, ['RUNNER', `SPD ${c.speed.toFixed(1)}  CAM ${c.cam}`]);
      lock(c.screen.pursuer, 1, ['PURSUER', `GAP ${c.gap.toFixed(1)}M`]);
    }

    if (sp.weave > 0.05) {
      const w = this.weave;
      this.targets.length = 0;
      const lock = (p: THREE.Vector3, id: number, label: string[]) => {
        if (p.z < 1 && Math.abs(p.x - 0.5) < 0.47 && Math.abs(p.y - 0.5) < 0.46) this.targets.push({ x: p.x, y: p.y, z: p.z, id, label });
      };
      lock(w.screen.spider, 0, ['ARANEUS', `SILK ${w.silk.toFixed(0)}M  CAM ${w.cam}`]);
      lock(w.screen.hub, 1, ['WEB', `${Math.round(w.progress * 100)}%  ${w.phase.toUpperCase()}`]);
    }

    if (sp.abyss > 0.05) {
      const ab = this.abyss;
      this.targets.length = 0;
      const lock = (p: THREE.Vector3, id: number, label: string[]) => {
        if (p.z < 1 && Math.abs(p.x - 0.5) < 0.47 && Math.abs(p.y - 0.5) < 0.46) this.targets.push({ x: p.x, y: p.y, z: p.z, id, label });
      };
      lock(ab.screen.diver, 0, ['DIVER', `DEPTH ${ab.depth.toFixed(1)}M  LAP ${ab.swim.peakLap}  CAM ${ab.cam}`]);
      if (ab.eelVis > 0.3) lock(ab.screen.eel, 1, ['UNKNOWN', 'SIGNAL —']);
    }

    if (sp.vacuum > 0.05) {
      const vc = this.vacuum;
      this.targets.length = 0;
      const lock = (p: THREE.Vector3, id: number, label: string[]) => {
        if (p.z < 1 && Math.abs(p.x - 0.5) < 0.47 && Math.abs(p.y - 0.5) < 0.46) this.targets.push({ x: p.x, y: p.y, z: p.z, id, label });
      };
      lock(vc.screen.cat, 0, ['HUNTER', `SUCK ${(vc.choreo.suck * 100) | 0}%  CAM ${vc.cam}`]);
      lock(vc.screen.prey, 1, ['PREY', `CAUGHT ${vc.caught}`]);
    }

    if (sp.choir > 0.05) {
      const ch = this.choir, p = ch.screen.solo;
      this.targets.length = 0;
      if (ch.cam !== 'SWALLOW' && p.z < 1 && Math.abs(p.x - 0.5) < 0.47 && Math.abs(p.y - 0.5) < 0.46)
        this.targets.push({ x: p.x, y: p.y, z: p.z, id: 0, label: ['SOLOIST', `VOICE ${(ch.mouth * 100) | 0}%  CHOIR ${(ch.choir * 100) | 0}%  CAM ${ch.cam}`] });
    }

    if (sp.groove > 0.05) {
      const g = this.groove, p = g.screen.tip;
      this.targets.length = 0;
      if (p.z < 1 && Math.abs(p.x - 0.5) < 0.47 && Math.abs(p.y - 0.5) < 0.46)
        this.targets.push({ x: p.x, y: p.y, z: p.z, id: 0, label: ['CUTTER', `SIDE ${g.side ? 'B' : 'A'}  TURN ${g.turns.toFixed(1)}  CAM ${g.cam}`] });
    }

    if (sp.neighbors > 0.05) {
      const nb = this.neighbors, p = nb.screen.star;
      this.targets.length = 0;
      if ((nb.cam === 'WINDOW' || nb.cam === 'LONELY') && p.z < 1 && Math.abs(p.x - 0.5) < 0.47 && Math.abs(p.y - 0.5) < 0.46)
        this.targets.push({ x: p.x, y: p.y, z: p.z, id: 0, label: [`FLAT ${nb.star.floor}${String.fromCharCode(65 + nb.star.col)}`, `TWIST ${Math.round((nb.twist * 180) / Math.PI)}°  CAM ${nb.cam}`] });
    }

    if (sp.marrow > 0.05) {
      const mr = this.marrow;
      this.targets.length = 0;
      const lock = (p: THREE.Vector3, id: number, label: string[]) => {
        if (p.z < 1 && Math.abs(p.x - 0.5) < 0.47 && Math.abs(p.y - 0.5) < 0.46) this.targets.push({ x: p.x, y: p.y, z: p.z, id, label });
      };
      lock(mr.screen.heart, 0, ['HEART', `${Math.round(a.bpm)} BPM  CAM ${mr.cam}`]);
    }

    if (sp.popup > 0.05 || sp.zoetrope > 0.05 || sp.iris > 0.05 || sp.airhead > 0.05 || sp.domino > 0.05 || sp.yarn > 0.05 || sp.jello > 0.05 || sp.ricochet > 0.05 || sp.starlings > 0.05 || sp.penrose > 0.05 || sp.umbra > 0.05 || sp.xray > 0.05 || sp.crash > 0.05 || sp.vitray > 0.05 || sp.ebru > 0.05 || sp.globe > 0.05 || sp.popcorn > 0.05 || sp.metro > 0.05 || sp.zen > 0.05 || sp.bricks > 0.05 || sp.chalk > 0.05 || sp.doner > 0.05 || sp.tribun > 0.05 || sp.laundry > 0.05 || sp.amphora > 0.05 || sp.matryoshka > 0.05 || sp.carpet > 0.05 || sp.cards > 0.05 || sp.museum > 0.05 || sp.pinball > 0.05 || sp.sailor > 0.05 || sp.mitosis > 0.05 || sp.mouth > 0.05) this.targets.length = 0;

    // HUD target locks on live particles (cheap 16-pixel readback, not every frame)
    if (fs.frame % 8 === 0 && sp.particles > 0.05 && sp.chase <= 0.05 && sp.weave <= 0.05 && sp.abyss <= 0.05 && sp.vacuum <= 0.05 && sp.choir <= 0.05 && sp.groove <= 0.05 && sp.neighbors <= 0.05 && sp.marrow <= 0.05 && sp.popup <= 0.05 && sp.zoetrope <= 0.05 && sp.iris <= 0.05 && sp.airhead <= 0.05 && sp.domino <= 0.05 && sp.yarn <= 0.05 && sp.jello <= 0.05 && sp.ricochet <= 0.05 && sp.starlings <= 0.05 && sp.penrose <= 0.05 && sp.umbra <= 0.05 && sp.xray <= 0.05 && sp.crash <= 0.05 && sp.vitray <= 0.05 && sp.ebru <= 0.05 && sp.globe <= 0.05 && sp.popcorn <= 0.05 && sp.metro <= 0.05 && sp.zen <= 0.05 && sp.bricks <= 0.05 && sp.chalk <= 0.05 && sp.doner <= 0.05 && sp.tribun <= 0.05 && sp.laundry <= 0.05 && sp.amphora <= 0.05 && sp.matryoshka <= 0.05 && sp.carpet <= 0.05 && sp.cards <= 0.05 && sp.museum <= 0.05 && sp.pinball <= 0.05 && sp.sailor <= 0.05 && sp.mitosis <= 0.05 && sp.mouth <= 0.05) {
      this.targets.length = 0;
      const v = new THREE.Vector3();
      this.particles.sample(r, 12).forEach((p, i) => {
        if (p.life <= 0.05) return;
        v.set(p.x, p.y, p.z).project(this.cam);
        if (Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.92 && v.z < 1) this.targets.push({ x: v.x * 0.5 + 0.5, y: v.y * 0.5 + 0.5, z: p.z, id: i });
      });
    }

    if (this.overlayTex) {
      this.reallocOnResize(this.overlayTex, this.overlayCanvas!.width, this.overlayCanvas!.height);
      this.overlayTex.needsUpdate = true;
    }
    this.blackLevel = lerp(this.blackLevel, fs.modes.black ? 1 : 0, clamp(fs.dt * 6));
    this.post.setBlack(this.blackLevel);
    const vel = hasVideo ? this.flow.texture : fluidOn ? this.fluid.velocity : null;
    const velScale = hasVideo ? 0.02 : fluidOn ? 0.00006 : 0;
    this.post.render(r, fs, { scene: this.sceneRT.texture, vel, velScale, overlay: this.overlayTex }, this.fg, this.accent, fs.modes.brightness);
  }

  dispose() {
    this.particles.dispose();
    this.fluid.dispose();
    this.flow.dispose();
    this.terrain.dispose();
    this.scope.dispose();
    this.cloud.dispose();
    this.camLayer.dispose();
    this.chase.dispose();
    this.weave.dispose();
    this.abyss.dispose();
    this.vacuum.dispose();
    this.choir.dispose();
    this.groove.dispose();
    this.neighbors.dispose();
    this.marrow.dispose();
    this.popup.dispose();
    this.zoetrope.dispose();
    this.iris.dispose();
    this.airhead.dispose();
    this.domino.dispose();
    this.yarn.dispose();
    this.jello.dispose();
    this.ricochet.dispose();
    this.starlings.dispose();
    this.penrose.dispose();
    this.umbra.dispose();
    this.xray.dispose();
    this.crash.dispose();
    this.vitray.dispose();
    this.ebru.dispose();
    this.globe.dispose();
    this.popcorn.dispose();
    this.metro.dispose();
    this.zen.dispose();
    this.bricks.dispose();
    this.chalk.dispose();
    this.doner.dispose();
    this.tribun.dispose();
    this.laundry.dispose();
    this.amphora.dispose();
    this.matryoshka.dispose();
    this.carpet.dispose();
    this.cards.dispose();
    this.museum.dispose();
    this.pinball.dispose();
    this.sailor.dispose();
    this.mitosis.dispose();
    this.mouth.dispose();
    this.tiny.dispose();
    this.fossilLayer.dispose();
    this.post.dispose();
    this.dyePass.dispose();
    this.copyPass.dispose();
    this.videoTex?.dispose();
    this.maskTex?.dispose();
    this.maskHist.dispose();
    this.overlayTex?.dispose();
    this.sceneRT.dispose();
    this.renderer.dispose();
  }
}
