import type { Level, Vec3 } from "@cg/shared";
import type { Frame } from "../session.ts";
import { Music } from "./music.ts";
import { Sfx } from "./sfx.ts";
import { Synth } from "./synth.ts";

/** Volumes the player set (0..1), kept in the browser. */
export interface AudioSettings {
  sfx: number;
  music: number;
  muted: boolean;
}

const KEY = "cg.audio";
const DEFAULTS: AudioSettings = { sfx: 0.7, music: 0.4, muted: false };

export function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<AudioSettings>) };
  } catch {
    // Storage may be blocked: defaults then.
  }
  return { ...DEFAULTS };
}

export function saveAudioSettings(s: AudioSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Not kept between visits; fine.
  }
}

interface Prev {
  crystals: number;
  guard: number;
  downed: boolean;
  grounded: boolean;
  vy: number;
  attackT: number;
  weaponOut: boolean;
  props: { broken: boolean; on: boolean }[];
  spirits: string[];
  carriers: (string | null)[];
  delivered: number;
  enemies: Map<number, boolean>;
  bolts: Set<number>;
  reflected: Set<number>;
  bossMode: string;
  bossHp: number;
  checkpoint: string;
  finished: boolean;
}

/**
 * Turns what happens on screen into sound (SPEC-0006 step 5). It compares each frame with the
 * last — crystals went up, a prop broke, a spirit flew in — so it works the same for solo and
 * online play without the server sending events. Sounds far from our hero are quieter, and
 * beyond ~30 m silent.
 */
export class SoundDirector {
  readonly synth: Synth;
  private readonly sfx: Sfx;
  private readonly music: Music;
  private prev: Prev | null = null;
  private stepT = 0;

  constructor(
    private readonly level: Level,
    settings: AudioSettings,
  ) {
    this.synth = new Synth();
    this.sfx = new Sfx(this.synth);
    this.music = new Music(this.synth, level.look?.sea !== undefined);
    this.apply(settings);
  }

  apply(s: AudioSettings) {
    this.synth.setVolumes(s.sfx, s.music, s.muted);
  }

  /** On the first click or key press (browsers keep audio off until then). */
  start() {
    this.synth.resume();
    this.music.start();
  }

  frame(f: Frame, dt: number) {
    this.music.update();
    if (this.synth.ctx.state !== "running") return;
    const me = f.me as Frame["me"] & { vel?: Vec3; grounded?: boolean };
    const here = me.pos;
    const near = (p: Vec3) => {
      const d = Math.hypot(p.x - here.x, p.z - here.z);
      return d > 30 ? 0 : 1 / (1 + d / 8);
    };
    const kinds = this.level.props ?? [];
    const now: Prev = {
      crystals: f.crystals,
      guard: f.guard,
      downed: me.downed > 0,
      grounded: me.grounded ?? true,
      vy: me.vel?.y ?? 0,
      attackT: me.attackT ?? 99,
      weaponOut: me.weaponOut ?? false,
      props: f.props.map((p) => ({ broken: p.broken, on: p.on })),
      spirits: f.spirits.map((s) => s.state),
      carriers: f.spirits.map((s) => s.carrier),
      delivered: f.spirits.filter((s) => s.state === "delivered").length,
      enemies: new Map(f.enemies.map((e) => [e.id, e.alive])),
      bolts: new Set(f.bolts.map((b) => b.id)),
      reflected: new Set(f.bolts.filter((b) => b.reflected).map((b) => b.id)),
      bossMode: f.boss?.mode ?? "",
      bossHp: f.boss?.hp ?? 0,
      checkpoint: `${f.checkpoint.x.toFixed(1)},${f.checkpoint.z.toFixed(1)}`,
      finished: f.finished !== null,
    };
    const p = this.prev;
    this.prev = now;
    if (!p) return;
    const s = this.sfx;

    // Our hero.
    if (now.crystals > p.crystals) s.crystal(dt);
    if (now.crystals === 0 && p.crystals > 0 && !now.downed) s.lostCrystals();
    if (now.guard > 0 && p.guard === 0) s.guard();
    if (now.downed && !p.downed) s.downed();
    if (!now.grounded && p.grounded && now.vy > 4) s.jump();
    if (now.grounded && !p.grounded && p.vy < -6) s.land(Math.min(1, -p.vy / 18));
    if (now.attackT < p.attackT && now.attackT < 0.1) s.swing();
    if (now.weaponOut && !p.weaponOut) s.throwIt();
    const speed = Math.hypot(me.vel?.x ?? 0, me.vel?.z ?? 0);
    if (now.grounded && speed > 1.5 && !me.rolling && !now.downed) {
      this.stepT -= dt;
      if (this.stepT <= 0) {
        s.footstep();
        this.stepT = Math.max(0.17, 0.42 - speed * 0.022);
      }
    } else {
      this.stepT = 0;
    }

    // The world.
    now.props.forEach((pr, i) => {
      const was = p.props[i];
      const def = kinds[i];
      if (!was || !def) return;
      const v = near(def.pos);
      if (v <= 0) return;
      if (pr.broken && !was.broken) {
        if (def.kind === "gate") s.mechanism(v);
        else if (def.kind === "spiritGate") s.gateOpen();
        else if (def.kind === "totem") s.crack("cracked", v);
        else s.crack(def.kind, v);
      }
      if (pr.on && !was.on) s.mechanism(v);
    });
    now.spirits.forEach((st, i) => {
      const was = p.spirits[i];
      const sp = f.spirits[i];
      if (!was || !sp || st === was) return;
      if (was === "held" && st === "free") s.spiritFreed(near(sp.pos));
      else if (st === "following" && sp.carrier === f.myId) s.spiritCaught();
      else if (st === "delivered") s.spiritDelivered(now.delivered % 5);
      else if (was === "following" && st === "free" && p.carriers[i] === f.myId) s.spiritsScattered();
    });
    for (const e of f.enemies) {
      if (p.enemies.get(e.id) === true && !e.alive) s.runnerDown(near(e.pos));
    }
    for (const b of f.bolts) {
      if (!p.bolts.has(b.id)) {
        const v = near(b.pos);
        if (v > 0) s.bolt(v);
      }
      if (b.reflected && !p.reflected.has(b.id)) s.reflect(near(b.pos));
    }
    if (f.boss) {
      const v = near(f.boss.pos);
      if (now.bossMode !== p.bossMode && (now.bossMode === "diving" || now.bossMode === "air") && v > 0)
        s.caw(v);
      if (now.bossHp < p.bossHp) s.bossHit(v);
    }
    if (now.checkpoint !== p.checkpoint) s.checkpoint();
    if (now.finished && !p.finished) s.victory();
  }
}
