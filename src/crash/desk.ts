import type { AudioFeatures } from '../audio/audioEngine';
import { clamp, lerp } from '../util/math';

export const W = 400, H = 300, BAR = 16;
export const DIALOG = { w: 152, h: 58 };
const ERRORS = [
  ['HATA', 'Bas çok ağır.', 'Masa taşıyamıyor.'], ['kick.dll', 'Dosya bulunamadı.', 'Zaten her yerdeydi.'], ['KEDİ.EXE', 'Kedi yanıt vermiyor.', 'Çünkü kedi.'], ['DROP', 'Drop yükleniyor...', '%99'],
  ['SES KARTI', 'Ses kartı terliyor.', 'Üfler misin?'], ['KOMŞU.EXE', 'Kapıya vuruyor.', 'Ritmi tutuyor.'], ['HATA HATASI', 'Hata gösterilirken', 'hata oluştu.'], ['SORU', 'Tamam mı?', 'Tamam değilse Tamam.'],
];
export const DIALOGS = ERRORS.length;
export type Program = 'desk' | 'bounce' | 'tunnel' | 'melt' | 'sleep';
const DROPS: Program[] = ['bounce', 'tunnel', 'melt'];
interface Body { x: number; y: number; vx: number; vy: number; kind: number }
export interface Skin { title: string; back: string; hot: string }
type G = CanvasRenderingContext2D;

/** what the paint program draws, dot by dot: the cat, of course */
const PORTRAIT: number[][] = [];
for (const line of [
  [[60, 62], [58, 36], [74, 46], [96, 42], [118, 46], [134, 36], [132, 62], [130, 84], [114, 100], [96, 104], [78, 100], [62, 84], [60, 62]], [[78, 62], [82, 58], [86, 62], [82, 70], [78, 62]], [[106, 62], [110, 58], [114, 62], [110, 70], [106, 62]],
  [[92, 78], [100, 78], [96, 83], [92, 78]], [[84, 88], [90, 92], [96, 84], [102, 92], [108, 88]], [[72, 80], [40, 74]], [[72, 86], [42, 90]], [[120, 80], [152, 74]], [[120, 86], [150, 90]],
]) for (let i = 1; i < line.length; i++) {
  const [ax, ay] = line[i - 1], [bx, by] = line[i], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2);
  for (let j = 0; j < n; j++) PORTRAIT.push([lerp(ax, bx, j / n), lerp(ay, by, j / n)]);
}

const sheet = (w: number, h: number) => {
  // no canvas in the tests: everything but the drawing still runs
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

const words = new Map<string, HTMLCanvasElement>();
/** text without grey edges, so that it looks like it was made of pixels */
function text(g: G, s: string, x: number, y: number, color = '#000', size = 10) {
  const key = `${s}|${color}|${size}`;
  let c = words.get(key);
  if (!c) {
    if (words.size > 400) words.clear();
    c = sheet(Math.ceil(s.length * size * 0.75) + 4, size + 5)!;
    const t = c.getContext('2d', { willReadFrequently: true })!;
    t.font = `700 ${size}px Geneva, Verdana, sans-serif`;
    t.textBaseline = 'top';
    t.fillStyle = color;
    t.fillText(s, 1, 1);
    const d = t.getImageData(0, 0, c.width, c.height);
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 78 ? 255 : 0;
    t.putImageData(d, 0, 0);
    words.set(key, c);
  }
  g.drawImage(c, Math.round(x), Math.round(y));
}
const box = (g: G, c: string, x: number, y: number, w: number, h: number) => {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
function raised(g: G, x: number, y: number, w: number, h: number, down = false) {
  box(g, '#c3c3c3', x, y, w, h);
  box(g, down ? '#5a5a5a' : '#fff', x, y, w, 1);
  box(g, down ? '#5a5a5a' : '#fff', x, y, 1, h);
  box(g, down ? '#fff' : '#3a3a3a', x, y + h - 1, w, 1);
  box(g, down ? '#fff' : '#3a3a3a', x + w - 1, y, 1, h);
}
function frame(g: G, k: Skin, title: string, x: number, y: number, w: number, h: number) {
  raised(g, x, y, w, h);
  box(g, k.title, x + 3, y + 3, w - 6, 12);
  text(g, title, x + 5, y + 2, '#fff', 9);
  raised(g, x + w - 14, y + 4, 10, 10);
  text(g, 'x', x + w - 13, y + 2, '#000', 9);
}
function disc(g: G, c: string, x: number, y: number, rx: number, ry: number) {
  g.fillStyle = c;
  for (let j = -Math.round(ry); j <= ry; j++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.5)) ** 2)));
    g.fillRect(Math.round(x) - w, Math.round(y) + j, w * 2, 1);
  }
}
/** a cat made of rows of pixels; open = mouth, look = where the eyes go */
export function cat(g: G, x: number, y: number, r: number, fur: string, open: number, lookX: number, lookY: number, asleep = false) {
  for (const s of [-1, 1]) for (let i = 0; i < r * 0.75; i++) {
    const w = i * 0.62;
    box(g, '#111', x + s * r * 0.62 - w / 2 - 1, y - r * 1.28 + i, w + 2, 1);
    box(g, i > r * 0.25 ? '#f2a7b5' : fur, x + s * r * 0.62 - w / 4, y - r * 1.28 + i + 2, w / 2, 1);
  }
  disc(g, '#111', x, y, r + 1, r * 0.82 + 1);
  disc(g, fur, x, y, r, r * 0.82);
  for (let i = -1; i <= 1; i++) box(g, '#111', x + i * r * 0.2 - 1, y - r * 0.8, 2, r * 0.22);
  for (const s of [-1, 1]) {
    const ex = x + s * r * 0.42, ey = y - r * 0.12;
    if (asleep) box(g, '#111', ex - r * 0.16, ey, r * 0.32, 2);
    else {
      disc(g, '#fff', ex, ey, r * 0.24, r * 0.27);
      disc(g, '#111', ex + lookX * r * 0.1, ey + lookY * r * 0.1, r * 0.13, r * 0.17);
    }
    for (let i = 0; i < 2; i++) box(g, '#111', s > 0 ? x + r * 0.72 : x - r * 1.25, y + r * (0.14 + i * 0.16), r * 0.53, 1);
  }
  box(g, '#e0607a', x - r * 0.08, y + r * 0.17, r * 0.16, r * 0.1);
  const m = open * r * 0.34;
  disc(g, '#111', x, y + r * 0.36 + m * 0.6, r * 0.2, Math.max(1, m));
  if (m > 3) disc(g, '#e0607a', x, y + r * 0.4 + m * 0.9, r * 0.12, m * 0.45);
}

/** A desktop that takes the song badly. Everything is drawn into one small canvas. */
export class Desk {
  readonly canvas = sheet(W, H);
  /** all the error messages, one under the other, for the ones that leave the screen */
  readonly sprites = sheet(DIALOG.w, DIALOG.h * DIALOGS);
  program: Program = 'desk';
  /** error messages on the desktop */
  errors: { x: number; y: number; kind: number }[] = [];
  bodies: Body[] = [];
  cursor = { x: 200, y: 150 };
  /** bars since the program started */
  bars = 0;

  private g = this.canvas?.getContext('2d', { alpha: false }) ?? null;
  private pipes = sheet(W, H);
  private pg = this.pipes?.getContext('2d') ?? null;
  private skin = '';
  private time = 0;
  private beats = 0;
  private bands = new Float32Array(24);
  private peak = 0.3;
  private kick = 0;
  private wave = 0.1;
  private drops = 0;
  private saver = { x: 120, y: 90, vx: 34, vy: 26, hue: 0 };
  private pipe = { x: 10, y: 8, d: 0, hue: 200, n: 0 };
  private pen = 0;

  constructor() {
    if (this.g) this.g.imageSmoothingEnabled = false;
  }

  run(p: Program) {
    this.program = p;
    this.bars = 0;
    if (p === 'bounce') this.bodies = Array.from({ length: 9 }, (_, i) => this.launch(i));
    if (p === 'sleep') this.pg?.clearRect(0, 0, W, H);
    if (p === 'tunnel' && this.g) this.windows(this.g, this.look, null);
  }
  private launch(kind: number): Body {
    const right = Math.random() < 0.5;
    return { x: right ? W - 40 : -DIALOG.w + 40, y: 10 + Math.random() * 90, vx: (right ? -1 : 1) * (50 + Math.random() * 90), vy: -40 * Math.random(), kind };
  }
  private look: Skin = { title: '#22a', back: '#088', hot: '#f33' };

  update(a: AudioFeatures, dt: number, skin: Skin) {
    this.look = skin;
    this.time += dt;
    const before = this.beats;
    this.beats += (dt * clamp(a.bpm || 120, 60, 200)) / 60;
    const beat = Math.floor(this.beats) !== Math.floor(before), half = Math.floor(this.beats * 2) !== Math.floor(before * 2);
    this.peak = Math.max(this.peak * Math.exp(-dt / 6), 0.25);
    for (let i = 0; i < 24; i++) {
      const s = a.spectrum[Math.floor(100 * (i / 24) ** 1.5)] ?? 0;
      this.peak = Math.max(this.peak, s);
      const v = s / this.peak;
      this.bands[i] = lerp(this.bands[i], v, 1 - Math.exp(-dt / (v > this.bands[i] ? 0.02 : 0.14)));
    }
    this.kick = a.kick;
    this.wave = Math.max(this.wave * Math.exp(-dt / 3), 0.02, ...Array.from({ length: 64 }, (_, i) => Math.abs(a.waveL[i * 13])));
    if (a.barHit) this.bars++;
    if (a.dropHit) this.run(DROPS[this.drops++ % DROPS.length]);
    else if (a.state === 'drop' && this.program === 'desk') this.run('bounce');
    else if (a.state === 'drop' && this.bars >= 4) this.run(DROPS[(DROPS.indexOf(this.program) + 1) % DROPS.length]);
    else if (a.state === 'breakdown' && this.program !== 'sleep') this.run('sleep');
    else if ((a.state === 'calm' || a.state === 'build') && this.program !== 'desk') this.run('desk');

    // every beat of the build-up opens more messages than the one before
    if (a.state === 'build' && beat) for (let i = 0, n = 1 + Math.floor(a.buildup * 5); i < n && this.errors.length < 60; i++) {
      const q = this.errors.length;
      this.errors.push({ x: ((q * 13 + Math.floor(q / 9) * 71) % (W - 110)) - 20, y: ((q * 11 + Math.floor(q / 9) * 37) % (H - 80)) - 4, kind: q % DIALOGS });
    }
    if (a.state === 'calm' && this.errors.length && half) this.errors.pop();
    if (a.state === 'drop' || a.state === 'breakdown') this.errors.length = 0;

    // the mouse goes where the music is, and shakes when it is about to drop
    const freeze = a.state === 'build' ? a.buildup : 0, t = this.time;
    this.cursor.x = clamp(200 + 150 * Math.sin(t * 0.9) * Math.cos(t * 0.37) + (Math.random() - 0.5) * 26 * freeze ** 3, 2, W - 8);
    this.cursor.y = clamp(140 + 105 * Math.sin(t * 0.71 + 1) + (Math.random() - 0.5) * 26 * freeze ** 3, 2, H - 24);
    for (const b of this.bodies) if (this.program === 'bounce') {
      b.vy += 420 * dt;
      if (a.kickHit) b.vy = Math.min(b.vy, 0) - 120 - Math.random() * 90;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y > H - DIALOG.h && b.vy > 0) {
        b.y = H - DIALOG.h;
        b.vy *= -0.86;
      }
      if (b.y < -20 && b.vy < 0) b.vy *= -0.5;
      if (b.x > W || b.x < -DIALOG.w) Object.assign(b, this.launch(b.kind));
    }
    const g = this.g;
    if (!g) return;
    this.stamp(skin);
    if (this.program === 'desk') {
      this.windows(g, skin, a, dt);
      this.pointer(g, freeze);
    } else if (this.program === 'bounce') this.bounce(g, skin, a);
    else if (this.program === 'tunnel') this.tunnel(g, skin, a, dt, beat);
    else if (this.program === 'melt') this.melt(g, skin, a);
    else this.sleep(g, half, dt);
  }

  /** the messages are drawn once for every colour of the show */
  private stamp(k: Skin) {
    const key = k.title;
    if (key === this.skin || !this.sprites) return;
    this.skin = key;
    const g = this.sprites.getContext('2d')!;
    ERRORS.forEach(([title, one, two], i) => {
      const y = i * DIALOG.h;
      frame(g, k, title, 0, y, DIALOG.w, DIALOG.h);
      disc(g, '#7a0000', 17, y + 29, 9, 9);
      disc(g, '#ff3b30', 17, y + 28, 8, 8);
      for (let j = -3; j <= 3; j++) for (const s of [-1, 1]) box(g, '#fff', 16 + j * s, y + 27 + j, 2, 2);
      text(g, one, 32, y + 16, '#000', 9);
      text(g, two, 32, y + 27, '#000', 9);
      raised(g, 55, y + 41, 44, 13);
      text(g, 'Tamam', 60, y + 41, '#000', 9);
    });
  }
  private dialog(g: G, kind: number, x: number, y: number) {
    g.drawImage(this.sprites!, 0, kind * DIALOG.h, DIALOG.w, DIALOG.h, Math.round(x), Math.round(y), DIALOG.w, DIALOG.h);
  }

  private windows(g: G, k: Skin, a: AudioFeatures | null, dt = 0) {
    const up = (i: number) => -Math.round(Math.max(0, this.kick - 0.15) * (i % 2 ? 3 : 6)), b = this.bands, build = a?.state === 'build' ? a.buildup : 0;
    box(g, k.back, 0, 0, W, H);
    // wallpaper: hills in a dither that breathe with the bass
    for (let x = 0; x < W; x += 4) {
      const h = 70 + 26 * Math.sin(x * 0.017 + 1) + 14 * Math.sin(x * 0.043 + this.time * 0.3) + 26 * b[Math.floor((x / W) * 23)];
      for (let y = 0; y < h; y += 4) if ((((x >> 2) * 7 + (y >> 2) * 5) & 7) / 8 < 1 - y / h) box(g, 'rgba(0,0,0,0.22)', x, H - BAR - y - 4, 4, 4);
    }
    ['Çöp', 'Müzik', 'Kedi', 'Gizli'].forEach((s, i) => {
      const y = 12 + i * 46;
      raised(g, 366, y, 24, 20);
      box(g, [k.hot, k.title, '#ffd24a', '#333'][i], 370, y + 4, 16, 12 * (0.35 + 0.65 * b[i * 5 + 1]));
      text(g, s, 364, y + 21, '#fff', 9);
    });
    // equaliser
    let x = 10, y = 12 + up(0);
    frame(g, k, 'EKOLAYZIR.EXE', x, y, 182, 104);
    box(g, '#000', x + 5, y + 18, 172, 81);
    for (let i = 0; i < 24; i++) for (let j = 0, n = Math.round(b[i] * 13); j < n; j++) box(g, j > 10 ? k.hot : j > 7 ? '#ffd24a' : '#35d06a', x + 8 + i * 7, y + 93 - j * 6, 6, 5);
    // oscilloscope
    x = 204;
    y = 10 + up(1);
    frame(g, k, 'DALGA', x, y, 152, 78);
    box(g, '#04140a', x + 5, y + 18, 142, 55);
    for (let i = 0, old = 0; i < 142; i++) {
      const v = Math.round(clamp(((a?.waveL[i * 6] ?? 0) / this.wave) * 25, -26, 26)), h = Math.max(1, Math.abs(v - old));
      box(g, '#7dff9b', x + 5 + i, y + 45 + Math.min(v, old), 1, h);
      old = v;
    }
    // paint: the two channels hold the pen
    x = 20;
    y = 126 + up(2);
    frame(g, k, 'RESİM - adsız', x, y, 172, 122);
    box(g, '#fff', x + 24, y + 18, 143, 99);
    for (let i = 0; i < 12; i++) box(g, `hsl(${i * 30} 90% 50%)`, x + 5 + (i % 2) * 8, y + 20 + (i >> 1) * 8, 7, 7);
    if (a) {
      this.pen = (this.pen + (24 + 50 * a.level) * dt) % (PORTRAIT.length + 90);
    }
    PORTRAIT.slice(0, Math.floor(this.pen)).forEach(([px, py], i) => {
      const q = b[(i >> 3) % 24] * 5;
      box(g, `hsl(${(i * 1.4 + this.beats * 20) % 360} 90% 48%)`, x + px + q * Math.sin(i * 0.9), y + py + q * Math.cos(i * 0.7), 3, 3);
    });
    // the cat
    x = 210;
    y = 98 + up(3);
    frame(g, k, 'KEDİ.EXE', x, y, 116, 112);
    box(g, '#ffe9b8', x + 5, y + 18, 106, 89);
    const bob = Math.abs(Math.sin(this.beats * Math.PI)), cx = x + 58 + 7 * Math.sin(this.beats * Math.PI), cy = y + 64 - 8 * bob;
    g.save();
    g.beginPath();
    g.rect(x + 5, y + 18, 106, 89);
    g.clip();
    disc(g, '#111', cx, y + 112, 27, 24);
    disc(g, '#f39a3c', cx, y + 112, 26, 23);
    for (const s of [-1, 1]) {
      const paw = y + 94 - (Math.floor(this.beats) % 2 === (s > 0 ? 1 : 0) ? 30 * bob : 0);
      disc(g, '#111', cx + s * 34, paw, 8, 8);
      disc(g, '#f39a3c', cx + s * 34, paw, 7, 7);
    }
    cat(g, cx, cy, 26, '#f39a3c', clamp((a?.mid ?? 0) * 1.3, 0, 1), clamp((this.cursor.x - cx) / 80, -1, 1), clamp((this.cursor.y - cy) / 80, -1, 1), Math.floor(this.beats * 2) % 16 === 0);
    g.restore();
    this.errors.forEach((e, i) => this.dialog(g, e.kind, e.x, e.y + up(i)));
    this.helper(g, k, build, a?.state ?? 'calm');
    // task bar
    raised(g, 0, H - BAR, W, BAR);
    raised(g, 2, H - BAR + 2, 46, 12);
    box(g, k.hot, 5, H - BAR + 5, 6, 6);
    text(g, 'Başla', 14, H - BAR + 1, '#000', 9);
    if (build > 0) {
      text(g, `Drop kopyalanıyor %${Math.floor(build * 100)}`, 58, H - BAR + 1, '#000', 9);
      raised(g, 206, H - BAR + 3, 130, 10, true);
      for (let i = 0; i < Math.floor(build * 18); i++) box(g, k.title, 208 + i * 7, H - BAR + 5, 6, 6);
    } else text(g, `${this.errors.length ? `${this.errors.length} hata` : 'Her şey yolunda'}`, 58, H - BAR + 1, '#000', 9);
    text(g, `${Math.round(a?.bpm ?? 0)} BPM`, 346, H - BAR + 1, '#000', 9);
  }

  /** a stapler that wants to help */
  private helper(g: G, k: Skin, build: number, state: string) {
    const x = 330, y = 262, bite = 4 + 15 * this.kick + 12 * build, say = build > 0.75 ? ['ARTIK ÇOK GEÇ.', ''] : build > 0 ? ['Drop geliyor gibi.', 'Yardım lazım mı?'] : state === 'calm' && Math.floor(this.beats / 16) % 2 ? ['Kedi çalışıyor.', 'Dokunma.'] : ['Müzik dinliyorsun.', 'Zımbalayayım mı?'];
    box(g, '#111', 212, 220, 112, 32);
    box(g, '#fff6c2', 213, 221, 110, 30);
    for (let i = 0; i < 7; i++) box(g, '#fff6c2', 323 + i, 238 + i, 1, 7 - i);
    text(g, say[0], 216, 222, '#000', 9);
    text(g, say[1], 216, 234, '#000', 9);
    box(g, '#222', x, y + 8, 50, 7);
    box(g, '#888', x + 2, y + 9, 44, 2);
    for (let i = 0; i < 48; i++) {
      const r = (1 - i / 48) * bite;
      box(g, '#111', x + i, y - 8 - r, 1, 13);
      box(g, k.hot, x + i, y - 7 - r, 1, 9);
      if (i < 40) box(g, '#ccc', x + i, y + 2 - r, 1, 2);
    }
    for (const s of [0, 1]) {
      disc(g, '#111', x + 11 + s * 13, y - 13 - bite * 0.7, 7, 7);
      disc(g, '#fff', x + 11 + s * 13, y - 13 - bite * 0.7, 6, 6);
      disc(g, '#111', x + 11 + s * 13 + 2 * Math.sin(this.time), y - 13 - bite * 0.7 + 2 * build, 2, 3);
    }
  }

  private pointer(g: G, freeze: number) {
    // when it all hangs, the mouse leaves copies of itself
    const n = 1 + Math.floor(freeze * 46);
    for (let i = n - 1; i >= 0; i--) {
      const t = this.time - i * 0.045, x = i ? clamp(200 + 150 * Math.sin(t * 0.9) * Math.cos(t * 0.37) + 40 * freeze * Math.sin(i * 2.4), 2, W - 8) : this.cursor.x, y = i ? clamp(140 + 105 * Math.sin(t * 0.71 + 1) + 40 * freeze * Math.cos(i * 2.4), 2, H - 24) : this.cursor.y;
      for (let j = 0; j < 12; j++) {
        box(g, '#000', x, y + j, Math.min(j, 8) + 2, 1);
        if (j > 0 && j < 11) box(g, '#fff', x + 1, y + j, Math.min(j - 1, 7), 1);
      }
    }
  }

  private bounce(g: G, k: Skin, a: AudioFeatures) {
    // nothing is wiped: every message leaves its path behind
    for (const b of this.bodies) {
      if (b.kind === 8) cat(g, b.x + 40, b.y + 30, 24, '#f39a3c', a.mid, Math.sign(b.vx), Math.sign(b.vy));
      else this.dialog(g, b.kind, b.x, b.y);
    }
    if (a.snareHit) this.dissolve(g, k.back, 0.12);
  }
  /** lets some blocks of the picture go back to one colour */
  private dissolve(g: G, c: string, part: number) {
    for (let y = 0; y < H; y += 10) for (let x = 0; x < W; x += 10) if (Math.random() < part) box(g, c, x, y, 10, 10);
  }

  /** the desktop inside a window inside the desktop */
  private tunnel(g: G, k: Skin, a: AudioFeatures, dt: number, beat: boolean) {
    const s = Math.exp(-dt * (0.75 + 1.6 * a.kick)), turn = 0.35 * dt * Math.sin(this.beats * Math.PI * 0.125);
    g.save();
    g.translate(W / 2, H / 2);
    g.rotate(turn);
    g.scale(s, s);
    g.drawImage(this.canvas!, -W / 2, -H / 2);
    g.restore();
    const n = Math.floor(this.beats), c = n % 3 === 0 ? k.title : n % 3 === 1 ? k.hot : k.back;
    // the frame that is being left behind right now
    for (const [d, q] of [[0, '#fff'], [1, c], [13, '#111']] as const) for (const [x, y, w, h] of [[d, d, W - 2 * d, 14 - d], [d, H - 14, W - 2 * d, 14 - d], [d, d, 14 - d, H - 2 * d], [W - 14, d, 14 - d, H - 2 * d]]) box(g, q, x, y, w, h);
    text(g, `PENCERE ${n % 1000}`, 7, 1, '#fff', 9);
    if (beat) this.dialog(g, n % DIALOGS, n % 2 ? W - DIALOG.w - 4 : 4, n % 4 < 2 ? 16 : H - DIALOG.h - 6);
    cat(g, W / 2, H / 2 + 4, 20 + 8 * a.kick, '#f39a3c', clamp(a.mid * 1.4, 0, 1), Math.sin(this.beats * 1.57), 0);
  }

  /** the picture runs down the glass */
  private melt(g: G, k: Skin, a: AudioFeatures) {
    if (a.barHit || (a.snareHit && Math.random() < 0.5) || this.bars === 0 && a.dropHit) return this.windows(g, k, a);
    for (let i = 0; i < 50; i++) {
      const b = this.bands[Math.floor((i / 50) * 23)], d = Math.round(b * b * 7 + (Math.sin(i * 1.7 + this.time) > 0.6 ? 2 : 0));
      if (d) g.drawImage(this.canvas!, i * 8, 0, 8, H - d, i * 8, d, 8, H - d);
    }
  }

  /** the screen saver: pipes that grow in time and a cat that sleeps */
  private sleep(g: G, half: boolean, dt: number) {
    const p = this.pipe, pg = this.pg!, S = 20;
    if (half) {
      const dir = [[1, 0], [0, 1], [-1, 0], [0, -1]];
      if (Math.random() < 0.45) p.d = (p.d + (Math.random() < 0.5 ? 1 : 3)) % 4;
      let nx = p.x + dir[p.d][0], ny = p.y + dir[p.d][1];
      if (nx < 0 || ny < 0 || nx * S >= W || ny * S >= H || ++p.n > 40) {
        // this one is full, the next starts somewhere else
        Object.assign(p, { x: Math.floor((Math.random() * W) / S), y: Math.floor((Math.random() * H) / S), hue: (p.hue + 67) % 360, n: 0 });
        nx = p.x;
        ny = p.y;
      }
      const x = Math.min(p.x, nx) * S, y = Math.min(p.y, ny) * S, w = Math.abs(nx - p.x) * S, h = Math.abs(ny - p.y) * S;
      for (let i = 0; i < 5; i++) box(pg, `hsl(${p.hue} 55% ${[14, 26, 40, 54, 30][i]}%)`, x + 5 + (h ? i * 2 : 0), y + 5 + (w ? i * 2 : 0), w ? w + (h ? 2 : 10) : 2, h ? h + (w ? 2 : 10) : 2);
      disc(pg, `hsl(${p.hue} 55% 20%)`, nx * S + 10, ny * S + 10, 7, 7);
      disc(pg, `hsl(${p.hue} 55% 46%)`, nx * S + 9, ny * S + 9, 5, 5);
      Object.assign(p, { x: nx, y: ny });
    }
    box(g, '#04040a', 0, 0, W, H);
    g.drawImage(this.pipes!, 0, 0);
    const s = this.saver;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (s.x < 40 || s.x > W - 40) {
      s.vx = Math.abs(s.vx) * (s.x < 40 ? 1 : -1);
      s.hue += 80;
    }
    if (s.y < 44 || s.y > H - 30) {
      s.vy = Math.abs(s.vy) * (s.y < 44 ? 1 : -1);
      s.hue += 80;
    }
    cat(g, s.x, s.y, 28 + 1.5 * Math.sin(this.time * 1.5), `hsl(${s.hue % 360} 75% 62%)`, 0, 0, 0, true);
    for (let i = 0; i < 3; i++) {
      const t = (this.time * 0.4 + i / 3) % 1;
      text(g, 'z', s.x + 24 + t * 26 + 4 * Math.sin(t * 9), s.y - 24 - t * 34, '#fff', 9 + i * 2);
    }
  }
}
