import { midi, type Synth } from "./synth.ts";

/**
 * The game's sound effects, each a small recipe on the synth. `v` scales loudness (distance).
 * Everything sits in D minor pentatonic so chimes never clash with the music.
 */
const PENTA = [62, 65, 67, 69, 72, 74, 77, 79, 81, 84]; // D F G A C …

export class Sfx {
  private step = 0;
  private combo = 0;
  private comboT = 0;

  constructor(private readonly s: Synth) {}

  footstep(v = 1) {
    this.step++;
    this.s.noise({ type: "lowpass", freq: this.step % 2 ? 700 : 560, gain: 0.07 * v, decay: 0.06 });
    this.s.tone(this.step % 2 ? 90 : 80, { gain: 0.05 * v, decay: 0.05 });
  }

  jump(v = 1) {
    this.s.tone(220, { type: "triangle", to: 440, gain: 0.08 * v, decay: 0.12 });
    this.s.noise({ type: "highpass", freq: 2000, gain: 0.03 * v, decay: 0.08 });
  }

  land(v = 1) {
    this.s.tone(110, { to: 55, gain: 0.12 * v, decay: 0.12 });
    this.s.noise({ type: "lowpass", freq: 500, gain: 0.08 * v, decay: 0.1 });
  }

  swing(v = 1) {
    this.s.noise({ type: "bandpass", freq: 600, to: 2400, q: 1.5, gain: 0.1 * v, attack: 0.02, decay: 0.14 });
  }

  throwIt(v = 1) {
    this.s.noise({ type: "bandpass", freq: 900, to: 300, q: 2, gain: 0.1 * v, attack: 0.01, decay: 0.3 });
  }

  /** A crystal: notes climb while you keep picking them up. */
  crystal(dt: number) {
    this.comboT -= dt;
    if (this.comboT <= 0) this.combo = 0;
    const n = PENTA[Math.min(this.combo, PENTA.length - 1)] as number;
    this.combo++;
    this.comboT = 0.9;
    this.s.bell(midi(n + 12), { gain: 0.09, decay: 0.5 });
  }

  /** Crystals knocked out: a falling scatter of little notes. */
  lostCrystals() {
    const t = this.s.now;
    this.s.tone(330, { type: "triangle", to: 110, gain: 0.14, decay: 0.35 });
    for (let i = 0; i < 6; i++)
      this.s.bell(midi((PENTA[8 - i] as number) + 12), { gain: 0.04, decay: 0.25, at: t + i * 0.05 });
  }

  /** The guard takes a hit: a bright clang. */
  guard() {
    for (const f of [520, 1310, 2120]) this.s.tone(f, { gain: 0.06, decay: 0.45 });
    this.s.noise({ type: "highpass", freq: 3000, gain: 0.06, decay: 0.05 });
  }

  downed() {
    this.s.tone(196, { type: "triangle", to: 65, gain: 0.15, decay: 0.7 });
    this.s.pluck(midi(50), { gain: 0.1, decay: 1.6 });
  }

  /** Something breaks: crate (wood), cracked wall (rock), cage (wood + a sparkle). */
  crack(kind: string, v = 1) {
    if (kind === "cracked") {
      this.s.noise({ type: "lowpass", freq: 900, to: 150, gain: 0.25 * v, decay: 0.7 });
      this.s.tone(70, { to: 40, gain: 0.2 * v, decay: 0.5 });
    } else {
      this.s.noise({ type: "bandpass", freq: 1200, q: 0.8, gain: 0.18 * v, decay: 0.18 });
      this.s.tone(180, { type: "triangle", to: 90, gain: 0.1 * v, decay: 0.12 });
    }
  }

  /** Lever pulled / plate pressed / gate opens. */
  mechanism(v = 1) {
    this.s.tone(140, { type: "square", to: 70, gain: 0.05 * v, decay: 0.12 });
    this.s.noise({ type: "bandpass", freq: 400, q: 3, gain: 0.12 * v, attack: 0.05, decay: 0.6 });
  }

  /** A totem shot: a short rising zap. */
  bolt(v = 1) {
    this.s.tone(300, { type: "square", to: 900, gain: 0.04 * v, decay: 0.12 });
  }

  reflect(v = 1) {
    for (const f of [880, 1760]) this.s.tone(f, { gain: 0.06 * v, decay: 0.25 });
  }

  /** A runner beaten: a puff and a little squeal. */
  runnerDown(v = 1) {
    this.s.noise({ type: "lowpass", freq: 1500, to: 200, gain: 0.14 * v, decay: 0.3 });
    this.s.tone(700, { type: "sawtooth", to: 250, gain: 0.03 * v, decay: 0.18 });
  }

  /** The raven: a hoarse caw (sawtooth through a formant, pitch falling). */
  caw(v = 1) {
    const t = this.s.now;
    for (const i of [0, 1]) {
      const at = t + i * 0.22;
      this.s.tone(520, {
        type: "sawtooth",
        to: 330,
        gain: 0.06 * v,
        attack: 0.02,
        decay: 0.16,
        at,
        vibrato: 0.03,
      });
      this.s.noise({ type: "bandpass", freq: 1400, q: 4, gain: 0.07 * v, attack: 0.02, decay: 0.15, at });
    }
  }

  bossHit(v = 1) {
    this.s.tone(160, { to: 80, gain: 0.18 * v, decay: 0.2 });
    this.s.noise({ type: "bandpass", freq: 800, gain: 0.12 * v, decay: 0.15 });
  }

  /** A checkpoint lantern catches: a warm rising triad on the harp. */
  checkpoint() {
    const t = this.s.now;
    [62, 65, 69, 74].forEach((n, i) => {
      this.s.pluck(midi(n), { gain: 0.11, at: t + i * 0.09, decay: 1.6 });
    });
  }

  /** A spirit set loose / caught / brought in / scattered. */
  spiritFreed(v = 1) {
    const t = this.s.now;
    this.s.bell(midi(81), { gain: 0.07 * v, decay: 0.8, at: t });
    this.s.bell(midi(86), { gain: 0.05 * v, decay: 0.8, at: t + 0.08 });
  }

  spiritCaught() {
    this.s.bell(midi(79), { gain: 0.07, decay: 0.6 });
  }

  spiritDelivered(index: number) {
    this.s.bell(midi((PENTA[Math.min(index + 3, PENTA.length - 1)] as number) + 12), {
      gain: 0.09,
      decay: 1.0,
    });
  }

  spiritsScattered() {
    const t = this.s.now;
    for (let i = 0; i < 4; i++) this.s.bell(midi(86 - i * 3), { gain: 0.04, decay: 0.3, at: t + i * 0.04 });
  }

  /** A spirit gate opens: a shimmering chord. */
  gateOpen() {
    const t = this.s.now;
    [62, 69, 74, 77, 81].forEach((n, i) => {
      this.s.bell(midi(n), { gain: 0.07, decay: 2.2, at: t + i * 0.06 });
    });
    this.s.noise({ type: "highpass", freq: 4000, gain: 0.03, attack: 0.3, decay: 1.5 });
  }

  /** The level is done: harp arpeggio and a little flute call. */
  victory() {
    const t = this.s.now;
    [62, 65, 69, 74, 77, 81, 86].forEach((n, i) => {
      this.s.pluck(midi(n), { gain: 0.12, at: t + i * 0.11, decay: 2 });
    });
    [74, 77, 79, 81].forEach((n, i) => {
      this.s.tone(midi(n), { gain: 0.06, attack: 0.08, decay: 0.45, at: t + 0.9 + i * 0.32, vibrato: 0.006 });
    });
  }
}
