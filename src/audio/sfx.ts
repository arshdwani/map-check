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
    // A thump under a coin: the thump is what makes it land.
    this.play([{ f: 190, to: 55, d: 0.1, type: 'triangle', v: 0.4 }, { f, d: 0.09, type: 'triangle', v: 0.3 }, { f: f * 1.5, d: 0.16, type: 'sine', v: 0.18, at: 0.04 }]);
  }
  missed(): void { this.play([{ f: 240, to: 160, d: 0.12, type: 'sine', v: 0.12 }]); }
  whiff(): void { this.play([{ f: 140, to: 90, d: 0.12, type: 'square', v: 0.12 }]); }
  /** Got him: two bright notes, then Nab's squeak. */
  spot(): void {
    this.play([{ f: 1320, d: 0.08, type: 'sine', v: 0.25 }, { f: 1760, d: 0.18, type: 'sine', v: 0.22, at: 0.07 }, { f: 700, to: 1500, d: 0.12, type: 'sawtooth', v: 0.07, at: 0.16 }]);
  }
  /** Nabbed: the lights go down and he laughs, heh heh heh heh. */
  caught(): void {
    const heh = [0, 1, 2, 3].map((i) => ({ f: 560 - i * 45, to: 400 - i * 40, d: 0.1, type: 'sawtooth' as const, v: 0.13, at: 0.3 + i * 0.15 }));
    this.play([...heh, { f: 300, to: 60, d: 0.5, type: 'sawtooth', v: 0.25 }, { f: 90, to: 40, d: 0.6, type: 'sine', v: 0.35 }]);
  }
  falseCall(): void { this.play([{ f: 200, d: 0.08, type: 'square', v: 0.1 }, { f: 170, d: 0.1, type: 'square', v: 0.1, at: 0.09 }]); }
  jam(): void { this.play([{ f: 320, to: 110, d: 0.45, type: 'sawtooth', v: 0.14, at: 0.12 }]); }
  tick(): void { this.play([{ f: 660, d: 0.07, type: 'square', v: 0.12 }]); }
  go(): void { this.play([{ f: 990, d: 0.25, type: 'square', v: 0.16 }]); }
  /** One beat of the storm: a kick, an offbeat tick and a bass note that climbs as time runs out (0 to 1). */
  storm(beat: number, heat: number): void {
    const bass = 65.4 * Math.pow(2, ([0, 0, 3, 5][beat % 4] + Math.floor(heat * 3) * 2) / 12);
    this.play([
      { f: 150, to: 45, d: 0.13, type: 'sine', v: 0.3 + 0.15 * heat },
      { f: bass * 2, d: 0.16, type: 'sawtooth', v: 0.05 + 0.04 * heat },
      { f: 5200, to: 3200, d: 0.03, type: 'square', v: 0.025 + 0.02 * heat, at: 0.166 },
    ]);
  }
  overtime(): void { this.play([{ f: 70, to: 30, d: 1.1, type: 'sawtooth', v: 0.22 }, { f: 523, d: 0.12, type: 'triangle', v: 0.25 }, { f: 784, d: 0.2, type: 'triangle', v: 0.25, at: 0.11 }]); }
  end(): void {
    this.play([523, 659, 784, 1047].map((f, i) => ({ f, d: 0.22, type: 'triangle' as const, v: 0.22, at: i * 0.1 })));
  }
  key(): void { this.play([{ f: 1200, d: 0.04, type: 'sine', v: 0.12 }]); }
}
