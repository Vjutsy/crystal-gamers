/**
 * Sound for the game (SPEC-0006 step 5): everything is synthesised with Web Audio, no sound
 * files. Two buses, effects and music, each with its own volume; plus a master mute.
 */
export class Synth {
  readonly ctx: AudioContext;
  readonly sfx: GainNode;
  readonly music: GainNode;
  private readonly master: GainNode;
  private readonly noiseBuf: AudioBuffer;

  constructor() {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    // A gentle limiter so many sounds at once never clip.
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(this.ctx.destination);
    this.sfx = this.ctx.createGain();
    this.music = this.ctx.createGain();
    this.sfx.connect(this.master);
    this.music.connect(this.master);
    const n = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, n, n);
    const d = this.noiseBuf.getChannelData(0);
    // Deterministic noise (no Math.random needed; it is only sound).
    let s = 12345;
    for (let i = 0; i < n; i++) {
      s = (s * 1103515245 + 12345) >>> 0;
      d[i] = (s / 2 ** 31 - 1) * 0.9;
    }
  }

  get now() {
    return this.ctx.currentTime;
  }

  setVolumes(sfx: number, music: number, muted: boolean) {
    const t = this.now;
    this.sfx.gain.setTargetAtTime(sfx, t, 0.05);
    this.music.gain.setTargetAtTime(music, t, 0.3);
    this.master.gain.setTargetAtTime(muted ? 0 : 1, t, 0.05);
  }

  resume() {
    if (this.ctx.state !== "running") void this.ctx.resume();
  }

  /** A gain envelope: quick attack to `peak`, exponential fall over `decay` s. Returns the gain. */
  env(peak: number, attack: number, decay: number, at = this.now, out: AudioNode = this.sfx): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    g.connect(out);
    return g;
  }

  /** An oscillator note, optionally sliding to `to` Hz. */
  tone(
    freq: number,
    o: {
      type?: OscillatorType;
      gain?: number;
      attack?: number;
      decay?: number;
      to?: number;
      at?: number;
      out?: AudioNode;
      detune?: number;
      vibrato?: number;
    } = {},
  ) {
    const at = o.at ?? this.now;
    const attack = o.attack ?? 0.005;
    const decay = o.decay ?? 0.2;
    const osc = this.ctx.createOscillator();
    osc.type = o.type ?? "sine";
    osc.frequency.setValueAtTime(freq, at);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + attack + decay);
    if (o.detune) osc.detune.value = o.detune;
    if (o.vibrato) {
      const lfo = this.ctx.createOscillator();
      const depth = this.ctx.createGain();
      lfo.frequency.value = 5.2;
      depth.gain.value = freq * o.vibrato;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(at);
      lfo.stop(at + attack + decay + 0.05);
    }
    osc.connect(this.env(o.gain ?? 0.2, attack, decay, at, o.out ?? this.sfx));
    osc.start(at);
    osc.stop(at + attack + decay + 0.05);
  }

  /** Filtered noise: `type` filter at `freq` Hz (sliding to `to`). */
  noise(
    o: {
      type?: BiquadFilterType;
      freq?: number;
      to?: number;
      q?: number;
      gain?: number;
      attack?: number;
      decay?: number;
      at?: number;
      out?: AudioNode;
    } = {},
  ) {
    const at = o.at ?? this.now;
    const attack = o.attack ?? 0.005;
    const decay = o.decay ?? 0.15;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = o.type ?? "bandpass";
    f.frequency.setValueAtTime(o.freq ?? 1000, at);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, at + attack + decay);
    f.Q.value = o.q ?? 1;
    src.connect(f).connect(this.env(o.gain ?? 0.2, attack, decay, at, o.out ?? this.sfx));
    // Start somewhere in the buffer so repeats don't sound the same.
    src.start(at, ((at * 7.31) % 0.9) + 0.01);
    src.stop(at + attack + decay + 0.05);
  }

  /** A plucked string (harp-like): bright triangle falling to a soft sine, lowpass closing. */
  pluck(freq: number, o: { gain?: number; at?: number; out?: AudioNode; decay?: number } = {}) {
    const at = o.at ?? this.now;
    const decay = o.decay ?? 1.4;
    const out = o.out ?? this.sfx;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(freq * 8, at);
    f.frequency.exponentialRampToValueAtTime(freq * 1.5, at + decay * 0.6);
    f.connect(this.env(o.gain ?? 0.15, 0.003, decay, at, out));
    for (const [type, mul, g] of [
      ["triangle", 1, 1],
      ["sine", 2, 0.25],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * mul;
      const gg = this.ctx.createGain();
      gg.gain.value = g;
      osc.connect(gg).connect(f);
      osc.start(at);
      osc.stop(at + decay + 0.1);
    }
  }

  /** A soft bell: fundamental plus an inharmonic partial. */
  bell(freq: number, o: { gain?: number; at?: number; decay?: number } = {}) {
    const at = o.at ?? this.now;
    const g = o.gain ?? 0.12;
    this.tone(freq, { gain: g, decay: o.decay ?? 1.2, at });
    this.tone(freq * 2.76, { gain: g * 0.35, decay: (o.decay ?? 1.2) * 0.5, at });
    this.tone(freq * 5.4, { gain: g * 0.12, decay: (o.decay ?? 1.2) * 0.25, at });
  }

  /** A long-running noise source through a filter, for the sea (returns its gain to fade). */
  loopNoise(
    type: BiquadFilterType,
    freq: number,
    q: number,
    out: AudioNode,
  ): { gain: GainNode; filter: BiquadFilterNode } {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(out);
    src.start();
    return { gain, filter };
  }
}

/** Note name (D dorian/minor pentatonic world) → Hz. MIDI number in. */
export function midi(n: number) {
  return 440 * 2 ** ((n - 69) / 12);
}
