import { type TrickKind, type Tuning, tuning } from "./tuning.ts";

/** The four heroes (SPEC-0003). One of each per room. */
export const HERO_IDS = ["rubfir", "nevetes", "erl", "emi"] as const;
export type HeroId = (typeof HERO_IDS)[number];

/** How the thrown weapon behaves: comes back by itself, sticks into what it hits, or hooks. */
export type ThrowKind = "return" | "stick" | "hook";

/** Weapon numbers (SPEC-0003): left click = melee, right click = throw. */
export interface WeaponDef {
  melee: {
    /** Reach from the hero's centre to the target's side, m */
    range: number;
    /** Width of the swing, degrees (centred on the aim) */
    arc: number;
    /** Seconds between swings (hold the button to keep swinging) */
    cooldown: number;
    /** Damage to crates (crate = 3) */
    power: number;
  };
  thrown: {
    kind: ThrowKind;
    /** m/s */
    speed: number;
    /** How far it flies before turning back, m */
    range: number;
    /** Hit radius, m */
    radius: number;
    power: number;
  };
}

export interface HeroDef {
  id: HeroId;
  name: string;
  /** Greybox colour until Phase 6 art. */
  color: string;
  /** Physics body: capsule cylinder half-height and radius, m (total height = 2·(halfHeight + radius)). */
  capsule: { halfHeight: number; radius: number };
  /**
   * Drawn radius when it differs from the physics one. Rapier's auto-step fails for capsules
   * thinner than ~0.36 m (Erl got stuck on stairs), so a thin hero gets a wider body than it looks.
   */
  lookRadius?: number;
  /** Movement trick: second jump press in the air (pound, doubleJump, airDash) or ramSpin. */
  trick: TrickKind;
  weapon: WeaponDef;
  /**
   * How this hero's body changes the shared movement numbers: multipliers on `tuning`,
   * so the ?debug panel still tunes everyone together.
   */
  scale: {
    accel: number;
    /** How quickly the hero stops when no direction is held (heavy heroes slide). */
    friction: number;
    turnDecel: number;
    maxSpeed: number;
    jumpVelocity: number;
    gravity: number;
    airControl: number;
    spinBoost: number;
    knockback: number;
  };
}

const NORMAL: HeroDef["scale"] = {
  accel: 1,
  friction: 1,
  turnDecel: 1,
  maxSpeed: 1,
  jumpVelocity: 1,
  gravity: 1,
  airControl: 1,
  spinBoost: 1,
  knockback: 1,
};

export const heroes: Record<HeroId, HeroDef> = {
  /** Tallest and massive: slow to start but the fastest once running, slides when stopping, heavy low jump, stiff in the air, barely knocked back. */
  rubfir: {
    id: "rubfir",
    name: "Рубфір",
    color: "#7d2335",
    trick: "pound",
    // Huge battle gauntlets: one heavy punch breaks a crate; the gauntlet flies like a rocket and comes back.
    weapon: {
      melee: { range: 1.7, arc: 100, cooldown: 0.45, power: 3 },
      thrown: { kind: "return", speed: 20, range: 12, radius: 0.45, power: 3 },
    },
    capsule: { halfHeight: 0.75, radius: 0.45 },
    scale: {
      ...NORMAL,
      accel: 0.6,
      friction: 0.5,
      turnDecel: 0.55,
      maxSpeed: 1.25,
      jumpVelocity: 0.9,
      gravity: 1.25,
      airControl: 0.6,
      knockback: 0.35,
    },
  },
  /** Smallest: starts, stops and turns almost instantly, springy jump, nimble in the air, lowest top speed. */
  nevetes: {
    id: "nevetes",
    name: "Неветес",
    color: "#e58fb8",
    trick: "doubleJump",
    // Shield: quick wide bash; thrown, it flies out and comes back.
    weapon: {
      melee: { range: 1.4, arc: 140, cooldown: 0.3, power: 1 },
      thrown: { kind: "return", speed: 15, range: 9, radius: 0.55, power: 1 },
    },
    capsule: { halfHeight: 0.22, radius: 0.36 },
    scale: {
      ...NORMAL,
      accel: 2,
      friction: 1.7,
      turnDecel: 2,
      maxSpeed: 0.75,
      jumpVelocity: 1.1,
      gravity: 1.15,
      airControl: 1.4,
    },
  },
  /** Thinnest and light: floaty — highest, longest jump and the best control in the air. */
  erl: {
    id: "erl",
    name: "Ерл",
    color: "#9cc9e3",
    trick: "airDash",
    // Spear: long narrow thrust; thrown, it sticks into walls (recall with another right click).
    weapon: {
      melee: { range: 2.6, arc: 40, cooldown: 0.28, power: 2 },
      thrown: { kind: "stick", speed: 24, range: 14, radius: 0.25, power: 2 },
    },
    capsule: { halfHeight: 0.54, radius: 0.36 },
    lookRadius: 0.28,
    scale: { ...NORMAL, accel: 1.1, maxSpeed: 1.05, gravity: 0.65, airControl: 1.6 },
  },
  /** Widest and short-ish: slowest to get going and to turn, hard to push around, by far the strongest spin dash. */
  emi: {
    id: "emi",
    name: "Емі",
    color: "#8a5cc7",
    trick: "ramSpin",
    // Spiked whip: wide sweep at middle range; thrown, it hooks what it touches (pulling comes in step 4).
    weapon: {
      melee: { range: 3, arc: 160, cooldown: 0.5, power: 1 },
      thrown: { kind: "hook", speed: 26, range: 9, radius: 0.35, power: 1 },
    },
    capsule: { halfHeight: 0.3, radius: 0.5 },
    scale: {
      ...NORMAL,
      accel: 0.5,
      friction: 0.8,
      turnDecel: 0.6,
      maxSpeed: 0.95,
      jumpVelocity: 0.92,
      gravity: 1.1,
      spinBoost: 1.6,
      knockback: 0.2,
    },
  },
};

/** Narrowest physics capsule that still climbs stairs reliably (see `lookRadius`). */
export const MIN_BODY_RADIUS = 0.36;

export function isHeroId(v: unknown): v is HeroId {
  return typeof v === "string" && (HERO_IDS as readonly string[]).includes(v);
}

/**
 * Movement numbers for one hero: the shared `tuning` with this hero's body and multipliers.
 * Built fresh on each call, so live edits of `tuning` (?debug) apply to every hero at once.
 */
export function heroTuning(id: HeroId): Tuning {
  const h = heroes[id];
  const s = h.scale;
  const t = tuning;
  return {
    ...t,
    capsule: { ...t.capsule, ...h.capsule },
    move: {
      ...t.move,
      accel: t.move.accel * s.accel,
      friction: t.move.friction * s.friction,
      turnDecel: t.move.turnDecel * s.turnDecel,
      maxSpeed: t.move.maxSpeed * s.maxSpeed,
    },
    air: { ...t.air, gravity: t.air.gravity * s.gravity, control: Math.min(1, t.air.control * s.airControl) },
    jump: { ...t.jump, velocity: t.jump.velocity * s.jumpVelocity },
    spinDash: {
      ...t.spinDash,
      boost1: t.spinDash.boost1 * s.spinBoost,
      boost2: t.spinDash.boost2 * s.spinBoost,
      boost3: t.spinDash.boost3 * s.spinBoost,
    },
    tricks: { ...t.tricks, kind: h.trick },
    hazards: {
      ...t.hazards,
      knockback: t.hazards.knockback * s.knockback,
      knockbackUp: t.hazards.knockbackUp * Math.max(0.5, s.knockback),
    },
  };
}

/** Distance from feet to capsule centre. */
export function standHeight(t: { capsule: { halfHeight: number; radius: number } }): number {
  return t.capsule.halfHeight + t.capsule.radius;
}

/** Numbers for the lobby's stat bars (bigger = better at it). */
export function heroStats(id: HeroId) {
  const t = heroTuning(id);
  return {
    speed: t.move.maxSpeed,
    accel: t.move.accel,
    jump: (t.jump.velocity * t.jump.velocity) / (2 * t.air.gravity),
    stability: 1 / t.hazards.knockback,
  };
}
export type HeroStat = keyof ReturnType<typeof heroStats>;
