import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { ABYSS, Swim, axisX, axisY } from '../../abyss/swim';
import { FLOOR_FRAG, FLOOR_VERT, FX_FRAG, WATER, createWaterUniforms, makeBeam, waterMaterial, type WaterUniforms } from '../../abyss/shaders';
import { DiverRig } from '../../abyss/diver';
import { buildReef } from '../../abyss/reef';
import { buildBubbles, buildFishMesh, buildReefMeshes, buildSnow } from '../../abyss/meshes';
import { Schools } from '../../abyss/school';
import { buildEel, eelVisibility } from '../../abyss/eel';
import { Pass, makeRT } from '../pass';
import { approach, clamp, lerp, rng, smoothstep } from '../../util/math';

export const ABYSS_CAMS = ['FOLLOW', 'SIDE', 'FACE', 'POV', 'ABOVE'] as const;
export type AbyssCam = (typeof ABYSS_CAMS)[number];

type V3 = THREE.Vector3;
const v = () => new THREE.Vector3();
const L = ABYSS.period;

/** camera offsets in the diver's frame (x right, y up, z forward) */
const OFFSET: Record<AbyssCam, [number, number, number]> = {
  FOLLOW: [0, 1.2, -3.6], SIDE: [3.2, 0.4, 0.6], FACE: [0, 0.25, 2.2], POV: [0, 0.12, 0.35], ABOVE: [0, 5.5, -0.5],
};
const FOV: Record<AbyssCam, number> = { FOLLOW: 58, SIDE: 52, FACE: 50, POV: 72, ABOVE: 56 };
/** a glide into or out of these would pass through the diver */
const CUT = new Set<AbyssCam>(['FACE', 'POV']);

/** camera-facing disc; depth-tested, so the ghost in front of it shows as a silhouette */
const GLOW_VERT = /* glsl */ `
varying vec2 vUv;
varying float vDist;
void main(){
  vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vDist = length(c.xyz);
  vUv = position.xy;
  gl_Position = projectionMatrix * (c + vec4(position.xy * 4.0, 0.0, 0.0));
}
`;
const GLOW_FRAG = /* glsl */ `
${WATER}
uniform float uGlow;
varying vec2 vUv;
varying float vDist;
void main(){
  float r2 = dot(vUv, vUv);
  float g = 0.7 * exp(-r2 * 40.0) + 0.25 * exp(-r2 * 5.0);
  vec3 T = exp(-uSigma * uDensity * vDist);
  gl_FragColor = vec4(vec3(0.75, 0.95, 1.0) * uGlow * g * T * (1.0 - smoothstep(0.7, 1.0, r2)), 1.0);
}
`;

/** Diver swimming against the music's current through an endless dark canyon; one headlamp, physically absorbed light. */
export class Abyss {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.05, 120);
  cam: AbyssCam = 'FOLLOW';
  /** screen positions for the HUD locks (0..1, y up); z = depth, 2 when behind/hidden */
  readonly screen = { diver: v(), eel: v().set(0.5, 0.5, 2) };
  eelVis = 0;
  depth = 38;
  readonly swim = new Swim();
  readonly water: WaterUniforms = createWaterUniforms();

  protected diverPos = v();
  protected lamp = { pos: v(), dir: v().set(0, 0, 1) };
  /** world content repeating every L along z; shifted by whole periods each frame */
  protected readonly periodic = new THREE.Group();
  protected onUpdate: ((t: number, dt: number, a: AudioFeatures) => void)[] = [];

  private r: () => number;
  private time = 0;
  private floor: THREE.Mesh;
  private beam: THREE.Mesh;
  private rig: DiverRig;
  private reefMeshes: ReturnType<typeof buildReefMeshes>;
  private schools: Schools;
  private fish: ReturnType<typeof buildFishMesh>;
  private snow: ReturnType<typeof buildSnow>;
  private bubbles: ReturnType<typeof buildBubbles>;
  private breathT = 0;
  private kickWas = false;
  /** the diver's exact copy one period ahead: the loop made visible when the water clears */
  private ghost: DiverRig;
  private ghostBeam: THREE.Mesh;
  /** the ghost beam's own lamp power: brightened while the water is clear so POV finds it 40 m ahead */
  private ghostPower = { value: v() };
  private reveal = 0;
  /** lamp haze ahead of the ghost, only while the water is clear */
  private ghostGlow: THREE.Mesh;
  private glowU = { value: 0 };
  private eel: ReturnType<typeof buildEel>;
  private flashT = 0;
  private rt = makeRT(2, 2, { depth: true, samples: 4 });
  private fx: Pass;
  private fwd = v().set(0, 0, 1);
  private right = v().set(1, 0, 0);
  private up = v().set(0, 1, 0);
  private camPos = v();
  private camTgt = v();
  private camT = 0;
  private camSnap = true;
  private camSide = 1;
  private prevDiver = v();
  private clearT = 0;
  private tmp = v();
  private tmp2 = v();

  constructor(seed = 1) {
    this.r = rng(seed);
    this.scene.add(this.periodic);

    // 4·L long strip from −L to 3L: with the whole-period shift, at least 40 m behind and 80 m ahead are always covered
    const g = new THREE.PlaneGeometry(16, 4 * L, 96, 384).rotateX(-Math.PI / 2).translate(0, 0, L);
    this.floor = new THREE.Mesh(g, waterMaterial(this.water, FLOOR_VERT, FLOOR_FRAG));
    this.floor.frustumCulled = false;
    this.addPeriodic(this.floor);

    this.reefMeshes = buildReefMeshes(buildReef(seed), this.water);
    for (const m of this.reefMeshes.meshes) this.addPeriodic(m);

    // world-space life around the diver: not periodic
    this.schools = new Schools(seed);
    this.fish = buildFishMesh(this.water);
    this.snow = buildSnow(this.water);
    this.bubbles = buildBubbles(this.water);
    this.scene.add(this.fish.mesh, this.snow.points, this.bubbles.points);
    this.onUpdate.push((t, dt, a) => {
      this.schools.update(t, dt, this.diverPos, this.swim.weird);
      this.fish.sync(this.schools, t);
      this.snow.update(t, this.camera.position, a.high);
      const mask = this.tmp.copy(this.rig.maskLocal).applyMatrix4(this.rig.mesh.matrixWorld);
      const kick = a.kick > 0.6;
      if (kick && !this.kickWas) this.bubbles.emit(mask, 6);
      this.kickWas = kick;
      this.breathT += dt;
      if (this.breathT >= 2.5) { this.breathT -= 2.5; this.bubbles.emit(mask, 14); }
      this.bubbles.update(dt);
    });

    this.beam = makeBeam(this.water);
    this.beam.renderOrder = 10;
    this.rig = new DiverRig(this.water);
    this.ghost = new DiverRig(this.water, this.rig);
    // 40 m off the main lamp cannot light it: it carries its own cone
    this.ghostBeam = makeBeam(this.water);
    this.ghostBeam.renderOrder = 10;
    (this.ghostBeam.material as THREE.ShaderMaterial).uniforms.uLampPower = this.ghostPower;
    this.ghostGlow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), waterMaterial(this.water, GLOW_VERT, GLOW_FRAG, { uGlow: this.glowU }, {
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    this.ghostGlow.frustumCulled = false;
    this.ghostGlow.renderOrder = 11;
    this.eel = buildEel(this.water);
    this.scene.add(this.rig.mesh, this.ghost.mesh, this.beam, this.ghostBeam, this.ghostGlow, this.eel.mesh);

    this.fx = new Pass(FX_FRAG, {
      tScene: { value: this.rt.texture }, uTime: this.water.uTime, uWarp: { value: 1 }, uCA: { value: 0.002 },
      uLampScreen: { value: new THREE.Vector2(0.5, 0.5) }, uShaft: { value: 0 }, uGrain: { value: 1 }, uOpacity: this.water.uOpacity,
    }, { blending: THREE.NormalBlending, transparent: true });
  }

  protected addPeriodic(obj: THREE.Object3D) {
    this.periodic.add(obj);
  }

  setSize(w: number, h: number) {
    this.rt.setSize(w, h);
  }

  /** draw into the own MSAA target, then blend the water FX pass onto `target` */
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    const alpha = r.getClearAlpha(), auto = r.autoClear;
    r.getClearColor(this.tmpCol);
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, true);
    r.render(this.scene, this.camera);
    r.setClearColor(this.tmpCol, alpha);
    this.fx.render(r, target, 0, false);
    r.autoClear = auto;
  }
  private tmpCol = new THREE.Color();

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const t = this.time;
    this.swim.update(a, dt);
    const s = this.swim.s;
    this.periodic.position.z = Math.floor(s / L) * L;

    // diver frame from the canyon axis tangent
    this.diverPos.set(axisX(s), axisY(s) + 0.15 * Math.sin(1.3 * t), s);
    this.fwd.set(axisX(s + 0.5) - axisX(s - 0.5), axisY(s + 0.5) - axisY(s - 0.5), 1).normalize();
    this.right.crossVectors(this.tmp.set(0, 1, 0), this.fwd).normalize();
    this.up.crossVectors(this.fwd, this.right);
    const rig = this.rig.mesh;
    rig.position.copy(this.diverPos);
    rig.lookAt(this.tmp.copy(this.diverPos).add(this.fwd));
    rig.updateMatrixWorld();
    this.rig.update(t, this.swim.effort, a.kick);
    this.ghost.update(t, this.swim.effort, a.kick);
    this.ghost.mesh.position.copy(this.diverPos).setZ(this.diverPos.z + L);
    this.ghost.mesh.quaternion.copy(rig.quaternion);

    // headlamp on the head mount (already tilted down), with a slow search sway
    const lp = this.lamp.pos.copy(this.rig.lampLocal.pos).applyMatrix4(rig.matrixWorld);
    this.lamp.dir.copy(this.rig.lampLocal.dir).transformDirection(rig.matrixWorld)
      .addScaledVector(this.right, 0.09 * Math.sin(t * 0.7) + 0.04 * Math.sin(t * 1.9))
      .addScaledVector(this.up, 0.05 * Math.sin(t * 0.53))
      .normalize();
    this.beam.position.copy(lp);
    this.beam.quaternion.setFromUnitVectors(this.tmp.set(0, -1, 0), this.lamp.dir);
    this.ghostBeam.position.copy(lp).setZ(lp.z + L);
    this.ghostBeam.quaternion.copy(this.beam.quaternion);

    // water: thickens with the build-up, clears for 1.5 s after the drop
    if (a.dropHit) this.clearT = 1.5;
    this.clearT = Math.max(0, this.clearT - dt);
    const want = this.clearT > 0 ? ABYSS.fogClear : a.state === 'build' ? lerp(ABYSS.fogCalm, ABYSS.fogBuild, a.buildup) : ABYSS.fogCalm;
    const tau = this.clearT > 0 ? 0.25 : 0.9;
    const w = this.water;
    w.uDensity.value = approach(w.uDensity.value, want, dt, safe ? Math.max(tau, 0.5) : tau);
    w.uLampPos.value.copy(lp);
    w.uLampDir.value.copy(this.lamp.dir);
    // drop: the lamp flares and dies back over 0.4 s
    if (a.dropHit) this.flashT = 0.4;
    const flash = (safe ? 0.3 : 0.8) * (this.flashT / 0.4);
    this.flashT = Math.max(0, this.flashT - dt);
    const power = 16 * (1 + 0.25 * a.bass + (safe ? 0 : 0.15 * a.kick));
    w.uLampPower.value.set(1, 0.95, 0.85).lerp(this.tmp.set(fg.r, fg.g, fg.b), 0.1).multiplyScalar(power * (1 + flash));
    this.reveal = approach(this.reveal, this.clearT > 0 ? 1 : 0, dt, safe ? 0.5 : 0.2);
    this.ghostPower.value.copy(w.uLampPower.value).multiplyScalar(1 + (safe ? 3 : 7) * this.reveal);
    this.glowU.value = 0.6 * this.reveal;
    this.ghostGlow.visible = this.reveal > 0.01;
    this.ghostGlow.position.copy(this.ghostBeam.position).addScaledVector(this.lamp.dir, 2);
    w.uCaustic.value = 0.02 + 0.02 * a.high;
    w.uTime.value = t;
    w.uWeird.value = this.swim.weird;
    w.uBass.value = a.bass;
    w.uAccent.value.copy(accent);
    w.uFg.value.copy(fg);
    w.uOpacity.value = opacity;
    this.depth = 38 + 3 * this.swim.peakLap - (this.diverPos.y - ABYSS.diverY);

    for (const f of this.onUpdate) f(t, dt, a);

    // the eel only comes near in the build-up; it fades at its loop wrap so it never pops between walls
    const u = t % 14;
    this.eelVis = eelVisibility(a.buildup, a.drop, a.state) * smoothstep(0, 1.5, u) * smoothstep(14, 12.5, u);
    this.eel.sync(t, s, this.eelVis);

    // camera: hard cut to POV on the drop, otherwise every 2 bars (or after 12 s without bars)
    if (a.dropHit) this.nextCam(true, 'POV');
    else if ((a.barHit && this.camT > 1.5 && a.barIndex % 2 === 0) || this.camT > 12) this.nextCam(this.r() < 0.4);
    this.moveCamera(dt, a, aspect);

    const fu = this.fx.u;
    // laps bend the lens further: the loop starts to show
    fu.uWarp.value = 0.6 + 1.4 * this.swim.weird + a.bass * 0.8;
    fu.uCA.value = 0.0015 + (safe ? 0 : a.drop * 0.004 + flash * 0.01);
    fu.uGrain.value = 1;
    this.project(this.tmp.copy(lp), this.tmp2);
    fu.uLampScreen.value.set(this.tmp2.x, this.tmp2.y);
    const off = Math.hypot(this.tmp2.x - 0.5, this.tmp2.y - 0.5);
    fu.uShaft.value = this.tmp2.z > 1 ? 0 : (0.5 + 0.3 * a.bass) * clamp(1.6 - off * 1.4);
    this.project(this.diverPos, this.screen.diver);
    if (this.eelVis > 0.01) this.project(this.tmp.copy(this.eel.head), this.screen.eel);
    else this.screen.eel.set(0.5, 0.5, 2);
  }

  /** switch camera angle; snap = hard cut, else a slow glide */
  nextCam(snap: boolean, force?: AbyssCam) {
    const from = this.cam;
    const opts = ABYSS_CAMS.filter((c) => c !== from);
    this.cam = force ?? opts[Math.floor(this.r() * opts.length)];
    this.camSnap = snap || CUT.has(from) || CUT.has(this.cam);
    this.camT = 0;
    this.camSide = this.r() < 0.5 ? -1 : 1;
  }

  private moveCamera(dt: number, a: AudioFeatures, aspect: number) {
    const d = this.diverPos, F = this.fwd, R = this.right, U = this.up;
    const [ox, oy, oz] = OFFSET[this.cam];
    const pos = this.tmp.copy(d).addScaledVector(R, ox * (this.cam === 'SIDE' ? this.camSide : 1)).addScaledVector(U, oy).addScaledVector(F, oz);
    const tgt = this.tmp2;
    if (this.cam === 'POV') tgt.copy(pos).addScaledVector(F, 10);
    else if (this.cam === 'FACE') tgt.copy(d);
    // the rig's origin is the head: aim SIDE/ABOVE at mid-body so the fins stay in frame
    else tgt.copy(d).addScaledVector(F, this.cam === 'FOLLOW' ? 1.5 : -0.6);

    this.camT += dt;
    // a jump (being hidden, a wrap, a test) cuts instead of sweeping across the canyon
    if (this.prevDiver.distanceToSquared(d) > 25) this.camSnap = true;
    if (this.camSnap) {
      this.camPos.copy(pos);
      this.camTgt.copy(tgt);
      this.camSnap = false;
    } else {
      // carry with the diver first, so smoothing only softens cuts and sway instead of lagging behind
      this.camPos.add(this.tmpD.subVectors(d, this.prevDiver));
      this.camTgt.add(this.tmpD);
      const k = clamp(dt * (this.camT < 1.5 ? 2.5 : 5));
      this.camPos.lerp(pos, k);
      this.camTgt.lerp(tgt, k * 1.3);
    }
    this.prevDiver.copy(d);
    const c = this.camera;
    c.position.copy(this.camPos);
    c.up.copy(this.cam === 'ABOVE' ? F : U);
    c.lookAt(this.camTgt);
    c.fov = lerp(c.fov, FOV[this.cam] + a.drop * 8 - a.buildup * 5, clamp(dt * 4));
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
  private tmpD = v();

  private project(p: V3, out: V3) {
    out.copy(p).project(this.camera);
    const behind = out.z > 1;
    out.set(out.x * 0.5 + 0.5, out.y * 0.5 + 0.5, behind ? 2 : out.z);
  }

  dispose() {
    // the rigs own their shared GPU side: take them out so the traverse cannot free it twice
    this.periodic.remove(...this.reefMeshes.meshes);
    this.scene.remove(this.rig.mesh, this.ghost.mesh, this.fish.mesh, this.snow.points, this.bubbles.points, this.eel.mesh);
    this.rig.dispose();
    this.ghost.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.reefMeshes.dispose();
    this.fish.dispose();
    this.snow.dispose();
    this.bubbles.dispose();
    this.eel.dispose();
    this.rt.dispose();
    this.fx.dispose();
  }
}
