import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import type { Level, LevelObject, Prop } from "../level/types.ts";
import { quatFromEulerDeg, type Vec3 } from "../math.ts";
import { tuning } from "../tuning.ts";

let ready: Promise<void> | null = null;

/** Loads the Rapier WASM module once. Await before creating a PhysicsWorld (client and server). */
export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init();
  return ready;
}

// Collision groups: high 16 bits = membership, low 16 bits = what it collides with.
const LEVEL = 0x0001;
const CHARACTER = 0x0002;
const LEVEL_GROUPS = (LEVEL << 16) | 0xffff;
/** Characters only collide with the level, never with each other (co-op: players pass through). */
const CHARACTER_GROUPS = (CHARACTER << 16) | LEVEL;

export interface MoveResult {
  /** Movement actually applied after collisions. */
  delta: Vec3;
  grounded: boolean;
  /** Outward normals of everything the character touched this move. */
  normals: Vec3[];
}

/**
 * Static level geometry + kinematic character capsules.
 * The world itself is never stepped during play: a character move is a pure function of
 * (level, position, desired delta), which keeps it deterministic and easy to replay.
 */
/** Collider sizes of props, metres (the base sits on `Prop.pos`). */
export const PROP_SIZE: Record<Prop["kind"], Vec3> = {
  crate: { x: 1, y: 1, z: 1 },
  dummy: { x: 0.6, y: 1.8, z: 0.6 },
  cracked: { x: 3, y: 5, z: 0.6 },
  gate: { x: 3, y: 5, z: 0.4 },
  plate: { x: 1.6, y: 0.15, z: 1.6 },
  lever: { x: 0.4, y: 1.3, z: 0.4 },
  totem: { x: 0.9, y: 1.6, z: 0.9 },
  cage: { x: 1, y: 1.2, z: 1 },
  spiritGate: { x: 3, y: 4, z: 0.5 },
};

/** A prop's box: its kind's size, with a spirit gate's own span across the path. */
export function propSize(p: Pick<Prop, "kind" | "width">): Vec3 {
  const s = PROP_SIZE[p.kind];
  return p.width ? { ...s, x: p.width } : s;
}

/** Props you walk over rather than into. */
export function propIsSolid(kind: Prop["kind"]): boolean {
  return kind !== "plate";
}

export interface CapsuleSize {
  halfHeight: number;
  radius: number;
}

export class PhysicsWorld {
  private world: RAPIER.World;
  private controller: RAPIER.KinematicCharacterController;
  private characters = new Map<number, RAPIER.Collider>();
  private nextId = 1;
  /** Springs, boosters, … (triggers, not colliders). */
  readonly objects: readonly LevelObject[];
  /** Dummies and crates, by index in `level.props`; a broken crate's collider is removed. */
  readonly props: readonly Prop[];
  private propColliders = new Map<number, RAPIER.Collider>();
  private boxes = new Map<number, RAPIER.Collider>();

  constructor(level: Level) {
    this.objects = level.objects ?? [];
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    for (const s of level.solids) {
      const q = s.rot ? quatFromEulerDeg(s.rot[0], s.rot[1], s.rot[2]) : { x: 0, y: 0, z: 0, w: 1 };
      const desc = RAPIER.ColliderDesc.cuboid(s.size.x / 2, s.size.y / 2, s.size.z / 2)
        .setTranslation(s.pos.x, s.pos.y, s.pos.z)
        .setRotation(q)
        .setCollisionGroups(LEVEL_GROUPS);
      this.world.createCollider(desc);
    }
    this.props = level.props ?? [];
    this.props.forEach((p, i) => {
      if (!propIsSolid(p.kind)) return;
      const size = propSize(p);
      const q = quatFromEulerDeg(0, p.yaw ?? 0, 0);
      const desc = RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2)
        .setTranslation(p.pos.x, p.pos.y + size.y / 2, p.pos.z)
        .setRotation(q)
        .setCollisionGroups(LEVEL_GROUPS);
      this.propColliders.set(i, this.world.createCollider(desc));
    });
    // One step builds the broad-phase acceleration structure for the static level.
    this.world.step();

    const c = tuning.capsule;
    this.controller = this.world.createCharacterController(c.skin);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.setMaxSlopeClimbAngle((c.maxSlopeDeg * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((c.maxSlopeDeg * Math.PI) / 180);
    this.controller.enableAutostep(c.stepHeight, c.stepMinWidth, false);
    this.controller.enableSnapToGround(c.snapToGround);
    this.controller.setApplyImpulsesToDynamicBodies(false);
  }

  /** Adds a character capsule (default size: the shared tuning; heroes pass their own body). */
  addCharacter(pos: Vec3, c: CapsuleSize = tuning.capsule): number {
    const desc = RAPIER.ColliderDesc.capsule(c.halfHeight, c.radius)
      .setTranslation(pos.x, pos.y, pos.z)
      .setCollisionGroups(CHARACTER_GROUPS);
    const id = this.nextId++;
    this.characters.set(id, this.world.createCollider(desc));
    return id;
  }

  removeCharacter(id: number) {
    const col = this.characters.get(id);
    if (col) this.world.removeCollider(col, false);
    this.characters.delete(id);
  }

  /** Moves character `id` from `pos` by `desired`, sliding along and stepping over the level. */
  move(id: number, pos: Vec3, desired: Vec3): MoveResult {
    const col = this.mustGet(id);
    col.setTranslation(pos);
    this.controller.computeColliderMovement(col, desired, undefined, CHARACTER_GROUPS);
    const m = this.controller.computedMovement();
    const normals: Vec3[] = [];
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const hit = this.controller.computedCollision(i);
      if (hit) normals.push({ x: hit.normal1.x, y: hit.normal1.y, z: hit.normal1.z });
    }
    return { delta: { x: m.x, y: m.y, z: m.z }, grounded: this.controller.computedGrounded(), normals };
  }

  /** Surface normal directly under the character's feet, or null if nothing is within `reach`. */
  groundNormal(id: number, pos: Vec3, reach: number, c: CapsuleSize = tuning.capsule): Vec3 | null {
    const col = this.mustGet(id);
    const feet = { x: pos.x, y: pos.y - c.halfHeight - c.radius + 0.05, z: pos.z };
    const ray = new RAPIER.Ray(feet, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRayAndGetNormal(ray, reach + 0.05, true, undefined, CHARACTER_GROUPS, col);
    return hit ? { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z } : null;
  }

  /** Height of the first level surface below `from` (within `maxDist`), or null. Used for the blob shadow. */
  surfaceBelow(from: Vec3, maxDist: number): number | null {
    const ray = new RAPIER.Ray(from, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, maxDist, true, undefined, CHARACTER_GROUPS);
    return hit ? from.y - hit.timeOfImpact : null;
  }

  /** Removes a prop's collider (a broken crate). Safe to call twice. */
  removeProp(index: number) {
    const col = this.propColliders.get(index);
    if (!col) return;
    this.world.removeCollider(col, false);
    this.propColliders.delete(index);
    // Rebuild the query structure so rays and moves stop seeing it (no bodies: nothing moves).
    this.world.step();
  }

  /**
   * Extra solid boxes that come and go during play (Erl's stuck spear as a platform).
   * `key` is the caller's id; adding an existing key replaces it.
   */
  addBox(key: number, center: Vec3, size: Vec3, yawDeg = 0) {
    this.removeBox(key, false);
    const desc = RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2)
      .setTranslation(center.x, center.y, center.z)
      .setRotation(quatFromEulerDeg(0, yawDeg, 0))
      .setCollisionGroups(LEVEL_GROUPS);
    this.boxes.set(key, this.world.createCollider(desc));
    this.world.step();
  }

  removeBox(key: number, refresh = true) {
    const col = this.boxes.get(key);
    if (!col) return;
    this.world.removeCollider(col, false);
    this.boxes.delete(key);
    if (refresh) this.world.step();
  }

  hasBox(key: number): boolean {
    return this.boxes.has(key);
  }

  boxKeys(): number[] {
    return [...this.boxes.keys()];
  }

  hasProp(index: number): boolean {
    return this.propColliders.has(index);
  }

  /**
   * First level/prop surface along a straight segment, ignoring characters.
   * Returns the distance to it, or null if the segment is clear.
   */
  raycast(from: Vec3, dir: Vec3, maxDist: number): { dist: number; normal: Vec3 } | null {
    const len = Math.hypot(dir.x, dir.y, dir.z);
    if (len === 0) return null;
    const d = { x: dir.x / len, y: dir.y / len, z: dir.z / len };
    const hit = this.world.castRayAndGetNormal(
      new RAPIER.Ray(from, d),
      maxDist,
      true,
      undefined,
      CHARACTER_GROUPS,
    );
    return hit
      ? { dist: hit.timeOfImpact, normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z } }
      : null;
  }

  dispose() {
    this.world.free();
  }

  private mustGet(id: number): RAPIER.Collider {
    const col = this.characters.get(id);
    if (!col) throw new Error(`Unknown character ${id}`);
    return col;
  }
}
