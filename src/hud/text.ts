import type { AudioFeatures } from '../audio/audioEngine';

export const DEFAULT_WORDS = ['SIGNAL', 'PRESENCE', 'FREQUENCY', 'SUBJECT', 'LOOP', 'TRACE', 'ECHO', 'NOISE'];

/** Kinetic typography timing: a word every 2 beats while active, plus the morph target word. */
export class TextDirector {
  words: string[] = [...DEFAULT_WORDS];
  word = '';
  shownAt = -10;
  morphWord = DEFAULT_WORDS[0];
  morphVersion = 0;
  private i = 0;
  private mi = 0;

  setWords(s: string) {
    this.words = s
      .split(/[,\n]/)
      .map((w) => w.trim().toUpperCase())
      .filter(Boolean);
  }

  update(t: number, a: AudioFeatures, active: boolean) {
    if (!this.words.length) return;
    if (active && a.beatHit && a.beatIndex % 2 === 0) {
      this.word = this.words[this.i++ % this.words.length];
      this.shownAt = t;
    }
    if (!active && t - this.shownAt > 0.6) this.word = '';
    if (a.barHit && a.barIndex % 2 === 0) {
      this.morphWord = this.words[this.mi++ % this.words.length];
      this.morphVersion++;
    }
  }
}
