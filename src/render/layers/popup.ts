import * as THREE from 'three';
import type { AudioFeatures } from '../../audio/audioEngine';
import { clamp, lerp, smoothstep } from '../../util/math';
import { Pass, makeRT } from '../pass';
import { INKS, SPREADS, type Card, type Ink, type Live } from '../../popup/cards';

export const POPUP_CAMS = ['DESK', 'INSIDE', 'ABOVE', 'CORNER'] as const;
export type PopupCam = (typeof POPUP_CAMS)[number];
export const PAGE = { w: 5, d: 7.4 };
const TURN = 1.5; // seconds: fold down, turn the leaf, stand up
const SCRAPS = 260;
const LEAF_SEG = 24;

// The book is drawn in the colours the screen should show. Post applies pow(1.3) and an ACES curve, so undo both here.
export const PRINT_COMP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tMap; uniform float uFade;
void main(){
  vec3 y = clamp(texture(tMap, vUv).rgb, 0.0, 0.93);
  vec3 b = 0.59 * y - 0.03, x = (b + sqrt(b * b + 4.0 * (2.51 - 2.43 * y) * 0.14 * y)) / (2.0 * (2.51 - 2.43 * y));
  gl_FragColor = vec4(pow(max(x, 0.0), vec3(1.0 / 1.3)) * uFade, 1.0);
}`;

/** back-out easing: paper overshoots before it stands */
const pop = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2);

interface Piece { card: Card; hinge: THREE.Object3D; body: THREE.Object3D }

/** POPUP: a two-ink pop-up book. Build-ups squeeze it shut, the drop bursts it open on a new spread. */
export class Popup {
  cam: PopupCam = 'DESK';
  /** index of the open spread */
  at = 0;
  /** 0 = lying open, 1 = shut */
  shut = 0;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 80);

  private next = 0;
  private turnT = TURN; // >= TURN: no leaf in the air
  private born = 0; // seconds since the open spread began to stand up
  private time = 0;
  private camT = 0;
  private bars = 0;
  private side = 1;
  private beat = 0;
  private jolt = 0;
  /** 0 = day, 1 = night: the light goes low behind the book and the cards turn into silhouettes */
  private night = 0;
  private left = new THREE.Group();
  private right = new THREE.Group();
  private book = new THREE.Group();
  private spreads: { group: THREE.Group[]; pieces: Piece[] }[] = [];
  private ink: Record<Ink, THREE.MeshLambertMaterial>;
  private core: THREE.MeshLambertMaterial;
  private desk: THREE.MeshLambertMaterial;
  private leaf: THREE.Mesh;
  private scraps: THREE.InstancedMesh;
  private bits = Array.from({ length: SCRAPS }, () => ({ p: new THREE.Vector3(0, -50, 0), v: new THREE.Vector3(), r: Math.random() * 6, w: 1 }));
  private sun = new THREE.DirectionalLight(0xffffff, 2.3);
  private sky = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.0);
  private glow = new THREE.PointLight(0xffffff, 0, 14, 1.4);
  private look = new THREE.Vector3(0, 0.8, 0);
  private uniforms = { uDots: { value: 7 } };
  private rt = makeRT(2, 2, { depth: true, samples: 4 });
  private comp = new Pass(PRINT_COMP, { tMap: { value: this.rt.texture }, uFade: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });

  constructor() {
    const paper = () => {
      const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
      // printed look: fibres in the paper, and shadows screened into halftone dots like a risograph
      m.onBeforeCompile = (s) => {
        s.uniforms.uDots = this.uniforms.uDots;
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>
            uniform float uDots;
            float ph(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
          .replace('#include <opaque_fragment>', `#include <opaque_fragment>
            { vec3 full = diffuseColor.rgb; float k = clamp(dot(gl_FragColor.rgb, vec3(0.333)) / max(dot(full, vec3(0.333)), 0.02), 0.0, 1.2);
              vec2 q = mat2(0.866, -0.5, 0.5, 0.866) * gl_FragCoord.xy / uDots; float d = length(fract(q) - 0.5);
              float r = sqrt(clamp(0.86 - k, 0.0, 1.0)) * 0.72; float dotm = smoothstep(r + 0.08, r - 0.08, d) * step(0.1, r);
              gl_FragColor.rgb = full * mix(clamp(k + 0.18, 0.0, 1.0), 0.34, dotm) * (0.95 + 0.1 * ph(floor(gl_FragCoord.xy * 0.5))); }`);
      };
      return m;
    };
    this.ink = Object.fromEntries(INKS.map((k) => [k, paper()])) as Record<Ink, THREE.MeshLambertMaterial>;
    this.core = paper();
    this.desk = paper();

    this.scene.add(this.book, this.sky, this.sun, this.sun.target, this.glow);
    this.sun.position.set(-5.5, 9, 9);
    this.scene.background = new THREE.Color();
    this.scene.fog = new THREE.Fog(0, 16, 42);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 });
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.02;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), this.desk);
    top.position.y = -0.36;
    top.receiveShadow = true;
    this.scene.add(top);

    for (const [page, s] of [[this.left, -1], [this.right, 1]] as const) {
      const cover = new THREE.Mesh(new THREE.BoxGeometry(PAGE.w + 0.25, 0.08, PAGE.d + 0.4), this.ink.accent);
      cover.position.set((s * (PAGE.w + 0.25)) / 2, -0.3, 0);
      const block = new THREE.Mesh(new THREE.BoxGeometry(PAGE.w, 0.24, PAGE.d), this.ink.paper);
      block.position.set((s * PAGE.w) / 2, -0.13, 0);
      for (const m of [cover, block]) m.castShadow = m.receiveShadow = true;
      page.add(cover, block);
      this.book.add(page);
    }
    for (const sp of SPREADS) this.spreads.push(this.fold(sp.cards));

    const lg = new THREE.PlaneGeometry(PAGE.w, PAGE.d, LEAF_SEG, 1);
    this.leaf = new THREE.Mesh(lg, this.ink.paper);
    this.leaf.castShadow = true;
    this.leaf.frustumCulled = false;
    this.book.add(this.leaf);

    this.scraps = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.13), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), SCRAPS);
    this.scraps.castShadow = true;
    this.scraps.frustumCulled = false;
    for (let i = 0; i < SCRAPS; i++) this.scraps.setColorAt(i, new THREE.Color(1, 1, 1));
    this.scene.add(this.scraps);
  }

  /** hang every card of a spread on a hinge in the page it belongs to */
  private fold(cards: Card[]) {
    const group = [new THREE.Group(), new THREE.Group()];
    this.left.add(group[0]);
    this.right.add(group[1]);
    const pieces = cards.map((card, i) => {
      const geo = new THREE.ExtrudeGeometry(card.shape, { depth: 0.035, bevelEnabled: false, curveSegments: 14 });
      const mesh = new THREE.Mesh(geo, [this.ink[card.ink], this.core]);
      mesh.castShadow = mesh.receiveShadow = true;
      const hinge = new THREE.Object3D(), body = new THREE.Object3D();
      hinge.position.set(card.x, 0.004 + (i % 9) * 0.002, card.z);
      body.add(mesh);
      hinge.add(body);
      if (card.yaw) mesh.rotation.y = card.yaw;
      group[card.x < 0 ? 0 : 1].add(hinge);
      return { card, hinge, body };
    });
    return { group, pieces };
  }

  get name() {
    return SPREADS[this.at].name;
  }

  update(a: AudioFeatures, dt: number, aspect: number, fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, safe: boolean) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.camT += dt;
    this.born += dt;
    const ease = (from: number, to: number, tau: number) => lerp(from, to, 1 - Math.exp(-dt / tau));
    this.beat += (dt * a.bpm) / 60;
    const err = a.beatPhase - (this.beat % 1);
    this.beat += (err - Math.round(err)) * Math.min(1, dt * 4);

    this.direct(a);
    this.turnLeaf(dt);
    const build = a.state === 'build' ? smoothstep(0.1, 0.9, a.buildup) : 0;
    this.shut = ease(this.shut, build, a.state === 'build' ? 0.5 : 0.1);
    this.jolt = ease(this.jolt, 0, 0.35);
    this.night = ease(this.night, a.state === 'breakdown' ? 1 : 0, a.state === 'breakdown' ? 1.6 : 0.35);

    // the book itself: halves come up as it shuts, and it rattles
    const rattle = this.shut * this.shut * 0.05;
    this.right.rotation.z = this.shut * 1.38;
    this.left.rotation.z = -this.shut * 1.38;
    this.book.position.y = this.jolt * 0.5;
    this.book.rotation.set(Math.sin(this.time * 47) * rattle, Math.sin(this.time * 31) * rattle * 0.6, Math.sin(this.time * 53) * rattle);

    const live: Live = { a, t: this.time, beat: this.beat, rise: 1 };
    this.spreads.forEach((s, i) => {
      const on = i === this.at;
      s.group.forEach((g) => (g.visible = on));
      if (!on) return;
      const down = this.turnT < TURN * 0.33 && this.next !== this.at ? 1 - this.turnT / (TURN * 0.33) : 1;
      for (const { card, hinge, body } of s.pieces) {
        const k = pop(clamp((this.born - card.late * 0.8) / 0.45)) * down * (1 - 0.94 * this.shut);
        hinge.rotation.x = -(1 - k) * (Math.PI / 2 - 0.02) + this.jolt * 0.25 * Math.sin(card.x * 3 + this.time * 20)
          - this.nod(Math.hypot(card.x, card.z)) * a.bass * 0.34 * k;
        hinge.visible = k > 0.01;
        card.act?.(body, live);
        // moving parts slide back into the page while the card lies down
        body.position.multiplyScalar(clamp(k));
      }
    });

    this.blow(a, dt);
    this.colour(fg, accent, accent2, opacity, a, safe);
    this.place(aspect);
  }

  /** a beat travels outward from the spine and tips the cards back as it passes */
  private nod(dist: number) {
    const p = this.beat - dist * 0.07;
    return Math.exp(-(p - Math.floor(p)) * 4.5);
  }

  private direct(a: AudioFeatures) {
    if (a.barHit) this.bars++;
    if (a.dropHit) {
      this.at = this.next = (this.at + 1) % SPREADS.length; // it was shut: nobody saw the page change
      this.turnT = TURN;
      this.born = 0;
      this.jolt = 1;
      this.setCam('DESK');
      for (const b of this.bits) {
        const an = Math.random() * Math.PI * 2, r = Math.random();
        b.p.set(Math.cos(an) * r * 1.5, 0.4, Math.sin(an) * r * 2.5);
        b.v.set(Math.cos(an) * (2 + r * 5), 7 + Math.random() * 8, Math.sin(an) * (2 + r * 5));
      }
    } else if (a.state === 'build') {
      if (this.cam === 'INSIDE' || this.cam === 'CORNER') this.setCam('DESK'); // the pages would close on the lens
    } else if (this.bars >= 4 && this.camT > 5) {
      const i = POPUP_CAMS.indexOf(this.cam);
      this.setCam(POPUP_CAMS[(i + 1) % POPUP_CAMS.length]);
      if (i % 2 === 1 && this.shut < 0.05) this.flip(); // a new spread every second shot
    }
  }

  private flip() {
    this.next = (this.at + 1) % SPREADS.length;
    this.turnT = 0;
  }

  private turnLeaf(dt: number) {
    if (this.turnT < TURN) {
      this.turnT += dt;
      if (this.turnT > TURN * 0.33 && this.at !== this.next) {
        this.at = this.next;
        this.born = -TURN * 0.35; // the leaf has to land first
      }
    }
    const k = clamp((this.turnT / TURN - 0.25) / 0.6);
    this.leaf.visible = k > 0 && k < 1;
    if (!this.leaf.visible) return;
    const an = (k * k * (3 - 2 * k)) * Math.PI, bend = Math.sin(k * Math.PI) * 0.9, p = this.leaf.geometry.getAttribute('position') as THREE.BufferAttribute;
    // integrate a curved strip outward from the spine
    let x = 0, y = 0.02;
    const xs = [x], ys = [y];
    for (let i = 1; i <= LEAF_SEG; i++) {
      const th = clamp(an + bend * (0.5 - i / LEAF_SEG), 0, Math.PI);
      x += (Math.cos(th) * PAGE.w) / LEAF_SEG;
      y += (Math.sin(th) * PAGE.w) / LEAF_SEG;
      xs.push(x);
      ys.push(y);
    }
    for (let i = 0; i <= LEAF_SEG; i++) for (let j = 0; j < 2; j++) p.setXYZ(j * (LEAF_SEG + 1) + i, xs[i], ys[i], (j ? 1 : -1) * PAGE.d * 0.5);
    p.needsUpdate = true;
    this.leaf.geometry.computeVertexNormals();
  }

  /** confetti: leftovers of the die cutting; the bass keeps kicking what lies on the desk */
  private blow(a: AudioFeatures, dt: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    this.bits.forEach((b, i) => {
      if (b.p.y > -10) {
        const low = -0.33;
        b.v.y -= 7 * dt;
        b.v.multiplyScalar(Math.exp(-dt * (b.v.y < 0 ? 2.2 : 0.7)));
        b.p.addScaledVector(b.v, dt);
        b.p.x += Math.sin(this.time * 3 + b.r * 5) * dt * 0.5 * (b.p.y > low ? 1 : 0);
        if (b.p.y <= low) {
          b.p.y = low;
          b.v.set(0, a.kickHit ? 1 + ((i * 7) % 10) * 0.18 : 0, 0);
          b.w = Math.max(0, b.w - dt * 6);
        } else b.w = 1;
        b.r += dt * 5 * b.w;
      }
      e.set(b.w * b.r - Math.PI / 2, b.w * b.r * 0.7, i);
      m.compose(b.p, q.setFromEuler(e), one);
      this.scraps.setMatrixAt(i, m);
    });
    this.scraps.instanceMatrix.needsUpdate = true;
  }

  private colour(fg: THREE.Color, accent: THREE.Color, accent2: THREE.Color, opacity: number, a: AudioFeatures, safe: boolean) {
    const cream = new THREE.Color(0.93, 0.89, 0.8).lerp(fg, 0.25), i = this.ink;
    i.paper.color.copy(cream);
    this.core.color.copy(cream).multiplyScalar(1.05);
    i.accent.color.copy(accent).lerp(cream, 0.06);
    i.accent2.color.copy(accent2).lerp(cream, 0.12);
    i.dark.color.copy(accent).multiplyScalar(0.12).add(new THREE.Color(0.035, 0.035, 0.05));
    i.tint.color.copy(accent).lerp(cream, 0.62);
    this.desk.color.copy(accent).lerp(cream, 0.68).multiplyScalar(0.94);
    for (let k = 0; k < SCRAPS; k++) this.scraps.setColorAt(k, i[INKS[k % INKS.length]].color);
    this.scraps.instanceColor!.needsUpdate = true;
    const n = this.night, swing = Math.sin(this.time * 0.13) * 0.5;
    this.sun.position.set(-5.5 + swing * 5, 9, 9).lerp(new THREE.Vector3(swing * 9, 4.6, -11), n);
    this.sun.intensity = lerp(2.7, 2.2, n);
    this.sky.intensity = lerp(1.45, 0.3, n) * (1 - this.shut * 0.45);
    // the horizon is lit like the desk, so the two meet without a line
    const horizon = this.scene.background as THREE.Color;
    horizon.copy(this.desk.color).multiplyScalar(lerp(1, 0.16, n)).lerp(accent, n * 0.12);
    this.scene.fog!.color.copy(horizon);
    this.comp.u.uFade.value = opacity;
    // light leaks out of the closing book
    this.glow.color.copy(accent).lerp(fg, 0.5);
    this.glow.intensity = (this.shut * 26 + this.jolt * 40 * (safe ? 0.4 : 1) + a.kick * 2 + n * (5 + a.kick * 9));
    this.glow.position.set(0, 1.2 + this.shut * 2.2, 0);
  }

  private setCam(c: PopupCam) {
    this.cam = c;
    this.camT = 0;
    this.bars = 0;
    this.side = -this.side;
  }

  private place(aspect: number) {
    const c = this.camera, t = this.camT, s = this.name === 'DRAGON' ? 1 : this.side, // the dragon's scales face right
      look = new THREE.Vector3(0, 0.9, 0);
    let fov = 38;
    if (this.cam === 'DESK') {
      const an = s * (0.45 - t * 0.05);
      c.position.set(Math.sin(an) * 12.5, 6.4 - t * 0.08, Math.cos(an) * 12.5);
    } else if (this.cam === 'INSIDE') {
      c.position.set(s * (1.6 - t * 0.12), 0.95, 5.2 - t * 0.22);
      look.set(-s * 0.4, 1.25, -2);
      fov = 58;
    } else if (this.cam === 'ABOVE') {
      const an = s * (0.2 + t * 0.06);
      c.position.set(Math.sin(an) * 4.5, 12.5 - t * 0.2, Math.cos(an) * 4.5);
      look.set(0, 0, 0);
      fov = 44;
    } else {
      c.position.set(s * (7.6 - t * 0.15), 2.3 + t * 0.05, 6.4 - t * 0.15);
      look.set(s * 0.6, 0.95, 0);
      fov = 36;
    }
    this.look.copy(look);
    c.fov = fov;
    c.aspect = aspect;
    c.updateProjectionMatrix();
    c.lookAt(this.look);
    c.updateMatrixWorld();
  }

  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget) {
    if (this.rt.width !== target.width || this.rt.height !== target.height) this.rt.setSize(target.width, target.height);
    const was = r.shadowMap.enabled, type = r.shadowMap.type;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.uniforms.uDots.value = Math.max(4, target.height / 190);
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, this.camera);
    r.shadowMap.enabled = was;
    r.shadowMap.type = type;
    this.comp.render(r, target, 0, false);
  }

  dispose() {
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const m of [...Object.values(this.ink), this.core, this.desk, this.scraps.material as THREE.Material]) m.dispose();
    this.scraps.dispose();
    this.comp.dispose();
    this.rt.dispose();
    this.sun.dispose();
  }
}
