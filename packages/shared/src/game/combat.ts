import { type HeroId, heroes, type ThrowKind } from "../heroes.ts";
import type { InputFrame } from "../input.ts";
import type { Level, Prop } from "../level/types.ts";
import type { Vec3 } from "../math.ts";
import { type PhysicsWorld, PROP_SIZE, propSize } from "../physics/world.ts";
import { type Tuning, tuning } from "../tuning.ts";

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
  yaw: number;
  id?: string;
  opens?: string;
  /** Totem: how far its bolts fly, m. */
  range?: number;
  /** Cage, spirit gate: part of the level (SPEC-0007). */
  part?: number;
  /** Spirit gate: span across the path, m. */
  width?: number;
  /** Spirit gate: spirits brought so far. */
  count: number;
  hp: number;
  /** Broken crate or cracked wall, opened gate, destroyed totem: gone (no collider). */
  broken: boolean;
  /** Plate pressed / lever pulled. */
  on: boolean;
  /** Seconds left of the hit flash. */
  flash: number;
  /** Totem: seconds since the last shot. */
  timer: number;
}

/** A totem's shot. */
export interface Bolt {
  id: number;
  pos: Vec3;
  vel: Vec3;
  age: number;
  /** Seconds it flies (default `tuning.keys.boltLife`). */
  life?: number;
  /** Turned back by Nevetes' shield: now it hurts totems, not heroes. */
  reflected: boolean;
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
  /** Props (index) and targets (negative mark) already hit on this leg: no multi-hits while passing through. */
  hit: number[];
  /** Direction it was thrown, degrees around Y (0 = +Z). */
  yaw: number;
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
  | { type: "open"; prop: number; by: string }
  | { type: "whipPull"; hero: string; by: string }
  | { type: "boltHit"; hero: string; dir: { x: number; z: number } }
  /** A weapon hit an enemy (or the boss); the game decides what that does. */
  | { type: "targetHit"; target: number; by: string; power: number; via: "melee" | "thrown" }
  | { type: "reflect"; hero: string }
  | { type: "swing"; hero: string }
  | { type: "throw"; hero: string };

function propHp(kind: Prop["kind"]): number {
  if (kind === "crate") return CRATE_HP;
  if (kind === "cage") return 1;
  if (kind === "cracked") return tuning.keys.crackedHp;
  return Number.POSITIVE_INFINITY;
}

export function createProps(level: Level): PropState[] {
  return (level.props ?? []).map((p) => ({
    kind: p.kind,
    pos: { ...p.pos },
    yaw: p.yaw ?? 0,
    ...(p.id ? { id: p.id } : {}),
    ...(p.opens ? { opens: p.opens } : {}),
    ...(p.range ? { range: p.range } : {}),
    ...(p.part !== undefined ? { part: p.part } : {}),
    ...(p.width ? { width: p.width } : {}),
    count: 0,
    hp: propHp(p.kind),
    broken: false,
    on: false,
    flash: 0,
    timer: 0,
  }));
}

export function createWeaponState(): WeaponState {
  return { attackCd: 0, attackT: 99, aim: { x: 0, z: 1 }, throwHeld: false };
}

/** Rough horizontal "radius" of a prop for hit tests. */
function propRadius(p: PropState): number {
  const s = propSize(p);
  return Math.max(s.x, s.z) / 2;
}

function breakProp(world: PhysicsWorld, props: PropState[], index: number, by: string): CombatEvent[] {
  const p = props[index];
  if (!p || p.broken) return [];
  p.broken = true;
  world.removeProp(index);
  return [{ type: "propBreak", prop: index, by }];
}

/** Opens the gate named `name` (a plate or lever was used). */
function openGate(
  world: PhysicsWorld,
  props: PropState[],
  name: string | undefined,
  by: string,
): CombatEvent[] {
  if (!name) return [];
  const i = props.findIndex((p) => p.id === name);
  const g = props[i];
  if (!g || g.broken) return [];
  g.broken = true;
  world.removeProp(i);
  return [{ type: "open", prop: i, by }];
}

/** Pulls a lever (any blow or thrown weapon) or presses a plate (Rubfir's slam). Once is enough. */
function activate(world: PhysicsWorld, props: PropState[], index: number, by: string): CombatEvent[] {
  const p = props[index];
  if (!p || p.on) return [];
  p.on = true;
  p.flash = FLASH;
  return [{ type: "propHit", prop: index, by }, ...openGate(world, props, p.opens, by)];
}

/**
 * A weapon blow lands on a prop. Dummies flinch, crates and cages lose hp (a cage breaks at once); a cracked wall falls to one
 * heavy blow (Rubfir) or wears down under many lighter ones; a lever is pulled; gates, plates
 * and totems ignore blows.
 */
export function damageProp(
  world: PhysicsWorld,
  props: PropState[],
  index: number,
  power: number,
  by: string,
) {
  const p = props[index];
  if (!p || p.broken) return [];
  // A blow on a lever pulls it.
  if (p.kind === "lever") return activate(world, props, index, by);
  if (p.kind !== "dummy" && p.kind !== "crate" && p.kind !== "cracked" && p.kind !== "cage") return [];
  p.flash = FLASH;
  const events: CombatEvent[] = [{ type: "propHit", prop: index, by }];
  if (p.kind === "crate" || p.kind === "cage") {
    p.hp -= power;
    if (p.hp <= 0) events.push(...breakProp(world, props, index, by));
  } else if (p.kind === "cracked") {
    p.hp = power >= tuning.keys.crackedPower ? 0 : p.hp - power;
    if (p.hp <= 0) events.push(...breakProp(world, props, index, by));
  }
  return events;
}

/** Rubfir's slam landing: presses heavy plates under it. */
export function pressPlates(world: PhysicsWorld, props: PropState[], feet: Vec3, reach: number, by: string) {
  const events: CombatEvent[] = [];
  props.forEach((p, i) => {
    if (p.kind !== "plate" || p.on) return;
    const half = PROP_SIZE.plate.x / 2 + reach;
    if (
      Math.abs(feet.x - p.pos.x) <= half &&
      Math.abs(feet.z - p.pos.z) <= half &&
      Math.abs(feet.y - p.pos.y) < 0.6
    ) {
      events.push(...activate(world, props, i, by));
    }
  });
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
  const h = propSize(p).y;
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

/** Something weapons can hit besides props: enemies, the boss (SPEC-0004). */
export interface Target {
  /** Unique key (an enemy id); reported back in `targetHit`. */
  key: number;
  /** Body centre. */
  pos: Vec3;
  radius: number;
  /** Half of the body height. */
  halfHeight: number;
}

/** Projectile `hit` lists hold prop indices (>= 0) and targets as negative marks. */
function targetMark(key: number): number {
  return -1 - key;
}

function touchesTarget(t: Target, c: Vec3, r: number): boolean {
  return (
    Math.hypot(t.pos.x - c.x, t.pos.z - c.z) <= t.radius + r && Math.abs(t.pos.y - c.y) <= t.halfHeight + r
  );
}

export interface CombatWorld {
  /** Enemies and the boss this tick (rebuilt by the game every tick). */
  targets?: Target[];
  props: PropState[];
  projectiles: Projectile[];
  nextProjectileId: number;
  bolts: Bolt[];
}

/** Box of Erl's stuck spear as a platform: it sticks out of the wall behind its tip. */
export function spearBox(tip: Vec3, yawDeg: number) {
  const k = tuning.keys;
  const a = (yawDeg * Math.PI) / 180;
  const dir = { x: Math.sin(a), z: Math.cos(a) };
  return {
    center: {
      x: tip.x - dir.x * (k.spearLength / 2),
      y: tip.y - k.spearThick / 2,
      z: tip.z - dir.z * (k.spearLength / 2),
    },
    size: { x: k.spearWidth, y: k.spearThick, z: k.spearLength },
    yaw: yawDeg,
  };
}

/** Physics box keys are the projectile ids (client prediction mirrors them). */
function spearPlatform(world: PhysicsWorld, pr: Projectile) {
  const b = spearBox(pr.pos, pr.yaw);
  world.addBox(pr.id, b.center, b.size, b.yaw);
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
        if (f.pos.y < p.pos.y - 1 || f.pos.y > p.pos.y + propSize(p).y + 1) return;
        const along = dist > 1e-6 ? (dx * w.aim.x + dz * w.aim.z) / dist : 1;
        // Up close the arc does not matter (you are hugging it).
        if (along < cosHalf && dist > propRadius(p) + 0.6) return;
        events.push(...damageProp(world, cw.props, i, def.melee.power, f.id));
      });
      for (const tg of cw.targets ?? []) {
        const dx = tg.pos.x - f.pos.x;
        const dz = tg.pos.z - f.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist - tg.radius > def.melee.range) continue;
        if (Math.abs(tg.pos.y - f.pos.y) > tg.halfHeight + 1) continue;
        const along = dist > 1e-6 ? (dx * w.aim.x + dz * w.aim.z) / dist : 1;
        if (along < cosHalf && dist > tg.radius + 0.6) continue;
        events.push({ type: "targetHit", target: tg.key, by: f.id, power: def.melee.power, via: "melee" });
      }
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
          yaw: (Math.atan2(w.aim.x, w.aim.z) * 180) / Math.PI,
        });
        events.push({ type: "throw", hero: f.id });
      } else if (mine.phase === "stuck") {
        mine.phase = "back";
        mine.hit = [];
        world.removeBox(mine.id);
      }
    }
  }

  // --- Flying weapons.
  const byId = new Map(fighters.map((f) => [f.id, f]));
  cw.projectiles = cw.projectiles.filter((pr) => {
    const owner = byId.get(pr.owner);
    if (!owner) {
      world.removeBox(pr.id); // thrower left the room
      return false;
    }
    const def = heroes[pr.hero].weapon.thrown;
    if (owner.downed && pr.phase !== "back") {
      pr.phase = "back";
      pr.hit = [];
      world.removeBox(pr.id);
    }

    if (pr.phase === "stuck") {
      pr.age += dt;
      if (pr.age > STUCK_LIFE) {
        pr.phase = "back";
        pr.hit = [];
        world.removeBox(pr.id);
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
      hitTargets(cw, pr, def.radius, def.power, events);
      return true;
    }

    // Out: Emi's hook grabs a teammate and pulls them to her.
    if (pr.kind === "hook") {
      const friend = fighters.find(
        (f) =>
          f.id !== pr.owner &&
          !f.downed &&
          Math.hypot(f.pos.x - pr.pos.x, f.pos.z - pr.pos.z) < def.radius + f.t.capsule.radius + 0.2 &&
          Math.abs(f.pos.y - pr.pos.y) < f.t.capsule.halfHeight + f.t.capsule.radius,
      );
      if (friend) {
        events.push({ type: "whipPull", hero: friend.id, by: pr.owner });
        pr.phase = "back";
        pr.hit = [];
        return true;
      }
    }
    // Then props, then walls.
    const speed = Math.hypot(pr.vel.x, pr.vel.y, pr.vel.z);
    const step = speed * dt;
    const before = events.length;
    hitProps(world, cw, pr, def.radius, def.power, events);
    hitTargets(cw, pr, def.radius, def.power, events);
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
        spearPlatform(world, pr);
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

  stepBolts(world, cw, fighters, dt, events);
  return events;
}

/** A flying weapon hits each enemy at most once per leg. */
function hitTargets(cw: CombatWorld, pr: Projectile, radius: number, power: number, events: CombatEvent[]) {
  for (const tg of cw.targets ?? []) {
    const mark = targetMark(tg.key);
    if (pr.hit.includes(mark) || !touchesTarget(tg, pr.pos, radius)) continue;
    pr.hit.push(mark);
    events.push({ type: "targetHit", target: tg.key, by: pr.owner, power, via: "thrown" });
  }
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
    // Any weapon that reaches a lever pulls it (Emi's whip just reaches furthest).
    if (p.kind === "lever") {
      pr.hit.push(i);
      events.push(...activate(world, cw.props, i, pr.owner));
      return;
    }
    const before = events.length;
    events.push(...damageProp(world, cw.props, i, power, pr.owner));
    if (events.length > before) pr.hit.push(i);
  });
}

/**
 * Totems shoot bolts along their facing. Bolts hurt heroes; Nevetes turns bolts coming at his
 * front back (his thrown shield swats them too), and a turned bolt destroys the totem it reaches.
 */
function stepBolts(
  world: PhysicsWorld,
  cw: CombatWorld,
  fighters: Fighter[],
  dt: number,
  events: CombatEvent[],
) {
  const k = tuning.keys;
  cw.props.forEach((p) => {
    if (p.kind !== "totem" || p.broken) return;
    p.timer += dt;
    if (p.timer < k.totemPeriod) return;
    p.timer -= k.totemPeriod;
    const a = (p.yaw * Math.PI) / 180;
    const dir = { x: Math.sin(a), z: Math.cos(a) };
    const out = PROP_SIZE.totem.x / 2 + k.boltRadius + 0.1;
    cw.bolts.push({
      id: cw.nextProjectileId++,
      pos: { x: p.pos.x + dir.x * out, y: p.pos.y + 1, z: p.pos.z + dir.z * out },
      vel: { x: dir.x * k.boltSpeed, y: 0, z: dir.z * k.boltSpeed },
      age: 0,
      ...(p.range ? { life: p.range / k.boltSpeed } : {}),
      reflected: false,
    });
  });

  cw.bolts = cw.bolts.filter((b) => {
    b.age += dt;
    if (b.age > (b.life ?? k.boltLife)) return false;
    const speed = Math.hypot(b.vel.x, b.vel.z);

    if (!b.reflected) {
      // Nevetes' shield: a bolt coming at his front within reach flies back where he aims.
      const shield = fighters.find((f) => {
        if (f.hero !== "nevetes" || f.downed) return false;
        const rx = b.pos.x - f.pos.x;
        const rz = b.pos.z - f.pos.z;
        const d = Math.hypot(rx, rz);
        return (
          d < k.shieldReach &&
          rx * f.weapon.aim.x + rz * f.weapon.aim.z > 0 &&
          rx * b.vel.x + rz * b.vel.z < 0 &&
          Math.abs(b.pos.y - f.pos.y) < 1.5
        );
      });
      if (shield) {
        b.reflected = true;
        // A full flight back, however far the bolt came.
        b.age = 0;
        delete b.life;
        b.vel = { x: shield.weapon.aim.x * k.reflectSpeed, y: 0, z: shield.weapon.aim.z * k.reflectSpeed };
        events.push({ type: "reflect", hero: shield.id });
        return true;
      }
      // A thrown shield swats bolts out of the air.
      const swat = cw.projectiles.some(
        (pr) =>
          pr.hero === "nevetes" &&
          Math.hypot(pr.pos.x - b.pos.x, pr.pos.y - b.pos.y, pr.pos.z - b.pos.z) < 0.9,
      );
      if (swat) return false;
      // Heroes in the way get hurt.
      const victim = fighters.find(
        (f) =>
          !f.downed &&
          Math.hypot(f.pos.x - b.pos.x, f.pos.z - b.pos.z) < f.t.capsule.radius + k.boltRadius &&
          Math.abs(f.pos.y - b.pos.y) < f.t.capsule.halfHeight + f.t.capsule.radius,
      );
      if (victim) {
        events.push({ type: "boltHit", hero: victim.id, dir: { x: b.vel.x / speed, z: b.vel.z / speed } });
        return false;
      }
    } else {
      const totem = cw.props.findIndex(
        (p) => p.kind === "totem" && !p.broken && touches(p, b.pos, k.boltRadius + speed * dt * 2),
      );
      if (totem >= 0) {
        events.push(...breakProp(world, cw.props, totem, "bolt"));
        return false;
      }
    }

    if (world.raycast(b.pos, b.vel, speed * dt + k.boltRadius)) return false;
    b.pos = { x: b.pos.x + b.vel.x * dt, y: b.pos.y, z: b.pos.z + b.vel.z * dt };
    return true;
  });
}
