import type { Crystal } from "../crystals.ts";
import { HERO_IDS, type HeroId, heroTuning, standHeight } from "../heroes.ts";
import { type InputFrame, NO_INPUT } from "../input.ts";
import type { Arena, Checkpoint, Level, Spikes } from "../level/types.ts";
import type { Vec3 } from "../math.ts";
import { createMover, type MoverState, stepMover } from "../movement/mover.ts";
import type { PhysicsWorld } from "../physics/world.ts";
import { type Tuning, tuning } from "../tuning.ts";
import {
  ARENA_GATE_KEY,
  BOSS_KEY,
  type BossEvent,
  type BossState,
  type BossWorld,
  bossTarget,
  createBoss,
  hitBoss,
  resetBoss,
  stepBoss,
} from "./boss.ts";
import {
  type Bolt,
  breakCratesNear,
  type CombatEvent,
  createProps,
  createWeaponState,
  type Fighter,
  type Projectile,
  type PropState,
  pressPlates,
  stepCombat,
  type Target,
  type WeaponState,
} from "./combat.ts";
import {
  createRunners,
  type EnemyEvent,
  killRunner,
  type Prey,
  type RunnerState,
  runnerCenter,
  runnerTargets,
  spawnRunner,
  stepRunners,
} from "./enemies.ts";
import { createSpirits, type SpiritEvent, type SpiritState, stepSpirits } from "./spirits.ts";

/** One player's hero: movement plus everything the game rules track about it. */
export interface HeroState {
  /** Which of the four heroes this is (body, movement, weapon). */
  hero: HeroId;
  /** Physics body id in the PhysicsWorld. */
  body: number;
  mover: MoverState;
  crystals: number;
  /** Seconds of invulnerability left after a hit. */
  invuln: number;
  /**
   * Guard (balance pass, 2026-12-01): with no crystals, a hit uses up the guard instead of
   * downing the hero. Seconds until it is back; 0 = it is up.
   */
  guard: number;
  /**
   * > 0 while lying down after a hit with no crystals (0 = standing).
   * Counts down; in co-op it stops at a tiny value until a teammate revives the hero
   * or the whole team is down.
   */
  downed: number;
  /** Interact button state on the previous tick, to detect new presses. */
  interactHeld: boolean;
  /** Melee cooldown, aim and throw button state (SPEC-0003). */
  weapon: WeaponState;
  /** Running totals for the results screen (SPEC-0008). */
  stats: HeroStats;
}

/** What a hero went through on the level (SPEC-0008). */
export interface HeroStats {
  /** Falls into the sea or a pit. */
  falls: number;
  /** Times knocked out (down, waiting for a friend). */
  knockouts: number;
  /** Friends this hero got back up. */
  revives: number;
}

/** A crystal thrown out by a hit: flies, bounces, can be caught again, then vanishes. */
export interface Scattered {
  id: number;
  pos: Vec3;
  vel: Vec3;
  age: number;
}

export interface GameState {
  heroes: Record<string, HeroState>;
  crystals: Crystal[];
  scattered: Scattered[];
  nextScatterId: number;
  /** Level start, at feet level (heroes differ in height, so points are kept at the feet). */
  spawn: Vec3;
  /** Shared respawn point of the whole team (last checkpoint anyone touched), at feet level. */
  checkpoint: Vec3;
  /** Seconds of play since the level started. */
  time: number;
  /** When the level was finished (the boss beaten), in `time` seconds; null while playing. */
  finished: number | null;
  /** Dummies and crates, by index in the level's `props`. */
  props: PropState[];
  /** Thrown weapons in flight (or stuck). */
  projectiles: Projectile[];
  /** Totem shots. */
  bolts: Bolt[];
  nextProjectileId: number;
  /** Weapon targets of this tick (rebuilt from the enemies every tick). */
  targets?: Target[];
  /** Runners (SPEC-0004). */
  enemies: RunnerState[];
  nextEnemyId: number;
  /** Feet spots of the level's enemies (where they come back). */
  enemySpawns: Vec3[];
  /** The Raven Sorcerer and its arena, if the level has them. */
  boss: BossState | null;
  arena: Arena | null;
  /** Spirits (SPEC-0007): in cages and runners, loose, following heroes or brought in. */
  spirits: SpiritState[];
}

export type GameEvent =
  | { type: "pickup"; hero: string }
  | { type: "hit"; hero: string; lost: number }
  /** A hit with no crystals, taken by the guard. */
  | { type: "guard"; hero: string }
  | { type: "downed"; hero: string }
  | { type: "respawn"; hero: string }
  | { type: "revive"; hero: string; by: string }
  | { type: "pulled"; hero: string }
  | { type: "checkpoint"; hero: string }
  | { type: "pound"; hero: string }
  | { type: "stomp"; hero: string }
  /** The boss is beaten: the level is done (SPEC-0005). */
  | { type: "levelComplete"; time: number }
  | CombatEvent
  | EnemyEvent
  | BossEvent
  | SpiritEvent;

/**
 * A hazard touched the hero: crystals fly out and the hero is knocked back along `push`,
 * or, with no crystals left, the guard takes the hit (same knockback); with neither, the hero
 * goes down. Shared by spikes, totem bolts, runners and the boss.
 */
export function hurtHero(
  game: GameState,
  id: string,
  h: HeroState,
  t: Tuning,
  push: { x: number; z: number },
  events: GameEvent[],
) {
  if (h.invuln > 0 || h.downed > 0) return;
  if (h.crystals > 0 || h.guard === 0) {
    if (h.crystals > 0) {
      events.push({ type: "hit", hero: id, lost: h.crystals });
      scatter(game, h.mover.pos, h.crystals);
      h.crystals = 0;
    } else {
      events.push({ type: "guard", hero: id });
    }
    // Any hit restarts the guard's clock: it comes back only after a calm spell.
    h.guard = t.hazards.guardRecharge;
    h.invuln = t.hazards.invulnTime;
    h.mover = {
      ...h.mover,
      vel: { x: push.x * t.hazards.knockback, y: t.hazards.knockbackUp, z: push.z * t.hazards.knockback },
      grounded: false,
      rolling: false,
      spinCharge: -1,
      jumpCuttable: false,
    };
  } else {
    h.downed = t.hazards.downedTime;
    h.mover = { ...h.mover, vel: { x: 0, y: 0, z: 0 }, rolling: false, spinCharge: -1 };
    h.stats.knockouts += 1;
    events.push({ type: "downed", hero: id });
  }
}

/** Capsule centre for a hero standing with its feet at `feet`. */
export function centerAt(feet: Vec3, t: Tuning): Vec3 {
  return { x: feet.x, y: feet.y + standHeight(t), z: feet.z };
}

/** Default hero for a slot when none was chosen (tests, solo). */
export function heroForSlot(slot: number): HeroId {
  return HERO_IDS[slot % HERO_IDS.length] ?? "rubfir";
}

export function createGame(
  world: PhysicsWorld,
  level: Level,
  playerIds: string[],
  heroIds: HeroId[] = [],
): GameState {
  // Level spawns are authored for the default capsule; keep the feet point.
  const spawnFeet = { ...level.spawn, y: level.spawn.y - standHeight(tuning) };
  const game: GameState = {
    heroes: {},
    crystals: (level.crystals ?? []).map((pos, id) => ({ id, pos: { ...pos }, taken: false })),
    scattered: [],
    nextScatterId: 1,
    spawn: spawnFeet,
    checkpoint: { ...spawnFeet },
    time: 0,
    finished: null,
    props: createProps(level),
    projectiles: [],
    nextProjectileId: 1,
    bolts: [],
    ...(() => {
      const { runners, nextId } = createRunners(level);
      return { enemies: runners, nextEnemyId: nextId };
    })(),
    enemySpawns: (level.enemies ?? []).map((e) => ({ ...e.pos })),
    boss: level.arena ? createBoss(level.arena) : null,
    arena: level.arena ?? null,
    spirits: [],
  };
  game.spirits = createSpirits(level, game.props);
  playerIds.forEach((id, i) => {
    addHero(world, game, id, i, heroIds[i] ?? heroForSlot(i));
  });
  return game;
}

/** Adds a hero next to the level start (players spread 1.5 m apart). */
export function addHero(
  world: PhysicsWorld,
  game: GameState,
  id: string,
  slot = 0,
  heroId: HeroId = heroForSlot(slot),
): HeroState {
  const t = heroTuning(heroId);
  const spawn = centerAt({ ...game.spawn, x: game.spawn.x + slot * 1.5 }, t);
  const hero: HeroState = {
    hero: heroId,
    body: world.addCharacter(spawn, t.capsule),
    mover: createMover(spawn),
    crystals: 0,
    invuln: 0,
    guard: 0,
    downed: 0,
    interactHeld: false,
    weapon: createWeaponState(),
    stats: { falls: 0, knockouts: 0, revives: 0 },
  };
  game.heroes[id] = hero;
  return hero;
}

export function removeHero(world: PhysicsWorld, game: GameState, id: string) {
  const hero = game.heroes[id];
  if (hero) world.removeCharacter(hero.body);
  delete game.heroes[id];
}

function feet(pos: Vec3, t: Tuning): Vec3 {
  return { x: pos.x, y: pos.y - standHeight(t), z: pos.z };
}

function onSpikes(f: Vec3, s: Spikes): boolean {
  if (f.y < s.pos.y - 0.2 || f.y > s.pos.y + 0.4) return false;
  const yaw = (s.yaw * Math.PI) / 180;
  const ax = Math.sin(yaw);
  const az = Math.cos(yaw);
  const dx = f.x - s.pos.x;
  const dz = f.z - s.pos.z;
  return Math.abs(dx * ax + dz * az) <= s.length / 2 && Math.abs(dx * az - dz * ax) <= s.width / 2;
}

function atCheckpoint(f: Vec3, c: Checkpoint): boolean {
  const dx = f.x - c.pos.x;
  const dz = f.z - c.pos.z;
  return dx * dx + dz * dz <= 1.2 * 1.2 && f.y > c.pos.y - 0.5 && f.y < c.pos.y + 2;
}

function near(a: Vec3, b: Vec3, r: number): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz <= r * r;
}

/** Throws `count` crystals out of `from`, evenly around a circle (deterministic, no randomness). */
function scatter(game: GameState, from: Vec3, count: number) {
  const n = Math.min(count, tuning.scatter.max);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.3;
    game.scattered.push({
      id: game.nextScatterId++,
      pos: { x: from.x, y: from.y + 0.2, z: from.z },
      vel: {
        x: Math.sin(a) * tuning.scatter.speed,
        y: tuning.scatter.up,
        z: Math.cos(a) * tuning.scatter.speed,
      },
      age: 0,
    });
  }
}

/** Timer floor that marks "down and waiting" (strictly positive, so `downed > 0` still means down). */
const DOWN_FLOOR = 1e-6;

/** Spreads heroes 1.2 m apart along X around a point, so they don't stand inside each other. */
function slotNear(p: Vec3, slot: number): Vec3 {
  return { x: p.x + slot * 1.2, y: p.y, z: p.z };
}

/** After a checkpoint is activated: teammates far behind (and standing) are moved to it. */
function pullStragglers(game: GameState, activator: string, events: GameEvent[]) {
  let slot = 1;
  for (const id of Object.keys(game.heroes).sort()) {
    const h = game.heroes[id];
    if (!h || id === activator || h.downed > 0) continue;
    if (!near(h.mover.pos, game.checkpoint, tuning.coop.pullDistance)) {
      h.mover = createMover(centerAt(slotNear(game.checkpoint, slot++), heroTuning(h.hero)));
      events.push({ type: "pulled", hero: id });
    }
  }
}

/**
 * Advances the whole game by one tick: every hero (in id order, for determinism),
 * then the thrown crystals. Mutates `game` and returns what happened.
 */
export function stepGame(
  world: PhysicsWorld,
  game: GameState,
  inputs: Record<string, InputFrame | undefined>,
  dt: number,
): GameEvent[] {
  const events: GameEvent[] = [];
  game.time += dt;
  for (const id of Object.keys(game.heroes).sort()) {
    const h = game.heroes[id];
    if (!h) continue;
    const t = heroTuning(h.hero);

    if (h.downed > 0) {
      // Lies still; the timer only matters when the whole team is down (see below).
      h.downed = Math.max(DOWN_FLOOR, h.downed - dt);
      h.interactHeld = inputs[id]?.interact ?? false;
      continue;
    }

    h.invuln = Math.max(0, h.invuln - dt);
    h.guard = Math.max(0, h.guard - dt);
    const input = inputs[id];
    // Emi's ramming spin: crates in her way break before they can stop her.
    if (t.tricks.kind === "ramSpin" && h.mover.rolling) {
      const speed = Math.hypot(h.mover.vel.x, h.mover.vel.z);
      const ahead = speed * dt + 0.3;
      const at = {
        x: h.mover.pos.x + (h.mover.vel.x / Math.max(speed, 1e-6)) * ahead,
        y: feet(h.mover.pos, t).y,
        z: h.mover.pos.z + (h.mover.vel.z / Math.max(speed, 1e-6)) * ahead,
      };
      events.push(...breakCratesNear(world, game.props, at, t.capsule.radius, id));
    }
    const before = h.mover;
    h.mover = stepMover(world, h.body, h.mover, input ?? NO_MOVE, dt, centerAt(game.checkpoint, t), t);
    if (before.pos.y < t.world.killY + 5 && h.mover.pos.y > before.pos.y + 5) {
      h.stats.falls += 1;
      events.push({ type: "respawn", hero: id });
    }
    const f = feet(h.mover.pos, t);

    // Rubfir's slam: teammates standing near the landing are thrown up.
    if (h.mover.pounded) {
      events.push({ type: "pound", hero: id });
      events.push(...breakCratesNear(world, game.props, f, t.tricks.poundRadius, id));
      events.push(...pressPlates(world, game.props, f, t.capsule.radius, id));
      for (const r of game.enemies) {
        if (r.alive && near(runnerCenter(r), f, t.tricks.poundRadius)) killRunner(r, id, events);
      }
      if (game.boss && near(game.boss.pos, f, t.tricks.poundRadius + tuning.boss.halfHeight)) {
        hitBoss(game.boss, { by: id, hero: h.hero, power: 0, via: "pound" }, events);
      }
      for (const otherId of Object.keys(game.heroes).sort()) {
        const o = game.heroes[otherId];
        if (!o || otherId === id || o.downed > 0 || !o.mover.grounded) continue;
        if (near(o.mover.pos, h.mover.pos, t.tricks.poundRadius)) {
          o.mover = {
            ...o.mover,
            vel: { ...o.mover.vel, y: t.tricks.poundBounce },
            grounded: false,
            coyote: 0,
          };
        }
      }
    }

    for (const o of world.objects) {
      if (o.kind === "checkpoint" && atCheckpoint(f, o)) {
        const cp = { x: o.pos.x, y: o.pos.y + 0.05, z: o.pos.z };
        const c = game.checkpoint;
        if (cp.x !== c.x || cp.y !== c.y || cp.z !== c.z) {
          game.checkpoint = cp;
          events.push({ type: "checkpoint", hero: id });
          pullStragglers(game, id, events);
        }
      }
    }

    // Revive: a new press of E next to a downed teammate gets it up beside the reviver
    // (the reviver stands on safe ground; the downed spot is often the hazard itself).
    const interactPressed = (input?.interact ?? false) && !h.interactHeld;
    h.interactHeld = input?.interact ?? false;
    if (interactPressed) {
      for (const otherId of Object.keys(game.heroes).sort()) {
        const o = game.heroes[otherId];
        if (!o || otherId === id || o.downed === 0) continue;
        if (near(o.mover.pos, h.mover.pos, t.coop.reviveRadius)) {
          o.downed = 0;
          o.guard = 0;
          o.invuln = t.coop.reviveInvuln;
          o.mover = { ...createMover(centerAt(f, heroTuning(o.hero))), facing: o.mover.facing };
          h.stats.revives += 1;
          events.push({ type: "revive", hero: otherId, by: id });
          break;
        }
      }
    }

    for (const c of game.crystals) {
      if (!c.taken && near(c.pos, h.mover.pos, t.scatter.pickupRadius)) {
        c.taken = true;
        h.crystals++;
        events.push({ type: "pickup", hero: id });
      }
    }
    game.scattered = game.scattered.filter((c) => {
      if (c.age >= t.scatter.pickupDelay && near(c.pos, h.mover.pos, t.scatter.pickupRadius)) {
        h.crystals++;
        events.push({ type: "pickup", hero: id });
        return false;
      }
      return true;
    });

    if (h.invuln === 0) {
      const spike = world.objects.find((o): o is Spikes => o.kind === "spikes" && onSpikes(f, o));
      if (spike) {
        // Knock back away from where the hero came from.
        const sp = Math.hypot(h.mover.vel.x, h.mover.vel.z);
        hurtHero(
          game,
          id,
          h,
          t,
          sp > 0.1 ? { x: -h.mover.vel.x / sp, z: -h.mover.vel.z / sp } : { x: 0, z: -1 },
          events,
        );
      }
    }
  }

  // Whole team down (or a solo hero down): once every timer has run out, all get up at the checkpoint.
  const ids = Object.keys(game.heroes).sort();
  const team = ids.map((id) => game.heroes[id]).filter((h): h is HeroState => h !== undefined);
  if (team.length > 0 && team.every((h) => h.downed > 0) && team.every((h) => h.downed <= DOWN_FLOOR)) {
    // A wipe in the boss fight starts it over.
    const b = game.boss;
    if (b && game.arena && b.mode !== "waiting" && b.mode !== "dead") {
      resetBoss(b, { arena: game.arena, gate: (c) => setGate(world, game, c), events });
      game.enemies = game.enemies.filter((r) => r.spawn !== null);
    }
    team.forEach((h, i) => {
      h.downed = 0;
      h.guard = 0;
      h.invuln = tuning.hazards.invulnTime;
      h.mover = createMover(centerAt(slotNear(game.checkpoint, i), heroTuning(h.hero)));
      events.push({ type: "respawn", hero: ids[i] ?? "" });
    });
  }

  // Runners move after the heroes, then touch them: a stomp from above or a spin dash
  // kills the runner, any other touch hurts the hero (like spikes).
  const prey: Prey[] = ids.flatMap((id) => {
    const h = game.heroes[id];
    return h ? [{ id, feet: feet(h.mover.pos, heroTuning(h.hero)), downed: h.downed > 0 }] : [];
  });
  game.enemies = stepRunners(world, game.enemies, prey, game.enemySpawns, dt, events);
  runnerContacts(game, events);

  // Weapons: swings, throws and flying weapons (after movement, so they start from where heroes are now).
  const fighters: Fighter[] = Object.keys(game.heroes)
    .sort()
    .flatMap((id) => {
      const h = game.heroes[id];
      if (!h) return [];
      return [
        {
          id,
          hero: h.hero,
          pos: h.mover.pos,
          facing: h.mover.facing,
          weapon: h.weapon,
          downed: h.downed > 0,
          t: heroTuning(h.hero),
        },
      ];
    });
  game.targets = runnerTargets(game.enemies);
  const bt = game.boss && bossTarget(game.boss);
  if (bt) game.targets.push(bt);
  const combat = stepCombat(world, game, fighters, inputs, dt);
  events.push(...combat);
  for (const e of combat) {
    if (e.type === "targetHit") {
      if (e.target === BOSS_KEY && game.boss) {
        const hero = game.heroes[e.by]?.hero ?? "";
        hitBoss(game.boss, { by: e.by, hero, power: e.power, via: e.via }, events);
      }
      // Any weapon hit drops a runner.
      const r = game.enemies.find((x) => x.id === e.target);
      if (r) killRunner(r, e.by, events);
    } else if (e.type === "boltHit") {
      const h = game.heroes[e.hero];
      if (h) hurtHero(game, e.hero, h, heroTuning(h.hero), e.dir, events);
    } else if (e.type === "whipPull") {
      // Emi's whip yanks a teammate towards her (with a hop so they clear small gaps).
      const h = game.heroes[e.hero];
      const by = game.heroes[e.by];
      if (h && by) {
        const dx = by.mover.pos.x - h.mover.pos.x;
        const dz = by.mover.pos.z - h.mover.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        const k = tuning.keys;
        h.mover = {
          ...h.mover,
          vel: { x: (dx / d) * k.pullSpeed, y: k.pullUp, z: (dz / d) * k.pullSpeed },
          grounded: false,
          coyote: 0,
          rolling: false,
        };
      }
    }
  }

  if (game.boss && game.arena) {
    stepBoss(game.boss, bossWorld(world, game, game.arena, events), dt);
    if (game.finished === null && game.boss.mode === "dead") {
      game.finished = game.time;
      events.push({ type: "levelComplete", time: game.time });
    }
  }

  // Thrown crystals: simple ballistic flight with bouncy landings.
  for (const c of game.scattered) {
    c.age += dt;
    c.vel.y -= tuning.air.gravity * dt;
    c.pos.x += c.vel.x * dt;
    c.pos.y += c.vel.y * dt;
    c.pos.z += c.vel.z * dt;
    if (c.vel.y < 0) {
      const ground = world.surfaceBelow({ x: c.pos.x, y: c.pos.y + 0.6, z: c.pos.z }, 1.2);
      if (ground !== null && c.pos.y - 0.3 < ground) {
        c.pos.y = ground + 0.3;
        c.vel.y = -c.vel.y * 0.45;
        c.vel.x *= 0.7;
        c.vel.z *= 0.7;
      }
    }
  }
  game.scattered = game.scattered.filter((c) => c.age < tuning.scatter.life);

  // Spirits last: they react to this tick's hits, broken cages and beaten runners.
  const spiritEvents: SpiritEvent[] = [];
  stepSpirits(
    world,
    game.spirits,
    game.props,
    game.enemies,
    Object.entries(game.heroes).map(([id, h]) => ({
      id,
      feet: feet(h.mover.pos, heroTuning(h.hero)),
      downed: h.downed > 0,
    })),
    events,
    dt,
    spiritEvents,
  );
  events.push(...spiritEvents);
  return events;
}

const NO_MOVE: InputFrame = { ...NO_INPUT };

/** Opens or shuts the arena gate. */
function setGate(world: PhysicsWorld, game: GameState, closed: boolean) {
  const g = game.arena?.gate;
  if (!g) return;
  if (closed) world.addBox(ARENA_GATE_KEY, g.pos, g.size, g.yaw ?? 0);
  else world.removeBox(ARENA_GATE_KEY);
}

/** The game as the boss sees it this tick. */
function bossWorld(world: PhysicsWorld, game: GameState, arena: Arena, events: GameEvent[]): BossWorld {
  const ids = Object.keys(game.heroes).sort();
  return {
    arena,
    heroes: ids.flatMap((id) => {
      const h = game.heroes[id];
      if (!h) return [];
      const f = feet(h.mover.pos, heroTuning(h.hero));
      return [{ id, hero: h.hero, center: h.mover.pos, feet: f, downed: h.downed > 0 }];
    }),
    get bolts() {
      return game.bolts;
    },
    set bolts(b) {
      game.bolts = b;
    },
    nextId: () => game.nextProjectileId++,
    summon: (at) => {
      // Called-in runners go straight for the nearest standing hero.
      let best = Number.POSITIVE_INFINITY;
      let chasing: string | null = null;
      for (const id of ids) {
        const h = game.heroes[id];
        if (!h || h.downed > 0) continue;
        const d = Math.hypot(h.mover.pos.x - at.x, h.mover.pos.z - at.z);
        if (d < best) {
          best = d;
          chasing = id;
        }
      }
      game.enemies.push({ ...spawnRunner(game.nextEnemyId++, null, at), chasing });
    },
    summoned: () => game.enemies.filter((r) => r.spawn === null && r.alive).length,
    hurt: (id, push) => {
      const h = game.heroes[id];
      if (h) hurtHero(game, id, h, heroTuning(h.hero), push, events);
    },
    gate: (closed) => setGate(world, game, closed),
    events,
  };
}

/** Runners touching heroes (heroes in id order, runners in id order). */
function runnerContacts(game: GameState, events: GameEvent[]) {
  const k = tuning.enemies.runner;
  for (const id of Object.keys(game.heroes).sort()) {
    const h = game.heroes[id];
    if (!h || h.downed > 0) continue;
    const t = heroTuning(h.hero);
    const f = feet(h.mover.pos, t);
    for (const r of game.enemies) {
      if (!r.alive) continue;
      const horiz = Math.hypot(f.x - r.pos.x, f.z - r.pos.z);
      if (horiz > t.capsule.radius + k.radius) continue;
      if (f.y > r.pos.y + k.height + 0.1 || f.y + 2 * standHeight(t) < r.pos.y) continue;
      if (h.mover.rolling) {
        killRunner(r, id, events);
      } else if (h.mover.vel.y < 0 && f.y > r.pos.y + k.height * 0.5) {
        // Landed on it from above: it's down, the hero bounces.
        killRunner(r, id, events);
        h.mover = { ...h.mover, vel: { ...h.mover.vel, y: k.stompBounce }, grounded: false, coyote: 0 };
        events.push({ type: "stomp", hero: id });
      } else if (h.invuln === 0) {
        const dx = f.x - r.pos.x;
        const dz = f.z - r.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        hurtHero(game, id, h, t, { x: dx / d, z: dz / d }, events);
      }
    }
  }
}
