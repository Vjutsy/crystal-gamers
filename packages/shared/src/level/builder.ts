import type { HeroId } from "../heroes.ts";
import type { Vec3 } from "../math.ts";
import type {
  Arena,
  EnemySpawn,
  Level,
  LevelLook,
  LevelObject,
  Prop,
  RouteJump,
  RouteLink,
  RouteNode,
  Solid,
  SolidStyle,
} from "./types.ts";

/** Rock columns go down to here (well under the playable area: falling in is the sea). */
export const CLIFF_FOOT = -8;

/**
 * Highest stair step every hero walks up without jumping. The physics capsule climbs a step by
 * riding its round bottom over the edge, which works only for steps well under its radius;
 * the thinnest heroes (0.36 m) stop at about 0.28 m, whatever the auto-step height says.
 */
export const STAIR_MAX_RISE = 0.25;

/**
 * Level "bricks" (SPEC-0005): each call adds geometry and, where it matters, its piece of the
 * route map, so the map the validator checks stays in step with what is actually built.
 * Coordinates are screen-aligned (+Z = up the screen, +X = right), as for every level.
 */
export class LevelBuilder {
  readonly solids: Solid[] = [];
  readonly objects: LevelObject[] = [];
  readonly props: Prop[] = [];
  /** Part of the level being built (SPEC-0007): each spirit gate closes one. */
  private part = 0;
  readonly crystals: Vec3[] = [];
  readonly enemies: EnemySpawn[] = [];
  readonly nodes: RouteNode[] = [];
  readonly links: RouteLink[] = [];

  /** A walkable top from x0..x1, z0..z1 at height `top`, on a column down to the cliff foot. */
  ground(x0: number, x1: number, z0: number, z1: number, top: number, style: SolidStyle = "rock") {
    const bottom = Math.min(CLIFF_FOOT, top - 1);
    this.solids.push({
      pos: { x: (x0 + x1) / 2, y: (top + bottom) / 2, z: (z0 + z1) / 2 },
      size: { x: Math.abs(x1 - x0), y: top - bottom, z: Math.abs(z1 - z0) },
      style,
    });
    return this;
  }

  /** A thin slab (bridge planks, platforms that float over the sea). */
  slab(x0: number, x1: number, z0: number, z1: number, top: number, style: SolidStyle = "wood", thick = 0.4) {
    this.solids.push({
      pos: { x: (x0 + x1) / 2, y: top - thick / 2, z: (z0 + z1) / 2 },
      size: { x: Math.abs(x1 - x0), y: thick, z: Math.abs(z1 - z0) },
      style,
    });
    return this;
  }

  /** A wall standing on `base`, `height` tall. */
  wall(
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    base: number,
    height: number,
    style: SolidStyle = "rock",
  ) {
    this.solids.push({
      pos: { x: (x0 + x1) / 2, y: base + height / 2, z: (z0 + z1) / 2 },
      size: { x: Math.abs(x1 - x0), y: height, z: Math.abs(z1 - z0) },
      style,
    });
    return this;
  }

  /** Stairs going up the screen: `n` steps of `rise` each, `run` deep, from z0 at height `from`. */
  stairsUp(x0: number, x1: number, z0: number, from: number, n: number, rise: number, run: number) {
    if (rise > STAIR_MAX_RISE) {
      throw new Error(
        `stairs: a rise of ${rise} m is more than ${STAIR_MAX_RISE} m, not every hero walks it`,
      );
    }
    for (let i = 1; i <= n; i++) {
      this.ground(x0, x1, z0 + (i - 1) * run, z0 + i * run, from + i * rise, "step");
    }
    return this;
  }

  /**
   * A round walled arena on a floor at height `top` (SPEC-0004/0005), with its way in facing
   * `doorDeg` (0 = up the screen, 180 = down). Returns the arena for the level's `arena`.
   */
  arena(center: Vec3, radius: number, doorDeg: number, segments = 20): Arena {
    const wallR = radius + 0.8;
    const half = wallR + 1.2;
    this.ground(center.x - half, center.x + half, center.z - half, center.z + half, center.y);
    const chord = 2 * wallR * Math.sin(Math.PI / segments) + 0.35;
    for (let i = 0; i < segments; i++) {
      const deg = (i * 360) / segments;
      const off = Math.abs(((deg - doorDeg + 540) % 360) - 180);
      if (off < 1) continue;
      const a = (deg * Math.PI) / 180;
      this.solids.push({
        pos: { x: center.x + Math.sin(a) * wallR, y: center.y + 2, z: center.z + Math.cos(a) * wallR },
        size: { x: chord, y: 4, z: 0.6 },
        rot: [0, deg, 0],
        style: "rock",
      });
    }
    const d = (doorDeg * Math.PI) / 180;
    return {
      center,
      radius,
      gate: {
        pos: { x: center.x + Math.sin(d) * wallR, y: center.y + 2, z: center.z + Math.cos(d) * wallR },
        size: { x: chord, y: 4, z: 0.6 },
        yaw: doorDeg,
      },
    };
  }

  object(o: LevelObject) {
    this.objects.push(o);
    return this;
  }

  checkpoint(id: string, pos: Vec3) {
    this.objects.push({ kind: "checkpoint", pos });
    this.nodes.push({ id, pos, kind: "checkpoint" });
    return this;
  }

  prop(p: Prop) {
    this.props.push(p);
    return this;
  }

  /** A runner; it carries a spirit of the current part (SPEC-0007). */
  runner(pos: Vec3, yaw?: number) {
    this.enemies.push({ kind: "runner", pos, yaw, part: this.part });
    return this;
  }

  /**
   * A spirit cage of the current part, tucked away at `pos`, with a route node `id` there,
   * linked from `from` (so the validator knows everyone can get to it).
   */
  cage(id: string, pos: Vec3, from: string, jumps: RouteJump[] = []) {
    this.props.push({ kind: "cage", pos, part: this.part });
    return this.node(id, pos).path(from, id, jumps);
  }

  /**
   * The glowing gate that closes the current part: `width` m across the path, turned `yaw`°
   * (0 = spanning X). It opens once the team brings it enough of this part's spirits.
   */
  spiritGate(pos: Vec3, width: number, yaw = 0) {
    this.props.push({ kind: "spiritGate", pos, part: this.part, width, yaw });
    this.part++;
    return this;
  }

  /** `n` crystals on a line, hovering 1 m over the given feet positions. */
  crystalLine(from: Vec3, to: Vec3, n: number) {
    for (let i = 0; i < n; i++) {
      const k = n === 1 ? 0.5 : i / (n - 1);
      this.crystals.push({
        x: from.x + (to.x - from.x) * k,
        y: from.y + (to.y - from.y) * k + 1,
        z: from.z + (to.z - from.z) * k,
      });
    }
    return this;
  }

  node(id: string, pos: Vec3, kind?: RouteNode["kind"]) {
    this.nodes.push({ id, pos, ...(kind ? { kind } : {}) });
    return this;
  }

  /** A way open to everyone (with the plain jumps on it). */
  path(from: string, to: string, jumps: RouteJump[] = [], extra: Partial<RouteLink> = {}) {
    this.links.push({ from, to, ...(jumps.length ? { jumps } : {}), ...extra });
    return this;
  }

  /** A shortcut only `hero` opens. */
  key(from: string, to: string, hero: HeroId) {
    this.links.push({ from, to, needs: hero });
    return this;
  }

  build(name: string, spawn: Vec3, arena?: Arena, look?: LevelLook): Level {
    return {
      name,
      spawn,
      solids: this.solids,
      objects: this.objects,
      props: this.props,
      crystals: this.crystals,
      enemies: this.enemies,
      ...(arena ? { arena } : {}),
      ...(look ? { look } : {}),
      route: { nodes: this.nodes, links: this.links },
    };
  }
}
