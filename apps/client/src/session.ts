import {
  ARENA_GATE_KEY,
  type Arena,
  bossFighting,
  CorrectionSmoother,
  centerAt,
  createGame,
  type GameState,
  type HeroId,
  type HeroState,
  type HeroStats,
  heroes,
  heroTuning,
  type InputFrame,
  InputHistory,
  type Level,
  type MoverState,
  type PhysicsWorld,
  replayMover,
  SampleBuffer,
  SIM_DT,
  spearBox,
  stepGame,
  stepMover,
  tuning,
  type Vec3,
} from "@cg/shared";
import type { HeroLook } from "./hero-view.ts";
import { tr } from "./i18n.ts";
import type { BossSnap, EnemySnap, Net, Snapshot, SpiritSnap } from "./net.ts";

/** What the renderer needs for one frame, the same for solo and online play. */
export interface Frame {
  /** Null until the server has told us who we are. */
  myHero: HeroId | null;
  me: HeroLook;
  /** Our player id (who spirits follow, SPEC-0007). */
  myId: string;
  myName: string | null;
  /** Everyone in the game with their running totals, for the results screen (SPEC-0008). */
  team: { name: string | null; hero: HeroId; me: boolean; stats: HeroStats }[];
  crystals: number;
  /** Seconds until our guard is back (0 = up). */
  guard: number;
  taken(id: number): boolean;
  scattered: { id: number; pos: Vec3; fading: boolean }[];
  checkpoint: Vec3;
  /** Seconds of play, and when the level was finished (null while playing). */
  time: number;
  finished: number | null;
  /** Restarts of the level so far (online: a change means the server started it over). */
  round: number;
  others: {
    id: string;
    name: string;
    hero: HeroId;
    connected: boolean;
    /** In the pause menu (SPEC-0008). */
    paused: boolean;
    look: HeroLook;
  }[];
  /** Dummies and crates (level order): broken ones are hidden, hit ones flash. */
  props: { broken: boolean; flash: number; on: boolean; count: number }[];
  /** Spirits (SPEC-0007). */
  spirits: SpiritSnap[];
  /** Totem bolts (reflected ones fly back at totems). */
  bolts: { id: number; pos: Vec3; reflected: boolean }[];
  /** Runners: feet position, facing; dead ones fade out. */
  enemies: EnemySnap[];
  /** The Raven Sorcerer, if the level has one. */
  boss: BossSnap | null;
  /** Thrown weapons; `from` = the thrower's position (for the whip's rope). */
  projectiles: { id: number; pos: Vec3; hero: HeroId; from: Vec3 | null; stuck: boolean }[];
  /** New HUD status line, or null to keep the old one. */
  status: string | null;
}

export interface Session {
  /** One fixed simulation step with this input. */
  tick(input: InputFrame): void;
  /** `alpha` = how far we are between the last two ticks (0..1), `dt` = frame time, s. */
  frame(alpha: number, dt: number): Frame;
  /** "Play again" once the level is finished. */
  restart(): void;
  /**
   * Pause menu (SPEC-0008). Solo: the game stops. Online: it goes on (the others are still
   * playing); they just see that we are away.
   */
  setPaused(on: boolean): void;
}

function lerp(a: Vec3, b: Vec3, k: number): Vec3 {
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
}

/** No server: the whole game runs here, exactly like the server would run it. */
export class SoloSession implements Session {
  private game: GameState;
  private prev: MoverState;
  private static readonly ME = "me";

  constructor(
    private world: PhysicsWorld,
    level: Level,
    hero: HeroId,
  ) {
    this.game = createGame(world, level, [SoloSession.ME], [hero]);
    this.prev = this.hero().mover;
  }

  private paused = false;

  setPaused(on: boolean) {
    this.paused = on;
  }

  restart() {
    // Simplest clean start: the page again, same level and hero (?hero / remembered pick).
    location.reload();
  }

  private hero() {
    return this.game.heroes[SoloSession.ME] as HeroState;
  }

  tick(input: InputFrame) {
    if (this.paused) return;
    this.prev = this.hero().mover;
    stepGame(this.world, this.game, { [SoloSession.ME]: input }, SIM_DT);
  }

  frame(alpha: number): Frame {
    const h = this.hero();
    const g = this.game;
    const mine = g.projectiles.some((p) => p.owner === SoloSession.ME);
    const pos = lerp(this.prev.pos, h.mover.pos, alpha);
    return {
      myHero: h.hero,
      myId: SoloSession.ME,
      me: {
        ...h.mover,
        pos,
        downed: h.downed,
        invuln: h.invuln,
        aim: h.weapon.aim,
        attackT: h.weapon.attackT,
        weaponOut: mine,
      },
      props: g.props.map((p) => ({ broken: p.broken, flash: p.flash, on: p.on, count: p.count })),
      spirits: g.spirits.map((sp) => ({ pos: sp.pos, state: sp.state, part: sp.part, carrier: sp.carrier })),
      bolts: g.bolts.map((b) => ({ id: b.id, pos: b.pos, reflected: b.reflected })),
      enemies: g.enemies.map((r) => ({ id: r.id, pos: r.pos, yaw: r.yaw, alive: r.alive, deadT: r.deadT })),
      boss: g.boss && {
        mode: g.boss.mode,
        pos: g.boss.pos,
        hp: g.boss.hp,
        maxHp: g.boss.maxHp,
        balance: g.boss.balance,
        maxBalance: g.boss.maxBalance,
        phase: g.boss.phase,
        flash: g.boss.flash,
        t: g.boss.t,
        diveTo: g.boss.diveTo,
      },
      projectiles: g.projectiles.map((p) => ({
        id: p.id,
        pos: p.pos,
        hero: p.hero,
        from: pos,
        stuck: p.phase === "stuck",
      })),
      myName: null,
      team: [{ name: null, hero: h.hero, me: true, stats: { ...h.stats } }],
      crystals: h.crystals,
      guard: h.guard,
      taken: (id) => g.crystals.find((c) => c.id === id)?.taken ?? false,
      scattered: g.scattered.map((c) => ({ id: c.id, pos: c.pos, fading: c.age > tuning.scatter.life - 1 })),
      checkpoint: g.checkpoint,
      time: g.time,
      finished: g.finished,
      round: 0,
      others: [],
      status: null,
    };
  }
}

/** How far behind real time other heroes are drawn, ms (ADR-0003: ~2 patches). */
const INTERP_DELAY_MS = 100;

/**
 * Online: the server decides everything. Own hero is predicted locally and reconciled with
 * every snapshot; other heroes are interpolated between snapshots.
 */
export class NetSession implements Session {
  /** Our own hero's physics body, made once the server says which hero we are. */
  private body: { id: number; hero: HeroId } | null = null;
  private pred: MoverState | null = null;
  private prev: MoverState | null = null;
  private seq = 0;
  private history = new InputHistory();
  private smoother = new CorrectionSmoother();
  private buffers = new Map<string, SampleBuffer>();
  private snap: Snapshot | null = null;
  /** Own swing shown at once (the server confirms hits): cooldown and time since the swing. */
  private swingCd = 0;
  private swingT = 99;
  private aim = { x: 0, z: 1 };
  private projBuffers = new Map<number, SampleBuffer>();
  private boltBuffers = new Map<number, SampleBuffer>();
  private enemyBuffers = new Map<number, SampleBuffer>();
  private bossBuffer = new SampleBuffer();

  constructor(
    private world: PhysicsWorld,
    private net: Net,
    private arena: Arena | null = null,
  ) {}

  restart() {
    this.net.restart();
  }

  setPaused(on: boolean) {
    this.net.pause(on);
  }

  private bodyFor(hero: HeroId): number {
    if (this.body?.hero !== hero) {
      if (this.body) this.world.removeCharacter(this.body.id);
      this.body = { id: this.world.addCharacter({ x: 0, y: -100, z: 0 }, heroTuning(hero).capsule), hero };
    }
    return this.body.id;
  }

  private mine() {
    return this.snap?.players.get(this.net.sessionId) ?? null;
  }

  tick(input: InputFrame) {
    this.seq++;
    this.history.push({ seq: this.seq, input });
    this.net.send(this.seq, input);
    const me = this.mine();
    this.swingCd = Math.max(0, this.swingCd - SIM_DT);
    this.swingT = Math.min(99, this.swingT + SIM_DT);
    if (me && me.downed <= 0) {
      if (input.aimX !== 0 || input.aimZ !== 0) this.aim = { x: input.aimX, z: input.aimZ };
      if (input.attack && this.swingCd <= 0) {
        this.swingCd = heroes[me.hero].weapon.melee.cooldown;
        this.swingT = 0;
      }
    }
    if (!this.pred || !this.snap || !me || me.downed > 0) return;
    const t = heroTuning(me.hero);
    this.prev = this.pred;
    this.pred = stepMover(
      this.world,
      this.bodyFor(me.hero),
      this.pred,
      input,
      SIM_DT,
      centerAt(this.snap.checkpoint, t),
      t,
    );
  }

  private receive(s: Snapshot) {
    this.snap = s;
    const now = performance.now();
    for (const [id, p] of s.players) {
      if (id === this.net.sessionId) continue;
      let b = this.buffers.get(id);
      if (!b) {
        b = new SampleBuffer();
        this.buffers.set(id, b);
      }
      b.push({ t: now, pos: p.mover.pos });
    }
    for (const id of this.buffers.keys()) if (!s.players.has(id)) this.buffers.delete(id);
    for (const p of s.projectiles) {
      let b = this.projBuffers.get(p.id);
      if (!b) {
        b = new SampleBuffer();
        this.projBuffers.set(p.id, b);
      }
      b.push({ t: now, pos: p.pos });
    }
    const flying = new Set(s.projectiles.map((p) => p.id));
    for (const id of this.projBuffers.keys()) if (!flying.has(id)) this.projBuffers.delete(id);
    // Crates broken / gates opened on the server stop blocking our predicted movement too.
    s.props.forEach((p, i) => {
      if (p.broken && this.world.hasProp(i)) this.world.removeProp(i);
    });
    // Erl's stuck spears are platforms in our prediction world too.
    const spears = new Set<number>();
    for (const p of s.projectiles) {
      if (p.hero !== "erl" || p.phase !== "stuck") continue;
      spears.add(p.id);
      if (!this.world.hasBox(p.id)) {
        const b = spearBox(p.pos, p.yaw);
        this.world.addBox(p.id, b.center, b.size, b.yaw);
      }
    }
    // The arena gate shuts our predicted way out too while the boss fight is on.
    const gate = this.arena?.gate;
    if (gate && s.boss && bossFighting(s.boss.mode)) {
      spears.add(ARENA_GATE_KEY);
      if (!this.world.hasBox(ARENA_GATE_KEY))
        this.world.addBox(ARENA_GATE_KEY, gate.pos, gate.size, gate.yaw ?? 0);
    }
    for (const key of this.world.boxKeys()) if (!spears.has(key)) this.world.removeBox(key);
    for (const b of s.bolts) {
      let buf = this.boltBuffers.get(b.id);
      if (!buf) {
        buf = new SampleBuffer();
        this.boltBuffers.set(b.id, buf);
      }
      buf.push({ t: now, pos: b.pos });
    }
    const live = new Set(s.bolts.map((b) => b.id));
    for (const id of this.boltBuffers.keys()) if (!live.has(id)) this.boltBuffers.delete(id);
    for (const e of s.enemies) {
      let buf = this.enemyBuffers.get(e.id);
      if (!buf) {
        buf = new SampleBuffer();
        this.enemyBuffers.set(e.id, buf);
      }
      buf.push({ t: now, pos: e.pos });
    }
    const enemyIds = new Set(s.enemies.map((e) => e.id));
    for (const id of this.enemyBuffers.keys()) if (!enemyIds.has(id)) this.enemyBuffers.delete(id);
    if (s.boss) this.bossBuffer.push({ t: now, pos: s.boss.pos });

    const me = s.players.get(this.net.sessionId);
    if (!me) return;
    this.history.ack(me.lastSeq);
    if (me.downed > 0) {
      // Lying on the ground: nothing to predict, just show what the server says.
      this.pred = me.mover;
      this.prev = me.mover;
      this.smoother.offset = { x: 0, y: 0, z: 0 };
      return;
    }
    const t = heroTuning(me.hero);
    const corrected = replayMover(
      this.world,
      this.bodyFor(me.hero),
      me.mover,
      this.history.pending(),
      SIM_DT,
      centerAt(s.checkpoint, t),
      t,
    );
    if (this.pred && this.prev) {
      // Keep the picture continuous: the jump becomes an offset that fades out.
      this.smoother.correct(this.pred.pos, corrected.pos);
      const d = {
        x: corrected.pos.x - this.pred.pos.x,
        y: corrected.pos.y - this.pred.pos.y,
        z: corrected.pos.z - this.pred.pos.z,
      };
      this.prev = {
        ...this.prev,
        pos: { x: this.prev.pos.x + d.x, y: this.prev.pos.y + d.y, z: this.prev.pos.z + d.z },
      };
    } else {
      this.prev = corrected;
    }
    this.pred = corrected;
  }

  frame(alpha: number, dt: number): Frame {
    for (const s of this.net.takeSnapshots()) this.receive(s);
    this.smoother.decay(dt);

    const s = this.snap;
    const me = this.mine();
    const pred = this.pred;
    const pos = pred && this.prev ? lerp(this.prev.pos, pred.pos, alpha) : { x: 0, y: -100, z: 0 };
    const o = this.smoother.offset;
    const renderTime = performance.now() - INTERP_DELAY_MS;

    const others: Frame["others"] = [];
    if (s) {
      for (const [id, p] of s.players) {
        if (id === this.net.sessionId) continue;
        const at = this.buffers.get(id)?.sample(renderTime) ?? p.mover.pos;
        others.push({
          id,
          name: p.name,
          hero: p.hero,
          connected: p.connected,
          paused: p.paused,
          look: {
            ...p.mover,
            pos: at,
            downed: p.downed,
            invuln: p.invuln,
            aim: p.aim,
            attackT: p.attackT,
            weaponOut: (s.projectiles ?? []).some((pr) => pr.owner === id),
          },
        });
      }
    }

    return {
      myHero: me?.hero ?? null,
      me: {
        pos: { x: pos.x + o.x, y: pos.y + o.y, z: pos.z + o.z },
        spinCharge: pred?.spinCharge ?? -1,
        rolling: pred?.rolling ?? false,
        pounding: pred?.pounding ?? false,
        dash: pred?.dash ?? 0,
        aim: this.aim,
        attackT: this.swingT,
        weaponOut: (s?.projectiles ?? []).some((p) => p.owner === this.net.sessionId),
        downed: me?.downed ?? 0,
        invuln: me?.invuln ?? 0,
      },
      myId: this.net.sessionId,
      myName: me?.name ?? null,
      team: [...(s?.players ?? new Map()).entries()].map(([id, p]) => ({
        name: p.name,
        hero: p.hero,
        me: id === this.net.sessionId,
        stats: p.stats,
      })),
      crystals: me?.crystals ?? 0,
      guard: me?.guard ?? 0,
      taken: (id) => s?.taken[id] ?? false,
      scattered: (s?.scattered ?? []).map((c) => ({ ...c, fading: false })),
      checkpoint: s?.checkpoint ?? { x: 0, y: 0, z: 0 },
      time: s?.time ?? 0,
      finished: s?.finished ?? null,
      round: s?.round ?? 0,
      others,
      props: s?.props ?? [],
      spirits: s?.spirits ?? [],
      enemies: (s?.enemies ?? []).map((e) => ({
        ...e,
        pos: e.alive ? (this.enemyBuffers.get(e.id)?.sample(renderTime) ?? e.pos) : e.pos,
      })),
      boss: s?.boss ? { ...s.boss, pos: this.bossBuffer.sample(renderTime) ?? s.boss.pos } : null,
      bolts: (s?.bolts ?? []).map((b) => ({
        id: b.id,
        pos: this.boltBuffers.get(b.id)?.sample(renderTime) ?? b.pos,
        reflected: b.reflected,
      })),
      projectiles: (s?.projectiles ?? []).map((p) => {
        const owner =
          p.owner === this.net.sessionId ? { x: pos.x + o.x, y: pos.y + o.y, z: pos.z + o.z } : null;
        const from = owner ?? others.find((x) => x.id === p.owner)?.look.pos ?? null;
        return {
          id: p.id,
          pos: this.projBuffers.get(p.id)?.sample(renderTime) ?? p.pos,
          hero: p.hero,
          from,
          stuck: p.phase === "stuck",
        };
      }),
      status: s ? tr.online(s.players.size, this.net.roomId, Math.round(this.net.pingMs())) : null,
    };
  }
}
