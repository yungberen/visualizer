import type { FrameState, RGB, Track } from '../state';
import type { ScreenTarget } from '../render/engine';
import { BAND_NAMES } from '../audio/audioEngine';
import type { TextDirector } from './text';

const css = (c: RGB, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
const GLYPHS = '#%&@$?!/\\|<>01ABCDEFXZ';
const pad = (n: number, l: number) => String(Math.floor(n)).padStart(l, '0');
const hex = (n: number, l = 4) => (n >>> 0).toString(16).toUpperCase().padStart(l, '0').slice(-l);

export interface HudStats {
  fps: number;
  frameMs: number;
  particles: number;
  locked: boolean;
}

/** Tracking HUD + kinetic type + NO SIGNAL card, drawn to a 2D canvas composited after the glitch pass. */
export class Hud {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private s = 1;
  private hexLines: string[] = [];
  private hexT = 0;
  private scramble = 0;
  private seed = 0;
  private startT = performance.now();

  resize(w: number, h: number) {
    const k = Math.min(1, 1920 / w);
    const cw = Math.round(w * k);
    const ch = Math.round(h * k);
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    this.s = ch / 1080;
  }

  private txt(str: string) {
    if (this.scramble <= 0) return str;
    let out = '';
    for (let i = 0; i < str.length; i++) {
      const h = Math.sin((i + 1) * 91.7 + this.seed * 13.1) * 43758.5;
      out += str[i] !== ' ' && h - Math.floor(h) < this.scramble * 0.55 ? GLYPHS[Math.floor((h * 7) % GLYPHS.length) | 0] ?? '#' : str[i];
    }
    return out;
  }

  private font(px: number, family = '"JetBrains Mono", Menlo, monospace', weight = 400) {
    this.g.font = `${weight} ${Math.round(px * this.s)}px ${family}`;
  }

  draw(fs: FrameState, targets: ScreenTarget[], text: TextDirector, stats: HudStats) {
    const g = this.g;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const s = this.s;
    g.clearRect(0, 0, W, H);
    this.scramble = fs.glitch.hudScramble;
    this.seed = fs.glitch.seed;
    const fg = fs.palette.fg;
    const ac = fs.palette.accent;
    const hudA = fs.modes.hud ? fs.scene.hud : 0;

    if (hudA > 0.01) {
      g.globalAlpha = hudA;
      this.frame(W, H, fg);
      this.panels(fs, stats, W, H, fg, ac);
      if (fs.vision.active && fs.scene.chase < 0.5 && fs.scene.weave < 0.5 && fs.scene.abyss < 0.5 && fs.scene.vacuum < 0.5 && fs.scene.choir < 0.5 && fs.scene.groove < 0.5 && fs.scene.neighbors < 0.5 && fs.scene.marrow < 0.5 && fs.scene.popup < 0.5 && fs.scene.zoetrope < 0.5 && fs.scene.iris < 0.5 && fs.scene.airhead < 0.5 && fs.scene.domino < 0.5 && fs.scene.yarn < 0.5 && fs.scene.jello < 0.5 && fs.scene.ricochet < 0.5 && fs.scene.starlings < 0.5 && fs.scene.penrose < 0.5 && fs.scene.umbra < 0.5 && fs.scene.xray < 0.5 && fs.scene.crash < 0.5 && fs.scene.vitray < 0.5 && fs.scene.ebru < 0.5 && fs.scene.globe < 0.5 && fs.scene.popcorn < 0.5 && fs.scene.metro < 0.5 && fs.scene.zen < 0.5 && fs.scene.bricks < 0.5 && fs.scene.chalk < 0.5 && fs.scene.doner < 0.5 && fs.scene.tribun < 0.5 && fs.scene.laundry < 0.5 && fs.scene.amphora < 0.5 && fs.scene.matryoshka < 0.5 && fs.scene.carpet < 0.5 && fs.scene.cards < 0.5 && fs.scene.museum < 0.5 && fs.scene.pinball < 0.5 && fs.scene.sailor < 0.5 && fs.scene.mitosis < 0.5 && fs.scene.mouth < 0.5) this.tracks(fs, W, H, fg, ac);
      else this.locks(targets, fs, W, H, fg, ac);
      g.globalAlpha = 1;
    }

    this.kinetic(fs, text, W, H, fg, ac);

    if (fs.glitch.signal > 0.5) {
      g.fillStyle = css(fg, 0.95);
      g.textAlign = 'center';
      this.font(34, '"JetBrains Mono", Menlo, monospace', 700);
      g.fillText('NO SIGNAL', W / 2, H / 2 - 40 * s);
      this.font(12);
      g.fillText(`CH ${pad(fs.audio.barIndex % 100, 2)} — SYNC LOST — ${hex(fs.frame * 2654435761)}`, W / 2, H / 2 + 52 * s);
      g.textAlign = 'left';
    }
  }

  private frame(W: number, H: number, fg: RGB) {
    const g = this.g;
    const s = this.s;
    const m = 26 * s;
    const L = 22 * s;
    g.strokeStyle = css(fg, 0.75);
    g.lineWidth = Math.max(1, s);
    g.beginPath();
    for (const [x, y, dx, dy] of [
      [m, m, 1, 1],
      [W - m, m, -1, 1],
      [m, H - m, 1, -1],
      [W - m, H - m, -1, -1],
    ]) {
      g.moveTo(x + dx * L, y);
      g.lineTo(x, y);
      g.lineTo(x, y + dy * L);
    }
    // center ticks
    g.moveTo(W / 2 - 8 * s, m);
    g.lineTo(W / 2 + 8 * s, m);
    g.moveTo(W / 2 - 8 * s, H - m);
    g.lineTo(W / 2 + 8 * s, H - m);
    g.stroke();
  }

  private panels(fs: FrameState, st: HudStats, W: number, H: number, fg: RGB, ac: RGB) {
    const g = this.g;
    const s = this.s;
    const a = fs.audio;
    const m = 44 * s;
    const lh = 15 * s;
    const el = (performance.now() - this.startT) / 1000;
    const tc = `${pad(el / 3600, 2)}:${pad((el / 60) % 60, 2)}:${pad(el % 60, 2)}:${pad((el * 30) % 30, 2)}`;

    // top-left
    this.font(11);
    g.fillStyle = css(fg, 0.9);
    g.textBaseline = 'top';
    const tl = [
      `VSL/RT-07  ${fs.frame % 60 < 30 ? '■' : '□'} LIVE`,
      `TC ${tc}`,
      `SCN ${fs.sceneName}`,
      `DIR ${st.locked ? 'LOCK' : 'AUTO'} · ${fs.directorState.toUpperCase()}`,
      `PAL ${fs.palette.name}`,
    ];
    tl.forEach((l, i) => g.fillText(this.txt(l), m, m + i * lh));

    // top-right: tempo
    g.textAlign = 'right';
    this.font(26, '"JetBrains Mono", Menlo, monospace', 700);
    g.fillText(this.txt(`${a.bpm.toFixed(1)}`), W - m - 40 * s, m - 4 * s);
    this.font(10);
    g.fillText('BPM', W - m, m + 10 * s);
    const bx = W - m - 4 * 14 * s;
    const inBar = Math.floor(a.barPhase * 4);
    for (let i = 0; i < 4; i++) {
      const x = bx + i * 14 * s;
      g.strokeStyle = css(fg, 0.8);
      g.strokeRect(x, m + 34 * s, 9 * s, 9 * s);
      if (i === inBar) {
        g.fillStyle = css(i === 0 ? ac : fg, 1);
        g.fillRect(x, m + 34 * s, 9 * s, 9 * s);
      }
    }
    g.fillStyle = css(fg, 0.8);
    this.font(10);
    g.fillText(this.txt(`BAR ${pad(a.barIndex, 4)}  CONF ${pad(a.confidence * 100, 2)}%`), W - m, m + 52 * s);
    g.textAlign = 'left';

    // bottom-left: band meters
    const bh = 64 * s;
    const by = H - m - bh - 16 * s;
    for (let i = 0; i < 6; i++) {
      const x = m + i * 22 * s;
      const v = a.bands[i];
      g.strokeStyle = css(fg, 0.35);
      g.strokeRect(x, by, 7 * s, bh);
      g.fillStyle = css(v > 0.85 ? ac : fg, 0.95);
      g.fillRect(x, by + bh * (1 - v), 7 * s, bh * v);
      this.font(8);
      g.fillStyle = css(fg, 0.7);
      g.fillText(BAND_NAMES[i], x - 2 * s, by + bh + 5 * s);
    }
    const bxx = m + 6 * 22 * s + 10 * s;
    this.font(10);
    g.fillStyle = css(fg, 0.85);
    g.fillText(this.txt(`BUILD ${a.buildup.toFixed(2)}`), bxx, by);
    g.strokeStyle = css(fg, 0.5);
    g.strokeRect(bxx, by + 16 * s, 120 * s, 6 * s);
    g.fillStyle = css(a.buildup > 0.7 ? ac : fg, 0.9);
    g.fillRect(bxx, by + 16 * s, 120 * s * a.buildup, 6 * s);
    g.fillStyle = css(fg, 0.85);
    g.fillText(this.txt(`K ${a.kick.toFixed(2)}  S ${a.snare.toFixed(2)}  H ${a.hat.toFixed(2)}`), bxx, by + 32 * s);
    if (a.drop > 0.3) {
      g.fillStyle = css(fg, 1);
      g.fillRect(bxx, by + 48 * s, 54 * s, 16 * s);
      g.fillStyle = '#000';
      this.font(11, '"JetBrains Mono", Menlo, monospace', 700);
      g.fillText('DROP', bxx + 8 * s, by + 50 * s);
    }

    // bottom-right
    g.textAlign = 'right';
    g.textBaseline = 'bottom';
    this.font(10);
    g.fillStyle = css(fg, 0.75);
    g.fillText(this.txt(`PTCL ${st.particles}  FT ${st.frameMs.toFixed(1)}MS  ${Math.round(st.fps)}FPS`), W - m, H - m);
    this.font(22, '"JetBrains Mono", Menlo, monospace', 700);
    g.fillStyle = css(fg, 0.95);
    const subj = fs.vision.active ? fs.vision.persons : 0;
    g.fillText(this.txt(`SUBJECTS ${pad(subj, 2)}`), W - m, H - m - 18 * s);
    // hex stream
    if (fs.t - this.hexT > 0.07) {
      this.hexT = fs.t;
      this.hexLines.unshift(`${hex(Math.random() * 0xffffffff, 8)} ${hex(Math.random() * 0xffff)}`);
      if (this.hexLines.length > 7) this.hexLines.pop();
    }
    this.font(9);
    this.hexLines.forEach((l, i) => {
      g.fillStyle = css(i === 0 ? ac : fg, 0.55 - i * 0.06);
      g.fillText(l, W - m, H - m - 52 * s - i * 12 * s);
    });
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
  }

  private label(x: number, y: number, lines: string[], fg: RGB, reveal: number) {
    const g = this.g;
    const s = this.s;
    this.font(9.5);
    const lh = 12 * s;
    const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 10 * s;
    const h = lines.length * lh + 6 * s;
    g.fillStyle = 'rgba(0,0,0,0.92)';
    g.fillRect(x, y - h, w, h);
    g.strokeStyle = css(fg, 0.9);
    g.strokeRect(x, y - h, w, h);
    g.fillStyle = css(fg, 1);
    g.textBaseline = 'top';
    lines.forEach((l, i) => {
      const n = Math.floor(l.length * reveal);
      g.fillText(this.txt(l.slice(0, n)), x + 5 * s, y - h + 3 * s + i * lh);
    });
    g.textBaseline = 'alphabetic';
  }

  private box(x: number, y: number, w: number, h: number, fg: RGB, filled: boolean, accent?: RGB) {
    const g = this.g;
    const s = this.s;
    if (filled) {
      g.fillStyle = 'rgba(0,0,0,0.9)';
      g.fillRect(x, y, w, h);
    }
    g.strokeStyle = css(fg, filled ? 0.95 : 0.3);
    g.lineWidth = Math.max(1, s);
    g.strokeRect(x, y, w, h);
    const c = Math.min(w, h) * 0.18;
    g.strokeStyle = css(accent ?? fg, 1);
    g.lineWidth = Math.max(1, 2 * s);
    g.beginPath();
    for (const [px, py, dx, dy] of [
      [x, y, 1, 1],
      [x + w, y, -1, 1],
      [x, y + h, 1, -1],
      [x + w, y + h, -1, -1],
    ]) {
      g.moveTo(px + dx * c, py);
      g.lineTo(px, py);
      g.lineTo(px, py + dy * c);
    }
    g.stroke();
    g.lineWidth = Math.max(1, s);
  }

  private tracks(fs: FrameState, W: number, H: number, fg: RGB, ac: RGB) {
    const g = this.g;
    const s = this.s;
    const toPx = (t: Track) => ({ x: t.x * W, y: (1 - t.y - t.h) * H, w: t.w * W, h: t.h * H });
    const vis = fs.vision.tracks.filter((t) => t.score > 0.3);
    // links between subjects
    const centers = vis.map((t) => ({ x: (t.x + t.w / 2) * W, y: (1 - t.y - t.h / 2) * H }));
    g.strokeStyle = css(fg, 0.4);
    g.setLineDash([4 * s, 4 * s]);
    g.beginPath();
    for (let i = 1; i < centers.length; i++) {
      g.moveTo(centers[i - 1].x, centers[i - 1].y);
      g.lineTo(centers[i].x, centers[i].y);
    }
    g.stroke();
    g.setLineDash([]);
    for (let i = 1; i < centers.length; i++) {
      const d = Math.hypot(centers[i].x - centers[i - 1].x, centers[i].y - centers[i - 1].y) / H;
      this.font(8.5);
      g.fillStyle = css(fg, 0.7);
      g.fillText(this.txt(`Δ ${d.toFixed(3)}`), (centers[i].x + centers[i - 1].x) / 2 + 4 * s, (centers[i].y + centers[i - 1].y) / 2);
    }
    for (const t of vis) {
      const b = toPx(t);
      const person = t.label === 'person';
      // solid black only for small objects: a large filled box (sofa, tv, wall art) blacks out the visual
      const fill = !person && t.w * t.h < 0.05;
      this.box(b.x, b.y, b.w, b.h, fg, fill, person ? undefined : ac);
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      g.strokeStyle = css(ac, 0.9);
      g.beginPath();
      g.moveTo(cx - 6 * s, cy);
      g.lineTo(cx + 6 * s, cy);
      g.moveTo(cx, cy - 6 * s);
      g.lineTo(cx, cy + 6 * s);
      g.stroke();
      const v = Math.hypot(t.vx, t.vy);
      this.label(b.x, b.y - 3 * s, [`ID_${hex(t.id)} ${t.label.toUpperCase()} ${Math.round(t.score * 100)}%`, `X ${(t.x + t.w / 2).toFixed(3)} Y ${(t.y + t.h / 2).toFixed(3)} V ${v.toFixed(2)}`], fg, Math.min(1, t.age * 3));
      // sparkline
      const sw = Math.min(b.w, 90 * s);
      const sh = 14 * s;
      g.strokeStyle = css(ac, 0.85);
      g.beginPath();
      t.history.forEach((hv, i) => {
        const x = b.x + (i / 31) * sw;
        const y = b.y + b.h + 6 * s + sh - Math.min(1, hv * 2) * sh;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.stroke();
    }
    for (const h of fs.vision.hands) {
      const x = h.x * W;
      const y = (1 - h.y) * H;
      const r = 16 * s;
      this.box(x - r, y - r, r * 2, r * 2, fg, true, h.open > 0.45 ? ac : fg);
      this.font(9);
      g.fillStyle = css(fg, 1);
      g.fillText(this.txt(`HAND_${h.side} ${h.open > 0.45 ? 'OPEN' : 'FIST'} ${h.open.toFixed(2)}`), x + r + 6 * s, y + 3 * s);
    }
  }

  /** No camera: lock onto live particles so the HUD still has subjects. */
  private locks(targets: ScreenTarget[], fs: FrameState, W: number, H: number, fg: RGB, ac: RGB) {
    const g = this.g;
    const s = this.s;
    const pts = targets.slice(0, 6);
    g.strokeStyle = css(fg, 0.35);
    g.setLineDash([3 * s, 5 * s]);
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x * W, (1 - p.y) * H) : g.moveTo(p.x * W, (1 - p.y) * H)));
    g.stroke();
    g.setLineDash([]);
    pts.forEach((p, i) => {
      const x = p.x * W;
      const y = (1 - p.y) * H;
      const r = (10 + (i % 3) * 6) * s;
      this.box(x - r, y - r, r * 2, r * 2, fg, i % 3 === 0, i === 0 ? ac : undefined);
      if (i < 4) this.label(x + r + 4 * s, y + 4 * s, p.label ?? [`PTCL_${hex(p.id * 977 + 0x40)}`, `${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(2)}`], fg, 1);
    });
    void fs;
  }

  private kinetic(fs: FrameState, text: TextDirector, W: number, H: number, fg: RGB, ac: RGB) {
    if (!text.word) return;
    const g = this.g;
    const age = fs.t - text.shownAt;
    const beat = 60 / (fs.audio.bpm || 120);
    const life = beat * 2;
    if (age > life) return;
    const word = text.word;
    const reveal = Math.min(1, age / (beat * 0.35));
    const out = age > life - beat * 0.3 ? 1 - (age - (life - beat * 0.3)) / (beat * 0.3) : 1;
    let shown = '';
    for (let i = 0; i < word.length; i++) {
      const done = i / word.length < reveal;
      shown += done ? word[i] : GLYPHS[(i * 7 + fs.frame) % GLYPHS.length];
    }
    const size = Math.min(H * 0.26, (W * 0.9) / Math.max(4, word.length * 0.62));
    g.font = `${Math.round(size)}px Anton, Impact, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const slices = fs.glitch.active ? 6 : 1;
    for (let i = 0; i < slices; i++) {
      const y0 = (H / 2 - size / 2) + (i * size) / slices;
      const off = slices > 1 ? (Math.sin(i * 12.9 + fs.glitch.seed) * 0.5) * size * 0.15 : 0;
      g.save();
      g.beginPath();
      g.rect(0, y0, W, size / slices + 1);
      g.clip();
      g.fillStyle = css(i % 3 === 1 && slices > 1 ? ac : fg, Math.max(0, out));
      g.fillText(shown, W / 2 + off, H / 2);
      g.restore();
    }
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
  }
}
