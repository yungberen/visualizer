import { BandNormalizer, OnsetDetector, spectralFlux } from './analysis';
import { BeatTracker, type BeatState } from './beat';
import { DropDetector, type MusicState } from './drop';
import { DemoTrack } from './synth';
import { clamp, follow } from '../util/math';

export const BAND_NAMES = ['SUB', 'BASS', 'LMID', 'MID', 'HMID', 'HIGH'] as const;
const BAND_HZ: [number, number][] = [
  [20, 60],
  [60, 250],
  [250, 500],
  [500, 2000],
  [2000, 6000],
  [6000, 16000],
];
export const SPECTRUM_BINS = 128;

export type AudioSource = 'none' | 'demo' | 'input' | 'file';

export interface AudioFeatures extends BeatState {
  level: number;
  bands: Float32Array; // normalized, smoothed 0..1
  bass: number;
  mid: number;
  high: number;
  kick: number; // decaying pulses 0..1
  snare: number;
  hat: number;
  kickHit: boolean;
  snareHit: boolean;
  hatHit: boolean;
  onset: boolean;
  state: MusicState;
  buildup: number;
  dropHit: boolean;
  drop: number; // decaying drop pulse
  spectrum: Float32Array; // SPECTRUM_BINS log-spaced, 0..1
  waveL: Float32Array<ArrayBuffer>;
  waveR: Float32Array<ArrayBuffer>;
  stereo: boolean;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  source: AudioSource = 'none';
  /** pre-analysis gain trim in dB */
  trimDb = 0;
  monitorVolume = 0.7;

  private input: GainNode | null = null;
  private monitor: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private anL: AnalyserNode | null = null;
  private anR: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private streamNode: MediaStreamAudioSourceNode | null = null;
  private fileEl: HTMLAudioElement | null = null;
  private fileNode: MediaElementAudioSourceNode | null = null;
  private demo: DemoTrack | null = null;

  private db = new Float32Array(1024);
  private mag = new Float32Array(1024);
  private prevMag = new Float32Array(1024);
  private time = new Float32Array(2048);
  private norms = BAND_NAMES.map(() => new BandNormalizer());
  private levelNorm = new BandNormalizer(30);
  private specCeil = -30;
  private kickOn = new OnsetDetector(40, 1.4, 0.14, 0.015);
  private snareOn = new OnsetDetector(40, 1.6, 0.1, 0.01);
  private hatOn = new OnsetDetector(30, 1.6, 0.06, 0.008);
  readonly beat = new BeatTracker();
  private dropDet = new DropDetector();

  readonly f: AudioFeatures = {
    bpm: 120,
    confidence: 0,
    beatPhase: 0,
    barPhase: 0,
    beatIndex: 0,
    barIndex: 0,
    beatHit: false,
    barHit: false,
    tickHit: false,
    level: 0,
    bands: new Float32Array(6),
    bass: 0,
    mid: 0,
    high: 0,
    kick: 0,
    snare: 0,
    hat: 0,
    kickHit: false,
    snareHit: false,
    hatHit: false,
    onset: false,
    state: 'calm',
    buildup: 0,
    dropHit: false,
    drop: 0,
    spectrum: new Float32Array(SPECTRUM_BINS),
    waveL: new Float32Array(1024),
    waveR: new Float32Array(1024),
    stereo: false,
  };

  async start() {
    if (this.ctx) return;
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.monitor = ctx.createGain();
    this.monitor.gain.value = this.monitorVolume;
    this.monitor.connect(ctx.destination);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0;
    this.analyser.minDecibels = -120;
    this.analyser.maxDecibels = 0;
    const split = ctx.createChannelSplitter(2);
    this.anL = ctx.createAnalyser();
    this.anR = ctx.createAnalyser();
    this.anL.fftSize = this.anR.fftSize = 1024;
    this.input.connect(this.analyser);
    this.input.connect(split);
    split.connect(this.anL, 0);
    split.connect(this.anR, 1);
    await ctx.resume();
  }

  async listInputs(): Promise<MediaDeviceInfo[]> {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'audioinput');
  }

  private disconnectSource() {
    this.demo?.stop();
    this.demo?.out.disconnect();
    this.demo = null;
    this.streamNode?.disconnect();
    this.streamNode = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.fileEl) {
      this.fileEl.pause();
      URL.revokeObjectURL(this.fileEl.src);
    }
    this.fileNode?.disconnect();
    this.fileNode = null;
    this.fileEl = null;
  }

  async useDemo() {
    await this.start();
    this.disconnectSource();
    const ctx = this.ctx!;
    this.demo = new DemoTrack(ctx);
    this.demo.out.connect(this.input!);
    this.demo.out.connect(this.monitor!);
    this.demo.start();
    this.source = 'demo';
  }

  async useInput(deviceId?: string) {
    await this.start();
    this.disconnectSource();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
      },
    });
    this.streamNode = this.ctx!.createMediaStreamSource(this.stream);
    this.streamNode.connect(this.input!); // never to the speakers: avoids feedback
    this.source = 'input';
  }

  async useFile(file: File) {
    await this.start();
    this.disconnectSource();
    const el = new Audio(URL.createObjectURL(file));
    el.loop = true;
    this.fileEl = el;
    this.fileNode = this.ctx!.createMediaElementSource(el);
    this.fileNode.connect(this.input!);
    this.fileNode.connect(this.monitor!);
    await el.play();
    this.source = 'file';
  }

  setMonitor(v: number) {
    this.monitorVolume = v;
    if (this.monitor) this.monitor.gain.value = v;
  }

  tap(t: number) {
    this.beat.tap(t);
  }

  update(t: number, dt: number): AudioFeatures {
    const f = this.f;
    const an = this.analyser;
    f.kickHit = f.snareHit = f.hatHit = f.onset = f.dropHit = false;
    if (!an || !this.ctx) {
      Object.assign(f, this.beat.update(t));
      return f;
    }
    an.getFloatFrequencyData(this.db);
    an.getFloatTimeDomainData(this.time);
    const binHz = this.ctx.sampleRate / an.fftSize;
    const n = this.db.length;
    const trim = this.trimDb;
    this.prevMag.set(this.mag);
    for (let i = 0; i < n; i++) {
      const d = Math.max(-120, this.db[i] + trim);
      this.db[i] = d;
      this.mag[i] = Math.log1p(100 * Math.pow(10, d / 20));
    }

    const bandDb: number[] = [];
    for (let b = 0; b < 6; b++) {
      const lo = Math.max(1, Math.floor(BAND_HZ[b][0] / binHz));
      const hi = Math.max(lo + 1, Math.ceil(BAND_HZ[b][1] / binHz));
      let p = 0;
      for (let i = lo; i < hi && i < n; i++) p += Math.pow(10, this.db[i] / 10);
      const db = 10 * Math.log10(p / (hi - lo) + 1e-12);
      bandDb.push(db);
      const v = this.norms[b].update(db, dt);
      f.bands[b] = follow(f.bands[b], v, dt, 0.012, b < 2 ? 0.14 : 0.09);
    }
    f.bass = Math.max(f.bands[0] * 0.8, f.bands[1]);
    f.mid = (f.bands[2] + f.bands[3]) * 0.5;
    f.high = (f.bands[4] + f.bands[5]) * 0.5;

    let rms = 0;
    for (let i = 0; i < this.time.length; i++) rms += this.time[i] * this.time[i];
    const levelDb = 20 * Math.log10(Math.sqrt(rms / this.time.length) + 1e-9) + trim;
    f.level = follow(f.level, this.levelNorm.update(levelDb, dt), dt, 0.02, 0.2);

    // onsets
    const hz = (h: number) => Math.round(h / binHz);
    const kStr = this.kickOn.update(spectralFlux(this.mag, this.prevMag, hz(35), hz(150)), t);
    const sStr = this.snareOn.update(spectralFlux(this.mag, this.prevMag, hz(180), hz(5000)), t);
    const hStr = this.hatOn.update(spectralFlux(this.mag, this.prevMag, hz(6000), hz(16000)), t);
    const decay = (v: number, tau: number) => v * Math.exp(-dt / tau);
    f.kick = decay(f.kick, 0.13);
    f.snare = decay(f.snare, 0.1);
    f.hat = decay(f.hat, 0.06);
    if (kStr > 0) {
      f.kickHit = true;
      f.kick = Math.max(f.kick, clamp(0.5 + kStr));
      this.beat.addOnset(t, kStr, true);
    }
    if (sStr > 0) {
      f.snareHit = true;
      f.snare = Math.max(f.snare, clamp(0.5 + sStr));
      if (!f.kickHit) this.beat.addOnset(t, sStr * 0.6, false);
    }
    if (hStr > 0) {
      f.hatHit = true;
      f.hat = Math.max(f.hat, clamp(0.4 + hStr));
    }
    f.onset = f.kickHit || f.snareHit;
    Object.assign(f, this.beat.update(t));

    const ds = this.dropDet.update(t, dt, {
      bassDb: Math.max(bandDb[0], bandDb[1]),
      highDb: Math.max(bandDb[4], bandDb[5]),
      levelDb,
      onset: f.onset,
    });
    f.state = ds.state;
    f.buildup = follow(f.buildup, ds.buildup, dt, 0.1, 0.3);
    f.dropHit = ds.dropHit;
    f.drop = ds.dropHit ? 1 : f.drop * Math.exp(-dt / 1.2);

    // log spectrum for terrain
    let peak = -120;
    const lo = Math.log(30);
    const hi = Math.log(16000);
    for (let s = 0; s < SPECTRUM_BINS; s++) {
      const a = Math.floor(Math.exp(lo + ((hi - lo) * s) / SPECTRUM_BINS) / binHz);
      const b = Math.max(a + 1, Math.floor(Math.exp(lo + ((hi - lo) * (s + 1)) / SPECTRUM_BINS) / binHz));
      let m = -120;
      for (let i = a; i < b && i < n; i++) m = Math.max(m, this.db[i]);
      if (m > peak) peak = m;
      const tilt = (s / SPECTRUM_BINS) * 18; // compensate pink-ish roll-off
      const v = clamp((m + tilt - (this.specCeil - 54)) / 54);
      f.spectrum[s] = follow(f.spectrum[s], v, dt, 0.01, 0.12);
    }
    this.specCeil = peak > this.specCeil ? peak : this.specCeil - 3 * dt;

    this.anL!.getFloatTimeDomainData(f.waveL);
    this.anR!.getFloatTimeDomainData(f.waveR);
    let diff = 0;
    let sum = 0;
    for (let i = 0; i < 1024; i++) {
      diff += Math.abs(f.waveL[i] - f.waveR[i]);
      sum += Math.abs(f.waveL[i]);
    }
    f.stereo = diff > sum * 0.08;
    return f;
  }
}
