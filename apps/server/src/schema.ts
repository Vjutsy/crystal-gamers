import { type SchemaType, schema, t } from "@colyseus/schema";

/**
 * Everything a client needs about one hero: enough to draw it (others) and
 * to reconcile its own prediction (ADR-0003), i.e. the full MoverState plus game flags.
 * Mover fields are float64: the client replays from them, and float32 rounding would make
 * every reconciliation a tiny correction instead of an exact match.
 */
export const PlayerState = schema(
  {
    name: t.string(),
    /** 0..3, decides the colour. */
    slot: t.uint8(),
    /** HeroId: rubfir | nevetes | erl | emi (SPEC-0003). */
    hero: t.string(),
    connected: t.boolean(),
    /** In the pause menu (SPEC-0008): the game goes on, the others see a pause mark. */
    paused: t.boolean(),
    /** Last input seq the server has applied for this player. */
    lastSeq: t.uint32(),
    x: t.float64(),
    y: t.float64(),
    z: t.float64(),
    vx: t.float64(),
    vy: t.float64(),
    vz: t.float64(),
    grounded: t.boolean(),
    coyote: t.float64(),
    jumpBuffer: t.float64(),
    jumpHeld: t.boolean(),
    jumpCuttable: t.boolean(),
    facingX: t.float64(),
    facingZ: t.float64(),
    spinCharge: t.float64(),
    rolling: t.boolean(),
    airUsed: t.boolean(),
    pounding: t.boolean(),
    pounded: t.boolean(),
    dash: t.float64(),
    crystals: t.uint16(),
    invuln: t.number(),
    /** Seconds until the guard is back (0 = up). */
    guard: t.float32(),
    /** Results screen (SPEC-0008): falls, knock-outs, friends revived. */
    falls: t.uint16(),
    knockouts: t.uint16(),
    revives: t.uint16(),
    downed: t.number(),
    interactHeld: t.boolean(),
    /** Weapons (SPEC-0003): aim direction and seconds since the last swing, for animation. */
    aimX: t.float32(),
    aimZ: t.float32(),
    attackT: t.float32(),
  },
  "PlayerState",
);
export type PlayerState = SchemaType<typeof PlayerState>;

export const ScatteredState = schema({ x: t.number(), y: t.number(), z: t.number() }, "ScatteredState");
export type ScatteredState = SchemaType<typeof ScatteredState>;

/** A dummy or crate (same order as the level's `props`). */
export const PropStateSchema = schema(
  { hp: t.float32(), broken: t.boolean(), flash: t.float32(), on: t.boolean(), count: t.uint8() },
  "PropState",
);
export type PropStateSchema = SchemaType<typeof PropStateSchema>;

/** A spirit (SPEC-0007), same order as the game's. `state` indexes SPIRIT_STATES. */
export const SpiritSchema = schema(
  { x: t.float32(), y: t.float32(), z: t.float32(), state: t.uint8(), part: t.uint8(), carrier: t.string() },
  "SpiritState",
);
export type SpiritSchema = SchemaType<typeof SpiritSchema>;

/** A thrown weapon in flight or stuck in a wall. */
export const ProjectileState = schema(
  {
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    hero: t.string(),
    phase: t.string(),
    owner: t.string(),
    /** Throw direction, degrees (a stuck spear's platform is built from it). */
    yaw: t.float32(),
  },
  "ProjectileState",
);
export type ProjectileState = SchemaType<typeof ProjectileState>;

/** A totem's bolt. */
export const BoltState = schema(
  { x: t.float32(), y: t.float32(), z: t.float32(), reflected: t.boolean() },
  "BoltState",
);
export type BoltState = SchemaType<typeof BoltState>;

/** A runner (SPEC-0004). Dead ones stay listed (they come back), hidden by the client. */
export const EnemyState = schema(
  {
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    yaw: t.float32(),
    alive: t.boolean(),
    /** Seconds since it went down (the client plays a short death puff). */
    deadT: t.float32(),
  },
  "EnemyState",
);
export type EnemyState = SchemaType<typeof EnemyState>;

/** The Raven Sorcerer (SPEC-0004), if the level has an arena. */
export const BossSchema = schema(
  {
    /** BossMode: waiting | air | diving | falling | ground | rising | dead */
    mode: t.string(),
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    hp: t.float32(),
    maxHp: t.float32(),
    balance: t.float32(),
    maxBalance: t.float32(),
    phase: t.uint8(),
    flash: t.float32(),
    /** Seconds in the current mode (dive wind-up, ground timer). */
    t: t.float32(),
    /** Where a dive will land; hasDive false when none. */
    hasDive: t.boolean(),
    diveX: t.float32(),
    diveY: t.float32(),
    diveZ: t.float32(),
  },
  "BossSchema",
);
export type BossSchema = SchemaType<typeof BossSchema>;

export const GameState = schema(
  {
    /** Server tick counter. */
    tick: t.uint32(),
    players: t.map(PlayerState),
    /** taken[i] = level crystal i has been collected. */
    taken: t.array("boolean"),
    scattered: t.map(ScatteredState),
    props: t.array(PropStateSchema),
    projectiles: t.map(ProjectileState),
    bolts: t.map(BoltState),
    enemies: t.map(EnemyState),
    spirits: t.array(SpiritSchema),
    /** Holds "raven" when the level has a boss. */
    boss: t.map(BossSchema),
    /** Seconds of play; when the level was finished (-1 while playing); restarts so far. */
    time: t.float32(),
    finished: t.float32(),
    round: t.uint16(),
    cpX: t.number(),
    cpY: t.number(),
    cpZ: t.number(),
  },
  "GameState",
);
export type GameState = SchemaType<typeof GameState>;
