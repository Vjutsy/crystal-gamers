import type { Arena } from "../level/types.ts";
import type { Vec3 } from "../math.ts";
import { createRng } from "../rng.ts";
import { tuning } from "../tuning.ts";
import type { Bolt, Target } from "./combat.ts";

/**
 * The Raven Sorcerer (SPEC-0004): circles over the arena, out of reach of swings.
 * In the air it casts slow orbs, calls in runners and dives at a marked spot.
 * Thrown weapons and reflected orbs knock its balance down (Emi's whip drags it down at once);
 * at zero balance it falls, and only then, for a few seconds, does its health go down.
 */
export type BossMode = "waiting" | "air" | "diving" | "falling" | "ground" | "rising" | "dead";

export interface BossState {
  mode: BossMode;
  /** Body centre. */
  pos: Vec3;
  /** Seconds in the current mode. */
  t: number;
  hp: number;
  maxHp: number;
  balance: number;
  maxBalance: number;
  /** 1–3, by health left: later phases act more often and call more runners. */
  phase: number;
  /** Heroes in the arena when the fight began (sets health, balance and runner counts). */
  players: number;
  /** Angle around the arena centre while circling, radians. */
  angle: number;
  /** Seconds until the next action in the air. */
  cooldown: number;
  /** Actions taken so far: seeds the choice of the next one (deterministic). */
  actions: number;
  /** Dive: where it is going to land (shown as a shadow while winding up), or null. */
  diveTo: Vec3 | null;
  /** Where the dive started (it rises back from the landing spot). */
  from: Vec3;
  /** Seconds left of the hit flash. */
  flash: number;
}

export type BossEvent =
  | { type: "bossStart"; players: number }
  | { type: "bossHit"; hp: number; by: string }
  | { type: "bossStagger" }
  | { type: "bossCast"; at: string }
  | { type: "bossDive"; at: Vec3 }
  | { type: "bossSummon"; count: number }
  | { type: "bossDefeated" }
  | { type: "bossReset" };

/** The fight is on (the gate is shut) in these modes. */
export function bossFighting(mode: BossMode): boolean {
  return mode !== "waiting" && mode !== "dead";
}

/** Weapon target key of the boss (runner ids start at 1). */
export const BOSS_KEY = 0;
/** Key of the arena gate box in the physics world. */
export const ARENA_GATE_KEY = -1;
const SEED = 0x5eed;

/** What the boss needs to know about a hero. */
export interface BossHero {
  id: string;
  hero: string;
  /** Body centre. */
  center: Vec3;
  feet: Vec3;
  downed: boolean;
}

/** The game world as the boss sees it. */
export interface BossWorld {
  arena: Arena;
  heroes: BossHero[];
  bolts: Bolt[];
  nextId(): number;
  /** Calls in a runner standing at `feet`. */
  summon(feet: Vec3): void;
  /** Living runners the boss called in. */
  summoned(): number;
  hurt(id: string, push: { x: number; z: number }): void;
  /** Closes (true) or opens the arena gate. */
  gate(closed: boolean): void;
  events: { push(...e: BossEvent[]): unknown };
}

export function createBoss(arena: Arena): BossState {
  const k = tuning.boss;
  return {
    mode: "waiting",
    pos: { x: arena.center.x, y: arena.center.y + k.airHeight, z: arena.center.z },
    t: 0,
    hp: k.baseHp,
    maxHp: k.baseHp,
    balance: k.baseBalance,
    maxBalance: k.baseBalance,
    phase: 1,
    players: 1,
    angle: 0,
    cooldown: 0,
    actions: 0,
    diveTo: null,
    from: { x: arena.center.x, y: arena.center.y + k.airHeight, z: arena.center.z },
    flash: 0,
  };
}

/** The boss as a weapon target, while the fight is on. */
export function bossTarget(b: BossState): Target | null {
  if (b.mode === "waiting" || b.mode === "dead") return null;
  const k = tuning.boss;
  return { key: BOSS_KEY, pos: b.pos, radius: k.radius, halfHeight: k.halfHeight };
}

function inArena(p: Vec3, a: Arena): boolean {
  return Math.hypot(p.x - a.center.x, p.z - a.center.z) < a.radius;
}

function orbitPoint(b: BossState, a: Arena): Vec3 {
  const k = tuning.boss;
  const r = a.radius * k.orbitRadius;
  return {
    x: a.center.x + Math.sin(b.angle) * r,
    y: a.center.y + k.airHeight,
    z: a.center.z + Math.cos(b.angle) * r,
  };
}

function lerp(a: Vec3, b: Vec3, k: number): Vec3 {
  const s = Math.max(0, Math.min(1, k));
  return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, z: a.z + (b.z - a.z) * s };
}

function setMode(b: BossState, mode: BossMode) {
  b.mode = mode;
  b.t = 0;
}

function phaseOf(b: BossState): number {
  return b.hp > (b.maxHp * 2) / 3 ? 1 : b.hp > b.maxHp / 3 ? 2 : 3;
}

/** A weapon hit the boss. Swings don't reach it in the air. */
export function hitBoss(
  b: BossState,
  hit: { by: string; hero: string; power: number; via: "melee" | "thrown" | "orb" | "pound" },
  events: { push(...e: BossEvent[]): unknown },
) {
  const k = tuning.boss;
  if (b.mode === "air" || b.mode === "diving" || b.mode === "rising") {
    if (hit.via === "melee" || hit.via === "pound") return;
    // Emi's whip drags it down at once; anything else chips the balance.
    b.balance = hit.hero === "emi" && hit.via === "thrown" ? 0 : b.balance - hit.power;
    b.flash = k.flash;
    if (b.balance <= 0) {
      b.balance = 0;
      b.from = { ...b.pos };
      b.diveTo = null;
      setMode(b, "falling");
      events.push({ type: "bossStagger" });
    }
  } else if (b.mode === "ground" || b.mode === "falling") {
    b.hp = Math.max(0, b.hp - (hit.via === "pound" ? k.poundDamage : hit.power));
    b.flash = k.flash;
    events.push({ type: "bossHit", hp: b.hp, by: hit.by });
  }
}

/** Back to the start: full health, waiting for the heroes to come in again. */
export function resetBoss(b: BossState, w: Pick<BossWorld, "arena" | "gate" | "events">) {
  Object.assign(b, createBoss(w.arena));
  w.gate(false);
  w.events.push({ type: "bossReset" });
}

export function stepBoss(b: BossState, w: BossWorld, dt: number) {
  const k = tuning.boss;
  const a = w.arena;
  b.t += dt;
  b.flash = Math.max(0, b.flash - dt);
  const standing = w.heroes.filter((h) => !h.downed);

  if (b.mode === "waiting") {
    // Starts once every standing hero is inside.
    if (standing.length > 0 && standing.every((h) => inArena(h.feet, a))) {
      const n = Math.min(4, standing.length);
      b.players = n;
      b.maxHp = Math.round(k.baseHp * (k.hpScale[n - 1] ?? 1));
      b.hp = b.maxHp;
      b.maxBalance = k.baseBalance + k.balancePerPlayer * (n - 1);
      b.balance = b.maxBalance;
      b.cooldown = k.firstAction;
      setMode(b, "air");
      w.gate(true);
      w.events.push({ type: "bossStart", players: n });
    }
    return;
  }
  if (b.mode === "dead") return;

  // Reflected orbs home in on it (otherwise they could hardly reach it up there).
  w.bolts = w.bolts.filter((o) => {
    if (!o.reflected || !inArena(o.pos, a)) return true;
    const dx = b.pos.x - o.pos.x;
    const dz = b.pos.z - o.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < k.radius + tuning.keys.boltRadius && Math.abs(o.pos.y - b.pos.y) < k.halfHeight + 1) {
      hitBoss(b, { by: "", hero: "nevetes", power: k.reflectedPower, via: "orb" }, w.events);
      return false;
    }
    const speed = Math.hypot(o.vel.x, o.vel.z);
    o.vel = { x: (dx / d) * speed, y: 0, z: (dz / d) * speed };
    return true;
  });

  b.phase = phaseOf(b);
  switch (b.mode) {
    case "air": {
      b.angle += k.orbitSpeed * dt;
      b.pos = lerp(b.pos, orbitPoint(b, a), Math.min(1, dt * 3));
      if (b.diveTo) {
        // Winding up a dive: the shadow is on the ground, then it drops.
        if (b.t >= k.diveWindup) {
          b.from = { ...b.pos };
          setMode(b, "diving");
        }
        break;
      }
      b.cooldown -= dt;
      if (b.cooldown <= 0 && standing.length > 0) act(b, w, standing);
      break;
    }
    case "diving": {
      const to = b.diveTo ?? b.pos;
      b.pos = lerp(b.from, { x: to.x, y: to.y + k.halfHeight, z: to.z }, b.t / k.diveTime);
      if (b.t >= k.diveTime) {
        for (const h of standing) {
          const dx = h.feet.x - to.x;
          const dz = h.feet.z - to.z;
          const d = Math.hypot(dx, dz);
          if (d < k.diveRadius && Math.abs(h.feet.y - to.y) < 1.5)
            w.hurt(h.id, { x: dx / (d || 1), z: dz / (d || 1) });
        }
        b.diveTo = null;
        b.from = { ...b.pos };
        setMode(b, "rising");
      }
      break;
    }
    case "falling": {
      const ground = { x: b.from.x, y: a.center.y + k.halfHeight, z: b.from.z };
      b.pos = lerp(b.from, ground, b.t / k.fallTime);
      if (b.t >= k.fallTime) setMode(b, "ground");
      break;
    }
    case "ground": {
      if (b.hp <= 0) {
        setMode(b, "dead");
        w.gate(false);
        w.events.push({ type: "bossDefeated" });
        break;
      }
      if (b.t >= k.groundTime) {
        b.from = { ...b.pos };
        setMode(b, "rising");
      }
      break;
    }
    case "rising": {
      b.pos = lerp(b.from, orbitPoint(b, a), b.t / k.riseTime);
      if (b.t >= k.riseTime) {
        if (b.balance <= 0) b.balance = b.maxBalance;
        b.cooldown = k.actionEvery[b.phase - 1] ?? 1;
        setMode(b, "air");
      }
      break;
    }
  }
}

/** Picks and starts the next air action. */
function act(b: BossState, w: BossWorld, standing: BossHero[]) {
  const k = tuning.boss;
  const rng = createRng(SEED + b.actions * 7919);
  b.actions += 1;
  b.cooldown = k.actionEvery[b.phase - 1] ?? 1;
  const target = standing[Math.floor(rng() * standing.length)] ?? standing[0];
  if (!target) return;
  const room = k.summonCap - w.summoned();
  const roll = rng();
  if (roll < k.summonChance && room > 0) {
    const count = Math.min(room, k.summonBase + (b.players - 1) + (b.phase - 1));
    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2;
      const r = w.arena.radius * 0.85;
      w.summon({
        x: w.arena.center.x + Math.sin(ang) * r,
        y: w.arena.center.y,
        z: w.arena.center.z + Math.cos(ang) * r,
      });
    }
    w.events.push({ type: "bossSummon", count });
  } else if (roll < k.summonChance + k.diveChance) {
    b.diveTo = { ...target.feet };
    b.t = 0;
    w.events.push({ type: "bossDive", at: b.diveTo });
  } else {
    // An orb, thrown down to the target's height, flies at it slowly (Nevetes can bat it back).
    const dx = target.center.x - b.pos.x;
    const dz = target.center.z - b.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    w.bolts.push({
      id: w.nextId(),
      pos: { x: b.pos.x, y: target.center.y, z: b.pos.z },
      vel: { x: (dx / d) * k.orbSpeed, y: 0, z: (dz / d) * k.orbSpeed },
      age: 0,
      reflected: false,
    });
    w.events.push({ type: "bossCast", at: target.id });
  }
}
