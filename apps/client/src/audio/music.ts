import { midi, type Synth } from "./synth.ts";

/** D minor pentatonic over three octaves: everything the music plays. */
const SCALE = [50, 53, 55, 57, 60, 62, 65, 67, 69, 72, 74, 77, 79];

/**
 * Quiet generative music (SPEC-0006 step 5), "an uneasy fairy tale": the sea breathing,
 * a low drone, a harp wandering the D minor pentatonic in short phrases with rests, and now
 * and then a slow flute line. Seeded, so it never repeats exactly but needs no randomness
 * from the game. Scheduled a little ahead on the audio clock.
 */
export class Music {
  private nextHarp = 0;
  private nextFlute = 0;
  private harpNote = 5;
  private phraseLeft = 0;
  private seed = 4242;
  private seaGain: GainNode | null = null;
  private surfGain: GainNode | null = null;
  private started = false;
  private t0 = 0;

  constructor(
    private readonly s: Synth,
    private readonly withSea: boolean,
  ) {}

  private rand() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 2 ** 32;
  }

  start() {
    if (this.started) return;
    this.started = true;
    const t = this.s.now;
    this.t0 = t;
    this.nextHarp = t + 1.5;
    this.nextFlute = t + 14;
    // Drone: two soft low sines a fifth apart, fading in.
    for (const n of [38, 45]) {
      const osc = this.s.ctx.createOscillator();
      osc.frequency.value = midi(n);
      const g = this.s.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.035, t + 6);
      osc.connect(g).connect(this.s.music);
      osc.start(t);
    }
    if (this.withSea) {
      this.seaGain = this.s.loopNoise("lowpass", 420, 0.7, this.s.music).gain;
      this.surfGain = this.s.loopNoise("bandpass", 1600, 0.6, this.s.music).gain;
    }
  }

  /** Call often (every frame is fine): schedules what falls in the next half second. */
  update() {
    if (!this.started) return;
    const now = this.s.now;
    const ahead = now + 0.5;
    // The sea: slow swells (about 9 s), surf hiss rising on each.
    if (this.seaGain && this.surfGain) {
      const ph = ((now - this.t0) / 9) * Math.PI * 2;
      const swell = 0.5 + 0.5 * Math.sin(ph);
      this.seaGain.gain.setTargetAtTime(0.05 + 0.07 * swell, now, 0.3);
      this.surfGain.gain.setTargetAtTime(0.004 + 0.018 * swell ** 3, now, 0.3);
    }
    while (this.nextHarp < ahead) this.harp();
    while (this.nextFlute < ahead) this.flute();
  }

  private harp() {
    const at = this.nextHarp;
    if (this.phraseLeft <= 0) {
      // A rest between phrases, then a new phrase of 4–9 notes.
      this.phraseLeft = 4 + Math.floor(this.rand() * 6);
      this.nextHarp += 1.5 + this.rand() * 3;
      return;
    }
    // Wander by small steps, leaning back to the middle.
    const step = Math.floor(this.rand() * 5) - 2;
    const pull = this.harpNote > 8 ? -1 : this.harpNote < 3 ? 1 : 0;
    this.harpNote = Math.max(0, Math.min(SCALE.length - 1, this.harpNote + step + pull));
    const n = SCALE[this.harpNote] as number;
    this.s.pluck(midi(n), { gain: 0.07, at, out: this.s.music, decay: 2.2 });
    // Sometimes a soft fifth below on phrase starts.
    if (this.rand() < 0.2) this.s.pluck(midi(n - 12), { gain: 0.04, at, out: this.s.music, decay: 2.5 });
    this.phraseLeft--;
    this.nextHarp += [0.42, 0.42, 0.63, 0.84][Math.floor(this.rand() * 4)] as number;
  }

  private flute() {
    let at = this.nextFlute;
    const len = 3 + Math.floor(this.rand() * 3);
    let i = 6 + Math.floor(this.rand() * 4);
    for (let k = 0; k < len; k++) {
      i = Math.max(5, Math.min(SCALE.length - 1, i + Math.floor(this.rand() * 3) - 1));
      const dur = 0.6 + this.rand() * 0.9;
      const f = midi((SCALE[i] as number) + 12);
      this.s.tone(f, { gain: 0.035, attack: 0.18, decay: dur, at, out: this.s.music, vibrato: 0.005 });
      // A breath of air on each note.
      this.s.noise({
        type: "bandpass",
        freq: f * 2,
        q: 6,
        gain: 0.006,
        attack: 0.1,
        decay: dur * 0.6,
        at,
        out: this.s.music,
      });
      at += dur * 0.85;
    }
    this.nextFlute = at + 14 + this.rand() * 16;
  }
}
