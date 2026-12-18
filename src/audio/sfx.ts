// Sound effects synthesised at runtime with Web Audio: no audio files, no licensed music. A hunter appearing makes
// NO sound on purpose: the game trains your eyes, so the only warning is on the map.

type Tone = { f: number; to?: number; d: number; type?: OscillatorType; v?: number; at?: number };

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  /** Browsers only allow audio after a user gesture; call this from the first click or key press. */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  private play(tones: Tone[]): void {
    const ctx = this.ctx, out = this.master;
    if (!ctx || !out || this.muted) return;
    const now = ctx.currentTime;
    for (const t of tones) {
      const start = now + (t.at ?? 0);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = t.type ?? 'sine';
      o.frequency.setValueAtTime(t.f, start);
      if (t.to) o.frequency.exponentialRampToValueAtTime(t.to, start + t.d);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(t.v ?? 0.3, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, start + t.d);
      o.connect(g).connect(out);
      o.start(start);
      o.stop(start + t.d + 0.02);
    }
  }

  lastHit(combo: number): void {
    const f = 880 * Math.pow(2, Math.min(combo, 12) / 24);
    this.play([{ f, d: 0.09, type: 'triangle', v: 0.32 }, { f: f * 1.5, d: 0.14, type: 'sine', v: 0.18, at: 0.04 }]);
  }
  missed(): void { this.play([{ f: 240, to: 160, d: 0.12, type: 'sine', v: 0.12 }]); }
  whiff(): void { this.play([{ f: 140, to: 90, d: 0.12, type: 'square', v: 0.12 }]); }
  spot(): void {
    this.play([{ f: 1320, d: 0.08, type: 'sine', v: 0.25 }, { f: 1760, d: 0.18, type: 'sine', v: 0.22, at: 0.07 }]);
  }
  caught(): void {
    this.play([{ f: 300, to: 60, d: 0.5, type: 'sawtooth', v: 0.25 }, { f: 90, to: 40, d: 0.6, type: 'sine', v: 0.35 }]);
  }
  falseCall(): void { this.play([{ f: 200, d: 0.08, type: 'square', v: 0.1 }, { f: 170, d: 0.1, type: 'square', v: 0.1, at: 0.09 }]); }
  tick(): void { this.play([{ f: 660, d: 0.07, type: 'square', v: 0.12 }]); }
  go(): void { this.play([{ f: 990, d: 0.25, type: 'square', v: 0.16 }]); }
  overtime(): void { this.play([{ f: 523, d: 0.12, type: 'triangle', v: 0.25 }, { f: 784, d: 0.2, type: 'triangle', v: 0.25, at: 0.11 }]); }
  end(): void {
    this.play([523, 659, 784, 1047].map((f, i) => ({ f, d: 0.22, type: 'triangle' as const, v: 0.22, at: i * 0.1 })));
  }
  key(): void { this.play([{ f: 1200, d: 0.04, type: 'sine', v: 0.12 }]); }
}
