import type { HeroId } from "../heroes.ts";
import type { Vec3 } from "../math.ts";

/** Visual hint only; physics treats every solid the same. */
export type SolidStyle = "grass" | "dirt" | "block" | "ramp" | "step" | "rock" | "sand" | "wood";

/** A static box in the level. Ramps are tilted boxes. */
export interface Solid {
  /** Centre of the box, metres. */
  pos: Vec3;
  /** Full size (not half-extents), metres. */
  size: Vec3;
  /** Euler rotation in degrees [x, y, z], see quatFromEulerDeg. */
  rot?: [number, number, number];
  style: SolidStyle;
}

/** Launches the hero upward (and optionally sideways) on touch. Not solid. */
export interface Spring {
  kind: "spring";
  /** Centre of the spring's base, on the surface it stands on. */
  pos: Vec3;
  /** Upward speed given, m/s. Peak height ≈ power² / (2 · gravity). */
  power: number;
  /** Optional horizontal speed added (diagonal springs), m/s in world axes. */
  push?: { x: number; z: number };
}

/** Flat pad that instantly sets running speed along its direction. Not solid. */
export interface Booster {
  kind: "booster";
  /** Centre of the pad, on the surface it lies on. */
  pos: Vec3;
  /** Footprint along its own axes: `length` in its direction, `width` across. */
  length: number;
  width: number;
  /** Direction in degrees around Y: 0 = +Z, 90 = +X. */
  yaw: number;
  /** Speed given, m/s. */
  speed: number;
}

/** Flat spike plate: hurts on touch (lose all crystals, or fall down with none). Not solid. */
export interface Spikes {
  kind: "spikes";
  /** Centre of the plate, on the surface it lies on. */
  pos: Vec3;
  /** Footprint, metres, along the plate's own axes. */
  length: number;
  width: number;
  /** Rotation in degrees around Y (0 = length along +Z). */
  yaw: number;
}

/** Touch to make this the hero's respawn point. */
export interface Checkpoint {
  kind: "checkpoint";
  /** Base of the post, on the ground. */
  pos: Vec3;
}

export type LevelObject = Spring | Booster | Spikes | Checkpoint;

/**
 * Things in the level that weapons and heroes interact with (SPEC-0003):
 * - dummy: only flinches when hit; crate: breaks (3 hp; weapons, Emi's spin, Rubfir's slam);
 * - cracked: a wall only Rubfir's heavy blows break;
 * - gate: a wall opened by a plate or lever (`opens` on those points to the gate's `id`);
 * - plate: a heavy floor button only Rubfir's slam presses (not solid);
 * - lever: pulled by Emi's thrown whip, from a distance;
 * - totem: shoots bolts along its facing; only a bolt reflected by Nevetes' shield destroys it.
 */
export type PropKind =
  | "dummy"
  | "crate"
  | "cracked"
  | "gate"
  | "plate"
  | "lever"
  | "totem"
  /** Holds a spirit (SPEC-0007); any blow breaks it. */
  | "cage"
  /** Glowing barrier at the end of a part: opens once enough spirits are brought (SPEC-0007). */
  | "spiritGate";

export interface Prop {
  kind: PropKind;
  /** Centre of the base, on the ground. */
  pos: Vec3;
  /** Rotation around Y, degrees (a totem shoots along its local +Z). */
  yaw?: number;
  /** Name, so a plate or lever can open it. */
  id?: string;
  /** Plate / lever: the `id` of the gate it opens. */
  opens?: string;
  /** Totem: how far its bolts fly, m (default: as far as `tuning.keys.boltLife` takes them). */
  range?: number;
  /** Cage, spirit gate: which part of the level it belongs to (SPEC-0007), from 0. */
  part?: number;
  /** Spirit gate: span across the path, m (default: the gate's own width). */
  width?: number;
}

/** Where an enemy stands at the start (and comes back to after a while, SPEC-0004). */
export interface EnemySpawn {
  kind: "runner";
  /** Feet position on the ground. */
  pos: Vec3;
  /** Facing while idle, degrees around Y. */
  yaw?: number;
  /** Carries a spirit of this part of the level (SPEC-0007). */
  part?: number;
}

/** The boss arena (SPEC-0004): a round floor; the gate closes once every hero is inside. */
export interface Arena {
  /** Centre of the floor (its top surface). */
  center: Vec3;
  radius: number;
  /** The box that shuts the way out during the fight. */
  gate: { pos: Vec3; size: Vec3; yaw?: number };
}

/** A place on the route map (SPEC-0005). */
export interface RouteNode {
  id: string;
  /** Feet position: must stand on a solid. */
  pos: Vec3;
  kind?: "start" | "checkpoint" | "arena";
}

/** A jump on the way: `up` m higher (negative: lower), `across` m of gap edge to edge. */
export interface RouteJump {
  up: number;
  across: number;
}

/** A way between two places. Without `needs` it is open to every hero. */
export interface RouteLink {
  from: string;
  to: string;
  /** The hero whose key opens it (cracked wall, totem, spear ledge, lever…). */
  needs?: HeroId;
  /** Plain jumps on the way (checked against the weakest jumper when open to all). */
  jumps?: RouteJump[];
  /** Only from → to (a drop you can't climb back). */
  oneWay?: boolean;
  /** Path length, m, when it is much longer than the straight line. */
  length?: number;
}

/** The level as a map of places and ways, for the validator. */
export interface Route {
  nodes: RouteNode[];
  links: RouteLink[];
}

/**
 * How a level looks (SPEC-0006): its time of day. Pure data for the client; the simulation
 * never reads it. Colours are hex, directions are world space.
 */
export interface LevelLook {
  /** Sky gradient, top of the screen to the bottom. */
  skyTop: string;
  skyBottom: string;
  sun: { dir: Vec3; color: string; intensity: number };
  /** Light from the sky (and bounced from the ground) that fills the shadows. */
  ambient: { sky: string; ground: string; intensity: number };
  /** Far things fade into this, from `start` to `end` metres from the camera. */
  haze: { color: string; start: number; end: number };
  /** A sea under the level, its surface at `y`. */
  sea?: { y: number };
}

export interface Level {
  name: string;
  spawn: Vec3;
  solids: Solid[];
  objects?: LevelObject[];
  /** Weapon targets: dummies and breakable crates. */
  props?: Prop[];
  /** Crystal pickups (centre positions). */
  crystals?: Vec3[];
  /** Enemies placed in the level. */
  enemies?: EnemySpawn[];
  /** Boss arena, if the level has a boss. */
  arena?: Arena;
  /** Route map for the validator (SPEC-0005). */
  route?: Route;
  /** Time of day and air (SPEC-0006). */
  look?: LevelLook;
}
