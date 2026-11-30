import { type HeroId, heroes, type ThrowKind } from "../heroes.ts";
import type { InputFrame } from "../input.ts";
import type { Level, Prop } from "../level/types.ts";
import type { Vec3 } from "../math.ts";
import { type PhysicsWorld, PROP_SIZE } from "../physics/world.ts";
import type { Tuning } from "../tuning.ts";

/** Crate toughness: Rubfir's punch (3) breaks it at once, a shield bash (1) needs three. */
export const CRATE_HP = 3;
/** How long a hit prop flashes, s (visual feedback, sent to clients). */
const FLASH = 0.25;
/** A stuck spear comes back by itself after this long, s. */
const STUCK_LIFE = 8;
/** Returning weapons fly this much faster than thrown ones. */
const RETURN_SPEED = 1.25;

export interface PropState {
  kind: Prop["kind"];
  /** Centre of the base. */
  pos: Vec3;
  hp: number;
  broken: boolean;
  /** Seconds left of the hit flash. */
  flash: number;
}

export interface Projectile {
  id: number;
  /** Player id of the thrower. */
  owner: string;
  hero: HeroId;
  kind: ThrowKind;
  pos: Vec3;
  vel: Vec3;
  phase: "out" | "back" | "stuck";
  /** Metres flown on the way out. */
  travelled: number;
  /** Seconds stuck. */
  age: number;
  /** Props already hit on this leg (no multi-hits while passing through). */
  hit: number[];
}

/** Per-hero combat state. */
export interface WeaponState {
  /** Seconds until the next swing. */
  attackCd: number;
  /** Seconds since the last swing (for the swing animation). */
  attackT: number;
  /** Last aim direction on the ground plane. */
  aim: { x: number; z: number };
  throwHeld: boolean;
}

export type CombatEvent =
  | { type: "propHit"; prop: number; by: string }
  | { type: "propBreak"; prop: number; by: string }
  | { type: "swing"; hero: string }
  | { type: "throw"; hero: string };

export function createProps(level: Level): PropState[] {
  return (level.props ?? []).map((p) => ({
    kind: p.kind,
    pos: { ...p.pos },
    hp: p.kind === "crate" ? CRATE_HP : Number.POSITIVE_INFINITY,
    broken: false,
    flash: 0,
  }));
}

export function createWeaponState(): WeaponState {
  return { attackCd: 0, attackT: 99, aim: { x: 0, z: 1 }, throwHeld: false };
}

/** Rough horizontal "radius" of a prop for hit tests. */
function propRadius(p: PropState): number {
  const s = PROP_SIZE[p.kind];
  return Math.max(s.x, s.z) / 2;
}

/** Damages a prop; returns the events it caused. Dummies only flinch. */
export function damageProp(
  world: PhysicsWorld,
  props: PropState[],
  index: number,
  power: number,
  by: string,
) {
  const p = props[index];
  if (!p || p.broken) return [];
  p.flash = FLASH;
  const events: CombatEvent[] = [{ type: "propHit", prop: index, by }];
  if (p.kind === "crate") {
    p.hp -= power;
    if (p.hp <= 0) {
      p.broken = true;
      world.removeProp(index);
      events.push({ type: "propBreak", prop: index, by });
    }
  }
  return events;
}

/** Breaks every crate within `radius` (horizontal) of `at`. */
export function breakCratesNear(
  world: PhysicsWorld,
  props: PropState[],
  at: Vec3,
  radius: number,
  by: string,
) {
  const events: CombatEvent[] = [];
  props.forEach((p, i) => {
    if (p.broken || p.kind !== "crate") return;
    if (
      Math.hypot(p.pos.x - at.x, p.pos.z - at.z) <= radius + propRadius(p) &&
      Math.abs(p.pos.y - at.y) < 2.5
    ) {
      events.push(...damageProp(world, props, i, Number.POSITIVE_INFINITY, by));
    }
  });
  return events;
}

/** Is point `c` (a projectile or swing target) touching prop `p`, with extra reach `r`? */
function touches(p: PropState, c: Vec3, r: number): boolean {
  const h = PROP_SIZE[p.kind].y;
  const horiz = Math.hypot(p.pos.x - c.x, p.pos.z - c.z);
  return horiz <= propRadius(p) + r && c.y >= p.pos.y - r && c.y <= p.pos.y + h + r;
}

export interface Fighter {
  id: string;
  hero: HeroId;
  /** Capsule centre. */
  pos: Vec3;
  facing: { x: number; z: number };
  weapon: WeaponState;
  downed: boolean;
  t: Tuning;
}

export interface CombatWorld {
  props: PropState[];
  projectiles: Projectile[];
  nextProjectileId: number;
}

/**
 * One tick of weapons for everyone: swings (left click), throws (right click) and flying
 * weapons. Deterministic: heroes and projectiles in a fixed order, no randomness.
 */
export function stepCombat(
  world: PhysicsWorld,
  cw: CombatWorld,
  fighters: Fighter[],
  inputs: Record<string, InputFrame | undefined>,
  dt: number,
): CombatEvent[] {
  const events: CombatEvent[] = [];
  for (const p of cw.props) p.flash = Math.max(0, p.flash - dt);

  for (const f of fighters) {
    const w = f.weapon;
    const input = inputs[f.id];
    w.attackCd = Math.max(0, w.attackCd - dt);
    w.attackT = Math.min(99, w.attackT + dt);
    if (f.downed || !input) {
      w.throwHeld = input?.throw ?? false;
      continue;
    }
    const aimLen = Math.hypot(input.aimX, input.aimZ);
    w.aim = aimLen > 1e-6 ? { x: input.aimX / aimLen, z: input.aimZ / aimLen } : { ...f.facing };
    const def = heroes[f.hero].weapon;

    // --- Melee: hold to keep swinging, one swing per cooldown.
    if (input.attack && w.attackCd <= 0) {
      w.attackCd = def.melee.cooldown;
      w.attackT = 0;
      events.push({ type: "swing", hero: f.id });
      const cosHalf = Math.cos((def.melee.arc * Math.PI) / 360);
      cw.props.forEach((p, i) => {
        if (p.broken) return;
        const dx = p.pos.x - f.pos.x;
        const dz = p.pos.z - f.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist - propRadius(p) > def.melee.range) return;
        if (f.pos.y < p.pos.y - 1 || f.pos.y > p.pos.y + PROP_SIZE[p.kind].y + 1) return;
        const along = dist > 1e-6 ? (dx * w.aim.x + dz * w.aim.z) / dist : 1;
        // Up close the arc does not matter (you are hugging it).
        if (along < cosHalf && dist > propRadius(p) + 0.6) return;
        events.push(...damageProp(world, cw.props, i, def.melee.power, f.id));
      });
    }

    // --- Throw on a new press; a stuck spear is recalled by the next press.
    const pressed = input.throw && !w.throwHeld;
    w.throwHeld = input.throw;
    if (pressed) {
      const mine = cw.projectiles.find((p) => p.owner === f.id);
      if (!mine) {
        const s = def.thrown.speed;
        cw.projectiles.push({
          id: cw.nextProjectileId++,
          owner: f.id,
          hero: f.hero,
          kind: def.thrown.kind,
          pos: { x: f.pos.x + w.aim.x * 0.6, y: f.pos.y, z: f.pos.z + w.aim.z * 0.6 },
          vel: { x: w.aim.x * s, y: 0, z: w.aim.z * s },
          phase: "out",
          travelled: 0,
          age: 0,
          hit: [],
        });
        events.push({ type: "throw", hero: f.id });
      } else if (mine.phase === "stuck") {
        mine.phase = "back";
        mine.hit = [];
      }
    }
  }

  // --- Flying weapons.
  const byId = new Map(fighters.map((f) => [f.id, f]));
  cw.projectiles = cw.projectiles.filter((pr) => {
    const owner = byId.get(pr.owner);
    if (!owner) return false; // thrower left the room
    const def = heroes[pr.hero].weapon.thrown;
    if (owner.downed && pr.phase !== "back") {
      pr.phase = "back";
      pr.hit = [];
    }

    if (pr.phase === "stuck") {
      pr.age += dt;
      if (pr.age > STUCK_LIFE) {
        pr.phase = "back";
        pr.hit = [];
      }
      return true;
    }

    if (pr.phase === "back") {
      const dx = owner.pos.x - pr.pos.x;
      const dy = owner.pos.y - pr.pos.y;
      const dz = owner.pos.z - pr.pos.z;
      const d = Math.hypot(dx, dy, dz);
      const step = def.speed * RETURN_SPEED * dt;
      if (d <= Math.max(0.8, step)) return false; // caught
      pr.vel = {
        x: (dx / d) * def.speed * RETURN_SPEED,
        y: (dy / d) * def.speed * RETURN_SPEED,
        z: (dz / d) * def.speed * RETURN_SPEED,
      };
      pr.pos = {
        x: pr.pos.x + (dx / d) * step,
        y: pr.pos.y + (dy / d) * step,
        z: pr.pos.z + (dz / d) * step,
      };
      hitProps(world, cw, pr, def.radius, def.power, events);
      return true;
    }

    // Out: hit props first, then walls.
    const speed = Math.hypot(pr.vel.x, pr.vel.y, pr.vel.z);
    const step = speed * dt;
    const before = events.length;
    hitProps(world, cw, pr, def.radius, def.power, events);
    if (events.length > before) {
      // Hitting something ends the outward flight (a broken crate lets a spear fly on? no: it comes back).
      pr.phase = "back";
      pr.hit = [];
      return true;
    }
    const wall = world.raycast(pr.pos, pr.vel, step + def.radius);
    if (wall) {
      const k = Math.max(0, wall.dist - def.radius) / speed;
      pr.pos = { x: pr.pos.x + pr.vel.x * k, y: pr.pos.y + pr.vel.y * k, z: pr.pos.z + pr.vel.z * k };
      // The "wall" may be a dummy or crate: count it as a hit and come back.
      const n = events.length;
      hitProps(world, cw, pr, def.radius + 0.25, def.power, events);
      if (events.length > n || pr.kind !== "stick") {
        pr.phase = "back";
        pr.hit = [];
        return true;
      }
      if (pr.kind === "stick") {
        pr.phase = "stuck";
        pr.age = 0;
        pr.vel = { x: 0, y: 0, z: 0 };
      } else {
        pr.phase = "back";
        pr.hit = [];
      }
      return true;
    }
    pr.pos = { x: pr.pos.x + pr.vel.x * dt, y: pr.pos.y + pr.vel.y * dt, z: pr.pos.z + pr.vel.z * dt };
    pr.travelled += step;
    if (pr.travelled >= def.range) {
      pr.phase = "back";
      pr.hit = [];
    }
    return true;
  });

  return events;
}

function hitProps(
  world: PhysicsWorld,
  cw: CombatWorld,
  pr: Projectile,
  radius: number,
  power: number,
  events: CombatEvent[],
) {
  cw.props.forEach((p, i) => {
    if (p.broken || pr.hit.includes(i) || !touches(p, pr.pos, radius)) return;
    pr.hit.push(i);
    events.push(...damageProp(world, cw.props, i, power, pr.owner));
  });
}
