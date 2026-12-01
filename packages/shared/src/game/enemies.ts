import type { Level } from "../level/types.ts";
import type { Vec3 } from "../math.ts";
import type { PhysicsWorld } from "../physics/world.ts";
import { tuning } from "../tuning.ts";
import type { Target } from "./combat.ts";

/**
 * Runner (SPEC-0004): waits until a hero comes close, then runs at the nearest one.
 * It moves without a physics body (cheap enough for many of them): it slides along the
 * ground, stops at walls and at steps higher than `stepUp`, and falls off edges.
 */
export interface RunnerState {
  id: number;
  /** Index in the level's `enemies`, or null for one called in by the boss (never comes back). */
  spawn: number | null;
  /** Feet position. */
  pos: Vec3;
  /** Vertical speed while falling, m/s. */
  vy: number;
  /** Facing, radians around Y (0 = +Z). */
  yaw: number;
  /** Player id it is chasing, or null while idle. */
  chasing: string | null;
  alive: boolean;
  /** Seconds since it went down (for coming back, and the client's death puff). */
  deadT: number;
}

/** What the runners need to know about a hero. */
export interface Prey {
  id: string;
  /** Feet position. */
  feet: Vec3;
  downed: boolean;
}

export type EnemyEvent = { type: "enemyDown"; enemy: number; by: string | null };

/** Any event list that takes enemy events (the game's own list does). */
export interface EnemyEvents {
  push(...e: EnemyEvent[]): unknown;
}

/** Runners placed in the level. Ids start at 1; `nextId` is the next free one. */
export function createRunners(level: Level): { runners: RunnerState[]; nextId: number } {
  const runners = (level.enemies ?? []).flatMap((e, i) =>
    e.kind === "runner" ? [spawnRunner(i + 1, i, e.pos, ((e.yaw ?? 0) * Math.PI) / 180)] : [],
  );
  return { runners, nextId: (level.enemies?.length ?? 0) + 1 };
}

export function spawnRunner(id: number, spawn: number | null, feet: Vec3, yaw = 0): RunnerState {
  return { id, spawn, pos: { ...feet }, vy: 0, yaw, chasing: null, alive: true, deadT: 0 };
}

/** Body centre of a runner (what weapons aim at). */
export function runnerCenter(r: RunnerState): Vec3 {
  return { x: r.pos.x, y: r.pos.y + tuning.enemies.runner.height / 2, z: r.pos.z };
}

/** Living runners as weapon targets (key = runner id). */
export function runnerTargets(runners: RunnerState[]): Target[] {
  const k = tuning.enemies.runner;
  return runners
    .filter((r) => r.alive)
    .map((r) => ({ key: r.id, pos: runnerCenter(r), radius: k.radius, halfHeight: k.height / 2 }));
}

export function killRunner(r: RunnerState, by: string | null, events: EnemyEvents) {
  if (!r.alive) return;
  r.alive = false;
  r.deadT = 0;
  r.chasing = null;
  r.vy = 0;
  events.push({ type: "enemyDown", enemy: r.id, by });
}

function dist2(a: Vec3, b: Vec3): number {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}

/** Turns `from` towards `to` by at most `max` radians. */
function turnTowards(from: number, to: number, max: number): number {
  let d = to - from;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return from + Math.max(-max, Math.min(max, d));
}

/**
 * One tick of every runner, in id order. `prey` is in player-id order (ties go to the first).
 * `spawns` are the level's enemy spots (feet), for coming back.
 */
export function stepRunners(
  world: PhysicsWorld,
  runners: RunnerState[],
  prey: Prey[],
  spawns: Vec3[],
  dt: number,
  events: EnemyEvents,
): RunnerState[] {
  const k = tuning.enemies.runner;
  const standing = prey.filter((p) => !p.downed);

  for (const r of runners) {
    if (!r.alive) {
      r.deadT += dt;
      const home = r.spawn === null ? undefined : spawns[r.spawn];
      if (
        home &&
        k.respawns &&
        r.deadT >= k.respawnTime &&
        !standing.some((p) => dist2(p.feet, home) < k.noticeRadius ** 2)
      ) {
        Object.assign(r, spawnRunner(r.id, r.spawn, home, r.yaw));
      }
      continue;
    }

    // Pick the prey: keep chasing until it is too far or down; otherwise notice the nearest.
    let target = standing.find((p) => p.id === r.chasing && dist2(p.feet, r.pos) < k.loseRadius ** 2);
    if (!target) {
      let best = k.noticeRadius ** 2;
      target = undefined;
      for (const p of standing) {
        const d = dist2(p.feet, r.pos);
        if (d < best && Math.abs(p.feet.y - r.pos.y) < 4) {
          best = d;
          target = p;
        }
      }
    }
    r.chasing = target?.id ?? null;

    const grounded = r.vy === 0;
    if (target && grounded) {
      const want = Math.atan2(target.feet.x - r.pos.x, target.feet.z - r.pos.z);
      r.yaw = turnTowards(r.yaw, want, k.turnRate * dt);
      const dir = { x: Math.sin(r.yaw), y: 0, z: Math.cos(r.yaw) };
      // Turn first, run once roughly facing the prey (no running away while turning around).
      const facing = Math.cos(want - r.yaw);
      const step = k.speed * dt * Math.max(0, facing);
      // Walls: a ray at knee height.
      const knee = { x: r.pos.x, y: r.pos.y + 0.4, z: r.pos.z };
      const blocked = world.raycast(knee, dir, step + k.radius) !== null;
      if (!blocked) {
        const next = { x: r.pos.x + dir.x * step, y: r.pos.y, z: r.pos.z + dir.z * step };
        // Steps: walk onto low ones, stop in front of higher ones.
        const ground = world.surfaceBelow(
          { x: next.x, y: next.y + k.stepUp + 0.05, z: next.z },
          k.stepUp + 30,
        );
        if (ground === null || ground <= r.pos.y + k.stepUp) {
          r.pos = next;
          if (ground !== null && ground > r.pos.y) r.pos.y = ground;
        }
      }
    }

    // Gravity: stick to the ground below, or fall.
    const ground = world.surfaceBelow({ x: r.pos.x, y: r.pos.y + 0.05, z: r.pos.z }, 30);
    if (ground !== null && r.pos.y - ground < 0.05 && r.vy <= 0) {
      r.pos.y = ground;
      r.vy = 0;
    } else {
      r.vy -= tuning.air.gravity * dt;
      const y = r.pos.y + r.vy * dt;
      if (ground !== null && y <= ground) {
        r.pos.y = ground;
        r.vy = 0;
      } else {
        r.pos.y = y;
      }
    }
    if (r.pos.y < tuning.world.killY) killRunner(r, null, events);
  }
  // Runners called in by the boss leave no corpse to come back.
  return runners.filter((r) => r.alive || r.spawn !== null || r.deadT < 1);
}
