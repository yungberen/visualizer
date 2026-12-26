/**
 * Built-in 128 BPM test track (groove, breakdown with snare roll + riser, drop),
 * so every audio feature can be exercised without a microphone.
 */
export class DemoTrack {
  readonly out: GainNode;
  bpm = 128;
  private noise: AudioBuffer;
  private timer = 0;
  private nextStep = 0; // 16th index
  private nextTime = 0;
  private riser: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } | null = null;

  constructor(private ctx: AudioContext) {
    this.out = ctx.createGain();
    this.out.gain.value = 0.7;
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  start() {
    this.stop();
    this.nextStep = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stop() {
    clearInterval(this.timer);
    this.riser?.src.stop();
    this.riser = null;
  }

  private schedule() {
    const spb = 60 / this.bpm / 4;
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      this.step(this.nextStep, this.nextTime);
      this.nextStep++;
      this.nextTime += spb;
    }
  }

  private step(i: number, t: number) {
    const bar = Math.floor(i / 16) % 32;
    const s = i % 16;
    const build = bar >= 16 && bar < 24;
    const groove = !build;
    if (groove && s % 4 === 0) this.kick(t);
    if (groove && (s === 4 || s === 12)) this.snare(t, 0.7);
    if (groove && s % 4 === 2) this.bass(t, bar);
    if (bar >= 8 && groove && s % 8 === 6) this.stab(t, bar);
    if (bar >= 16 && bar < 20 && s % 8 === 6) this.stab(t, bar);
    if (s % 2 === 0 || (build && bar >= 20)) this.hat(t, s % 4 === 2 && bar >= 8 && groove ? 0.18 : 0.04);
    if (build) {
      const div = bar < 20 ? 4 : bar < 22 ? 2 : 1;
      if (s % div === 0) this.snare(t, 0.25 + ((bar - 16) / 8) * 0.6);
      if (bar === 23 && s % 2 === 1) this.snare(t, 0.9);
      if (bar === 16 && s === 0) this.startRiser(t);
    }
    if (bar === 24 && s === 0) {
      this.crash(t);
      this.riser?.src.stop(t);
      this.riser = null;
    }
  }

  private env(t: number, peak: number, decay: number) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    g.connect(this.out);
    return g;
  }

  private noiseSrc(t: number, dur: number) {
    const n = this.ctx.createBufferSource();
    n.buffer = this.noise;
    n.start(t, Math.random());
    n.stop(t + dur);
    return n;
  }

  private kick(t: number) {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    o.connect(this.env(t, 1.0, 0.4));
    o.start(t);
    o.stop(t + 0.42);
  }

  private snare(t: number, v: number) {
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1900;
    f.Q.value = 0.6;
    this.noiseSrc(t, 0.2).connect(f);
    f.connect(this.env(t, 0.55 * v, 0.18));
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 190;
    o.connect(this.env(t, 0.3 * v, 0.08));
    o.start(t);
    o.stop(t + 0.1);
  }

  private hat(t: number, decay: number) {
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7500;
    this.noiseSrc(t, decay + 0.02).connect(f);
    f.connect(this.env(t, 0.22, decay));
  }

  private bass(t: number, bar: number) {
    const notes = [55, 55, 65.4, 49];
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = notes[Math.floor(bar / 2) % 4];
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 0.15);
    o.connect(f);
    f.connect(this.env(t, 0.5, 0.2));
    o.start(t);
    o.stop(t + 0.22);
  }

  private stab(t: number, bar: number) {
    const root = [220, 220, 261.6, 196][Math.floor(bar / 2) % 4];
    for (const m of [1, 1.2, 1.5]) {
      const o = this.ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = root * m;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1800;
      o.connect(f);
      f.connect(this.env(t, 0.06, 0.25));
      o.start(t);
      o.stop(t + 0.27);
    }
  }

  private crash(t: number) {
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 4500;
    this.noiseSrc(t, 1.8).connect(f);
    f.connect(this.env(t, 0.4, 1.7));
  }

  private startRiser(t: number) {
    const dur = (60 / this.bpm) * 4 * 8;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2;
    filter.frequency.setValueAtTime(300, t);
    filter.frequency.exponentialRampToValueAtTime(9000, t + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35, t + dur);
    src.connect(filter).connect(gain).connect(this.out);
    src.start(t);
    src.stop(t + dur + 0.05);
    this.riser = { src, filter, gain };
  }
}
