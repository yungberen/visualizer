import { AudioEngine } from './audio/audioEngine';
import { Vision } from './vision/vision';
import { Engine } from './render/engine';
import { Director } from './director/director';
import { SCENES } from './director/scenes';
import { GlitchDirector } from './fx/glitch';
import { FlashGate } from './fx/flashGate';
import { Hud } from './hud/hud';
import { TextDirector } from './hud/text';
import type { FrameState, Modes } from './state';
import { clamp } from './util/math';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const STORE = 'visualizer.settings.v1';
/** scenes on Shift+1, Shift+2, … */
const SHIFT_SCENES = ['ebru', 'globe', 'metro', 'zen', 'bricks', 'chalk', '', 'doner', 'tribun'];
/** scenes on Alt (Option) + 1, 2, … */
const ALT_SCENES: string[] = ['laundry', 'amphora', 'matryoshka', 'carpet', 'cards', 'museum', 'pinball', 'sailor', 'mitosis', 'mouth'];

interface Saved {
  modes: Partial<Modes>;
  words: string;
  count: number;
  res: string;
}

export class App {
  readonly audio = new AudioEngine();
  readonly vision = new Vision();
  readonly director = new Director();
  readonly gate = new FlashGate();
  readonly glitch = new GlitchDirector(this.gate);
  readonly text = new TextDirector();
  readonly hud = new Hud();
  modes: Modes = { hud: true, ascii: false, dither: false, text: false, feedback: 1, glitch: 1, intensity: 1, safe: true, black: false, brightness: 1, mirror: true };
  private engine!: Engine;
  private outWin: Window = window;
  private popup: Window | null = null;
  private count = 524288;
  private resSetting = 'auto';
  private autoScale = 1;
  private frame = 0;
  private lastT = 0;
  private frameMs = 16;
  private fps = 60;
  private slowTime = 0;
  private fastTime = 0;
  private raf = 0;
  private cursorTimer = 0;

  constructor() {
    this.load();
    this.buildEngine($<HTMLCanvasElement>('stage'), window);
    this.bindPanel();
    this.bindKeys(window);
    window.addEventListener('mousemove', () => this.showCursor());
  }

  // ---------- lifecycle ----------

  async start(src: 'demo' | 'input' | 'file') {
    $('start').hidden = true;
    $('panel').hidden = false;
    try {
      if (src === 'demo') await this.audio.useDemo();
      else if (src === 'input') await this.audio.useInput();
      else $('file').click();
    } catch (e) {
      console.error(e);
      await this.audio.useDemo();
    }
    await this.refreshDevices();
    this.loop(performance.now());
  }

  private buildEngine(canvas: HTMLCanvasElement, win: Window) {
    this.engine?.dispose();
    this.engine = new Engine(canvas, this.count);
    this.engine.setOverlay(this.hud.canvas);
    this.engine.setVideo(this.vision.frame.video);
    this.outWin = win;
    this.resize();
  }

  private resize() {
    const win = this.outWin;
    const user = this.resSetting === 'auto' ? 1 : Number(this.resSetting);
    const scale = user * (this.resSetting === 'auto' ? this.autoScale : 1);
    const cssW = win.innerWidth;
    const cssH = win.innerHeight;
    let pr = Math.min(win.devicePixelRatio || 1, 2) * scale;
    if (cssW * pr > 2560) pr = 2560 / cssW;
    this.engine.setSize(cssW, cssH, pr);
    const { w, h } = this.engine.size;
    this.hud.resize(w, h);
  }

  private loop = (now: number) => {
    this.raf = this.outWin.requestAnimationFrame(this.loop);
    const t = now / 1000;
    const dt = this.lastT ? clamp(t - this.lastT, 0, 0.1) : 1 / 60;
    this.lastT = t;
    this.frame++;
    const t0 = performance.now();

    const { w, h } = this.engine.size;
    const win = this.outWin;
    const pr = this.engine.renderer.getPixelRatio();
    if (Math.abs(win.innerWidth * pr - w) > 2 || Math.abs(win.innerHeight * pr - h) > 2) this.resize();

    const a = this.audio.update(t, dt);
    this.vision.update(t, dt, w / h, this.modes.mirror);
    this.engine.setVideo(this.vision.frame.video);
    this.director.hasWords = this.text.words.length > 0;
    this.director.update(t, dt, a, this.vision.frame.active);
    this.glitch.update(t, dt, this.frame, a, this.modes.glitch, this.modes.safe);
    this.text.update(t, a, this.modes.text || this.director.autoText);

    const d = this.director;
    const fs: FrameState = {
      t,
      dt,
      frame: this.frame,
      audio: a,
      vision: this.vision.frame,
      scene: d.params,
      sceneName: `${String(SCENES.indexOf(d.current) + 1).padStart(2, '0')} ${d.current.name}`,
      palette: d.palette,
      modes: { ...this.modes, ascii: this.modes.ascii || d.autoAscii, dither: !this.modes.ascii && (this.modes.dither || d.autoDither) },
      glitch: this.glitch.out,
      textTarget: { word: this.text.morphWord, version: this.text.morphVersion },
      directorState: a.state,
      cut: d.cut,
      living: d.living,
    };
    this.hud.draw(fs, this.engine.targets, this.text, { fps: this.fps, frameMs: this.frameMs, particles: this.engine.particleCount, locked: d.locked });
    this.engine.render(fs);

    if (this.popup && this.frame % 3 === 0) {
      const pv = $<HTMLCanvasElement>('preview');
      pv.getContext('2d')!.drawImage(this.engine.canvas, 0, 0, pv.width, pv.height);
    }
    if (this.frame % 4 === 0) this.updatePanel(fs);

    // adaptive resolution: hold 60 fps before anything else
    const ms = performance.now() - t0;
    this.frameMs = this.frameMs * 0.95 + ms * 0.05;
    this.fps = this.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
    if (this.resSetting === 'auto') {
      this.slowTime = this.fps < 52 ? this.slowTime + dt : 0;
      this.fastTime = this.fps > 58.5 ? this.fastTime + dt : 0;
      if (this.slowTime > 2 && this.autoScale > 0.5) {
        this.autoScale = Math.max(0.5, this.autoScale - 0.125);
        this.slowTime = 0;
        this.resize();
      } else if (this.fastTime > 8 && this.autoScale < 1) {
        this.autoScale = Math.min(1, this.autoScale + 0.125);
        this.fastTime = 0;
        this.resize();
      }
    }
  };

  // ---------- output window ----------

  private async openOutput() {
    if (this.popup && !this.popup.closed) {
      this.popup.focus();
      return;
    }
    let features = 'popup,width=1280,height=720';
    const wm = window as Window & { getScreenDetails?: () => Promise<{ screens: ScreenDetailed[]; currentScreen: ScreenDetailed }> };
    if (wm.getScreenDetails) {
      try {
        const sd = await wm.getScreenDetails();
        const other = sd.screens.find((s) => s !== sd.currentScreen);
        if (other) features = `popup,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`;
      } catch {
        /* permission denied: open on this screen */
      }
    }
    const pw = window.open('', 'visualizer-output', features);
    if (!pw) return;
    pw.document.title = 'VISUALIZER — OUTPUT';
    pw.document.body.innerHTML = '';
    const st = pw.document.createElement('style');
    st.textContent = 'html,body{margin:0;height:100%;background:#000;overflow:hidden;cursor:none}canvas{position:fixed;inset:0;width:100vw;height:100vh;display:block}';
    pw.document.head.append(st);
    const canvas = pw.document.createElement('canvas');
    pw.document.body.append(canvas);
    canvas.addEventListener('dblclick', () => canvas.requestFullscreen?.());
    this.bindKeys(pw);
    pw.addEventListener('pagehide', () => this.closeOutput());
    this.outWin.cancelAnimationFrame(this.raf);
    this.popup = pw;
    this.buildEngine(canvas, pw);
    $('stage').style.visibility = 'hidden';
    $('preview').hidden = false;
    $('outWin').textContent = 'Çıkışı geri al';
    this.raf = pw.requestAnimationFrame(this.loop);
  }

  private closeOutput() {
    if (!this.popup) return;
    const pw = this.popup;
    this.popup = null;
    pw.cancelAnimationFrame(this.raf);
    if (!pw.closed) pw.close();
    this.buildEngine($<HTMLCanvasElement>('stage'), window);
    $('stage').style.visibility = '';
    $('preview').hidden = true;
    $('outWin').textContent = 'Çıkış penceresi';
    this.raf = window.requestAnimationFrame(this.loop);
  }

  // ---------- controls ----------

  private async toggleCamera(on: boolean) {
    const box = $<HTMLInputElement>('camOn');
    box.checked = on;
    if (on) {
      try {
        $('camStatus').textContent = 'açılıyor…';
        await this.vision.start($<HTMLSelectElement>('camDev').value || undefined);
        await this.refreshDevices();
      } catch (e) {
        console.error(e);
        box.checked = false;
        this.vision.status = 'kamera izni yok';
      }
    } else this.vision.stop();
  }

  private async refreshDevices() {
    const sel = $<HTMLSelectElement>('audioSrc');
    const cur = this.audio.source;
    const inputs = await this.audio.listInputs().catch(() => []);
    sel.innerHTML = '';
    sel.append(new Option('Demo ritim', 'demo', false, cur === 'demo'));
    inputs.forEach((d, i) => sel.append(new Option(d.label || `Giriş ${i + 1}`, `in:${d.deviceId}`, false, false)));
    if (!inputs.length) sel.append(new Option('Mikrofon / Line-in', 'in:', false, cur === 'input'));
    sel.append(new Option('Ses dosyası…', 'file', false, cur === 'file'));
    if (cur === 'input') sel.value = [...sel.options].find((o) => o.value.startsWith('in:'))?.value ?? 'demo';
    const cams = await this.vision.listCameras().catch(() => []);
    const cs = $<HTMLSelectElement>('camDev');
    const prev = cs.value;
    cs.innerHTML = '';
    cams.forEach((d, i) => cs.append(new Option(d.label || `Kamera ${i + 1}`, d.deviceId)));
    if (prev) cs.value = prev;
  }

  private setMode<K extends keyof Modes>(k: K, v: Modes[K]) {
    this.modes[k] = v;
    if (k === 'ascii' && v) this.modes.dither = false;
    if (k === 'dither' && v) this.modes.ascii = false;
    this.syncPanel();
    this.save();
  }

  private bindPanel() {
    document.querySelectorAll<HTMLButtonElement>('#start [data-src]').forEach((b) =>
      b.addEventListener('click', () => this.start(b.dataset.src as 'demo' | 'input' | 'file')),
    );
    $('file').addEventListener('change', async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) await this.audio.useFile(f);
      else if (this.audio.source === 'none') await this.audio.useDemo();
      this.refreshDevices();
    });
    $<HTMLSelectElement>('audioSrc').addEventListener('change', async (e) => {
      const v = (e.target as HTMLSelectElement).value;
      if (v === 'demo') await this.audio.useDemo();
      else if (v === 'file') $('file').click();
      else await this.audio.useInput(v.slice(3) || undefined).catch(() => this.audio.useDemo());
      this.refreshDevices();
    });
    $<HTMLInputElement>('monitor').addEventListener('input', (e) => this.audio.setMonitor(Number((e.target as HTMLInputElement).value)));
    $<HTMLInputElement>('trim').addEventListener('input', (e) => {
      this.audio.trimDb = Number((e.target as HTMLInputElement).value);
      $('trimOut').textContent = `${this.audio.trimDb} dB`;
    });
    $('tap').addEventListener('click', () => this.audio.tap(performance.now() / 1000));
    $<HTMLInputElement>('camOn').addEventListener('change', (e) => this.toggleCamera((e.target as HTMLInputElement).checked));
    $<HTMLSelectElement>('camDev').addEventListener('change', () => this.vision.frame.active && this.toggleCamera(true));
    for (const k of ['seg', 'hands', 'objects'] as const)
      $<HTMLInputElement>(k).addEventListener('change', (e) => (this.vision.enabled[k] = (e.target as HTMLInputElement).checked));
    $<HTMLInputElement>('mirror').addEventListener('change', (e) => this.setMode('mirror', (e.target as HTMLInputElement).checked));
    $<HTMLInputElement>('auto').addEventListener('change', (e) => (this.director.locked = !(e.target as HTMLInputElement).checked));

    const sc = $('scenes');
    SCENES.forEach((s, i) => {
      const b = document.createElement('button');
      b.innerHTML = `${s.name}${i < 10 ? `<kbd>${(i + 1) % 10}</kbd>` : ''}`;
      b.dataset.i = String(i);
      b.addEventListener('click', () => this.director.select(i, this.lastT, this.audio.f.bpm));
      sc.append(b);
    });
    $('next').addEventListener('click', () => this.director.next(this.lastT, this.audio.f.bpm, this.vision.frame.active));
    $('palette').addEventListener('click', () => this.director.nextPalette());
    for (const k of ['hud', 'ascii', 'dither', 'text'] as const)
      $<HTMLInputElement>(k).addEventListener('change', (e) => this.setMode(k, (e.target as HTMLInputElement).checked));
    $<HTMLSelectElement>('glitch').addEventListener('change', (e) => this.setMode('glitch', Number((e.target as HTMLSelectElement).value)));
    $<HTMLInputElement>('feedback').addEventListener('input', (e) => this.setMode('feedback', Number((e.target as HTMLInputElement).value)));
    $<HTMLInputElement>('intensity').addEventListener('input', (e) => this.setMode('intensity', Number((e.target as HTMLInputElement).value)));
    $<HTMLTextAreaElement>('words').addEventListener('change', (e) => {
      this.text.setWords((e.target as HTMLTextAreaElement).value);
      this.save();
    });
    $('outWin').addEventListener('click', () => (this.popup ? this.closeOutput() : this.openOutput()));
    $('fullscreen').addEventListener('click', () => {
      const el = this.popup ? (this.engine.canvas as HTMLElement) : document.documentElement;
      el.requestFullscreen?.();
    });
    $<HTMLSelectElement>('res').addEventListener('change', (e) => {
      this.resSetting = (e.target as HTMLSelectElement).value;
      this.autoScale = 1;
      this.resize();
      this.save();
    });
    $<HTMLSelectElement>('count').addEventListener('change', (e) => {
      this.count = Number((e.target as HTMLSelectElement).value);
      this.buildEngine(this.engine.canvas, this.outWin);
      this.save();
    });
    $<HTMLInputElement>('bright').addEventListener('input', (e) => this.setMode('brightness', Number((e.target as HTMLInputElement).value)));
    $<HTMLInputElement>('safe').addEventListener('change', (e) => this.setMode('safe', (e.target as HTMLInputElement).checked));
    $('black').addEventListener('click', () => this.setMode('black', !this.modes.black));
    this.syncPanel();
  }

  private bindKeys(win: Window) {
    win.addEventListener('keydown', (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' && (e.target as HTMLInputElement).type === 'text') return;
      if ($('start').hidden === false) return;
      const k = e.key.toLowerCase();
      const d = this.director;
      const bpm = this.audio.f.bpm;
      // by place on the keyboard: what Shift or Alt + digit types is different in every layout
      const more = e.code.startsWith('Digit') && (e.altKey ? ALT_SCENES : e.shiftKey ? SHIFT_SCENES : [])[(Number(e.code[5]) + 9) % 10];
      if (more) d.select(SCENES.findIndex((s) => s.id === more), this.lastT, bpm);
      else if (k >= '1' && k <= '9') d.select(Number(k) - 1, this.lastT, bpm);
      else if (k === '0') d.select(9, this.lastT, bpm);
      else if (k === '-') d.select(SCENES.findIndex((s) => s.id === 'abyss'), this.lastT, bpm);
      else if (k === 'v') d.select(SCENES.findIndex((s) => s.id === 'vacuum'), this.lastT, bpm);
      else if (k === 'o') d.select(SCENES.findIndex((s) => s.id === 'choir'), this.lastT, bpm);
      else if (k === 'r') d.select(SCENES.findIndex((s) => s.id === 'groove'), this.lastT, bpm);
      else if (k === 'n') d.select(SCENES.findIndex((s) => s.id === 'neighbors'), this.lastT, bpm);
      else if (k === 'm') d.select(SCENES.findIndex((s) => s.id === 'marrow'), this.lastT, bpm);
      else if (k === 'u') d.select(SCENES.findIndex((s) => s.id === 'popup'), this.lastT, bpm);
      else if (k === 'z') d.select(SCENES.findIndex((s) => s.id === 'zoetrope'), this.lastT, bpm);
      else if (k === 'i') d.select(SCENES.findIndex((s) => s.id === 'iris'), this.lastT, bpm);
      else if (k === 'w') d.select(SCENES.findIndex((s) => s.id === 'airhead'), this.lastT, bpm);
      else if (k === 'x') d.select(SCENES.findIndex((s) => s.id === 'domino'), this.lastT, bpm);
      else if (k === 'y') d.select(SCENES.findIndex((s) => s.id === 'yarn'), this.lastT, bpm);
      else if (k === 'j') d.select(SCENES.findIndex((s) => s.id === 'jello'), this.lastT, bpm);
      else if (k === 'q') d.select(SCENES.findIndex((s) => s.id === 'ricochet'), this.lastT, bpm);
      else if (k === 'e') d.select(SCENES.findIndex((s) => s.id === 'starlings'), this.lastT, bpm);
      else if (k === '.') d.select(SCENES.findIndex((s) => s.id === 'penrose'), this.lastT, bpm);
      else if (k === ',') d.select(SCENES.findIndex((s) => s.id === 'umbra'), this.lastT, bpm);
      else if (k === ';' || k === 'ş') d.select(SCENES.findIndex((s) => s.id === 'xray'), this.lastT, bpm);
      else if (k === '=' || k === 'ğ') d.select(SCENES.findIndex((s) => s.id === 'crash'), this.lastT, bpm);
      else if (k === "'" || k === 'ü') d.select(SCENES.findIndex((s) => s.id === 'vitray'), this.lastT, bpm);
      else if (k === '\\' || k === '*') d.select(SCENES.findIndex((s) => s.id === 'popcorn'), this.lastT, bpm);
      else if (k === ' ') d.next(this.lastT, bpm, this.vision.frame.active);
      else if (k === 'l') {
        d.locked = !d.locked;
        $<HTMLInputElement>('auto').checked = !d.locked;
      } else if (k === 'p') d.nextPalette();
      else if (k === 'h') this.setMode('hud', !this.modes.hud);
      else if (k === 'c') this.toggleCamera(!this.vision.frame.active);
      else if (k === 'g') this.setMode('glitch', [0, 0.5, 1, 1.5][([0, 0.5, 1, 1.5].indexOf(this.modes.glitch) + 1) % 4]);
      else if (k === 'f') this.setMode('feedback', this.modes.feedback > 0.5 ? 0 : 1);
      else if (k === 'a') this.setMode('ascii', !this.modes.ascii);
      else if (k === 'd') this.setMode('dither', !this.modes.dither);
      else if (k === 't') this.setMode('text', !this.modes.text);
      else if (k === '[' || k === 'ö') this.setMode('intensity', Math.max(0.25, +(this.modes.intensity - 0.1).toFixed(2)));
      else if (k === ']' || k === 'ç') this.setMode('intensity', Math.min(2, +(this.modes.intensity + 0.1).toFixed(2)));
      else if (k === 'k') this.audio.tap(performance.now() / 1000);
      else if (k === 's') this.setMode('safe', !this.modes.safe);
      else if (k === 'b') this.setMode('black', !this.modes.black);
      else if (k === 'tab') $('panel').hidden = !$('panel').hidden;
      else if (k === '?' || k === '/') $('help').hidden = !$('help').hidden;
      else return;
      e.preventDefault();
    });
  }

  private showCursor() {
    document.body.classList.remove('hide-cursor');
    clearTimeout(this.cursorTimer);
    this.cursorTimer = window.setTimeout(() => document.body.classList.add('hide-cursor'), 2500);
  }

  private syncPanel() {
    const m = this.modes;
    const set = (id: string, v: boolean) => ($<HTMLInputElement>(id).checked = v);
    set('hud', m.hud);
    set('ascii', m.ascii);
    set('dither', m.dither);
    set('text', m.text);
    set('safe', m.safe);
    set('mirror', m.mirror);
    $<HTMLSelectElement>('glitch').value = String(m.glitch);
    $<HTMLInputElement>('feedback').value = String(m.feedback);
    $<HTMLInputElement>('intensity').value = String(m.intensity);
    $<HTMLInputElement>('bright').value = String(m.brightness);
    $<HTMLSelectElement>('res').value = this.resSetting;
    $<HTMLSelectElement>('count').value = String(this.count);
    $<HTMLTextAreaElement>('words').value = this.text.words.join(', ');
    $('black').classList.toggle('on', m.black);
  }

  private updatePanel(fs: FrameState) {
    if ($('panel').hidden) return;
    const a = fs.audio;
    $('status').textContent = `${Math.round(this.fps)} FPS · ${this.engine.size.w}×${this.engine.size.h}`;
    $('camStatus').textContent = this.vision.status;
    document.querySelectorAll<HTMLButtonElement>('#scenes button').forEach((b) =>
      b.classList.toggle('on', SCENES[Number(b.dataset.i)] === this.director.current),
    );
    const c = $<HTMLCanvasElement>('meters');
    const g = c.getContext('2d')!;
    const W = c.width;
    const H = c.height;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    const bw = 26;
    for (let i = 0; i < 6; i++) {
      const v = a.bands[i];
      g.fillStyle = v > 0.85 ? '#ff2a1f' : '#e8eaee';
      g.fillRect(12 + i * (bw + 8), H - 14 - v * (H - 40), bw, v * (H - 40));
    }
    const px = 12 + 6 * (bw + 8) + 10;
    const pulse = (label: string, v: number, y: number) => {
      g.fillStyle = '#8a8f98';
      g.font = '18px JetBrains Mono, monospace';
      g.fillText(label, px, y);
      g.fillStyle = '#e8eaee';
      g.fillRect(px + 22, y - 14, v * 120, 14);
    };
    pulse('K', a.kick, 30);
    pulse('S', a.snare, 54);
    pulse('H', a.hat, 78);
    pulse('B', a.buildup, 102);
    g.fillStyle = '#e8eaee';
    g.font = '20px JetBrains Mono, monospace';
    g.fillText(`${a.bpm.toFixed(1)} BPM  ${a.state.toUpperCase()}`, px, 134);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i === Math.floor(a.barPhase * 4) ? '#ff2a1f' : '#333';
      g.fillRect(W - 20 - (4 - i) * 22, 14, 16, 16);
    }
  }

  private save() {
    const s: Saved = { modes: { ...this.modes, black: false }, words: this.text.words.join(', '), count: this.count, res: this.resSetting };
    localStorage.setItem(STORE, JSON.stringify(s));
  }

  private load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Saved | null;
      if (!s) return;
      Object.assign(this.modes, s.modes, { black: false });
      if (typeof s.words === 'string') this.text.setWords(s.words);
      if (s.count) this.count = s.count;
      if (s.res) this.resSetting = s.res;
    } catch {
      /* corrupt settings: keep defaults */
    }
  }
}

interface ScreenDetailed extends Screen {
  availLeft: number;
  availTop: number;
}
