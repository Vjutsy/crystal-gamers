import { HERO_IDS, type HeroId, heroTuning } from "../heroes.ts";
import type { Vec3 } from "../math.ts";
import { tuning } from "../tuning.ts";
import type { Level, Route, RouteJump, Solid } from "./types.ts";

/**
 * Level validator (SPEC-0005): proves from the level's route map that any team can finish it.
 * It checks the map, not the geometry it describes, so the route must be kept in step with
 * the level (the level bricks emit both, see cliffs.ts). Returns a list of problems; empty = ok.
 */
export const LEVEL_RULES = {
  /** Share of a hero's jump height / length a jump "for everyone" may ask for (room for error). */
  jumpMargin: 0.8,
  /** Most path length, m, between neighbouring checkpoints (about 2 minutes of play). */
  maxCheckpointGap: 220,
  /** How far, m, a route checkpoint may be from the level's checkpoint post. */
  checkpointSnap: 2,
  /** Spirit sources a part must have beyond what its gate needs (SPEC-0007). */
  spareSpirits: 2,
};

/** How high (m) and how far (m) a plain jump of this hero can go, landing `up` metres higher. */
export function jumpReach(hero: HeroId, up: number): { height: number; across: number } {
  const t = heroTuning(hero);
  const v = t.jump.velocity;
  const g = t.air.gravity;
  const height = (v * v) / (2 * g);
  if (up > height) return { height, across: 0 };
  // Time in the air until coming back down to `up` metres above the take-off.
  const airTime = (v + Math.sqrt(Math.max(0, v * v - 2 * g * up))) / g;
  return { height, across: t.move.maxSpeed * airTime };
}

/** Can every hero make this jump with a plain jump (no tricks, no spin dash)? Names who can't. */
export function jumpFailures(j: RouteJump): HeroId[] {
  const m = LEVEL_RULES.jumpMargin;
  return HERO_IDS.filter((h) => {
    // Jumping down only gives more time in the air: count it as level.
    const r = jumpReach(h, Math.max(0, j.up));
    return j.up > r.height * m || j.across > r.across * m;
  });
}

/** Every team that can play: all 15 non-empty sets of heroes. */
export function allTeams(): HeroId[][] {
  const teams: HeroId[][] = [];
  for (let mask = 1; mask < 1 << HERO_IDS.length; mask++) {
    teams.push(HERO_IDS.filter((_, i) => mask & (1 << i)));
  }
  return teams;
}

function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Node ids reachable from `from` using links this team (or everyone, if team is null) can take. */
function reachable(route: Route, from: string, team: HeroId[] | null, skip?: number): Set<string> {
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length > 0) {
    const at = queue.shift() as string;
    route.links.forEach((l, i) => {
      if (i === skip) return;
      if (l.needs && (team === null || !team.includes(l.needs))) return;
      const next = l.from === at ? l.to : !l.oneWay && l.to === at ? l.from : null;
      if (next && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    });
  }
  return seen;
}

/** Shortest path length, m, from `from` to `to` over links open to everyone (Dijkstra). */
function openPathLength(route: Route, from: string, to: string): number {
  const pos = new Map(route.nodes.map((n) => [n.id, n.pos]));
  const best = new Map<string, number>([[from, 0]]);
  const done = new Set<string>();
  for (;;) {
    let at: string | null = null;
    for (const [id, d] of best) if (!done.has(id) && (at === null || d < (best.get(at) ?? Infinity))) at = id;
    if (at === null) return Infinity;
    if (at === to) return best.get(at) ?? Infinity;
    done.add(at);
    const here = best.get(at) ?? 0;
    for (const l of route.links) {
      if (l.needs) continue;
      const next = l.from === at ? l.to : !l.oneWay && l.to === at ? l.from : null;
      if (!next || done.has(next)) continue;
      const a = pos.get(at);
      const b = pos.get(next);
      if (!a || !b) continue;
      const d = here + (l.length ?? dist(a, b));
      if (d < (best.get(next) ?? Infinity)) best.set(next, d);
    }
  }
}

/** Is there ground under this feet position (top of some solid within 0.3 m, inside its footprint)? */
function onGround(p: Vec3, solids: Solid[]): boolean {
  return solids.some((s) => {
    const yaw = ((s.rot?.[1] ?? 0) * Math.PI) / 180;
    const dx = p.x - s.pos.x;
    const dz = p.z - s.pos.z;
    // Into the box's own frame (yaw only: tilted solids are slopes, not floors to stand on here).
    const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    const top = s.pos.y + s.size.y / 2;
    return Math.abs(lx) <= s.size.x / 2 && Math.abs(lz) <= s.size.z / 2 && Math.abs(p.y - top) < 0.3;
  });
}

export function validateLevel(level: Level): string[] {
  const route = level.route;
  if (!route) return ["level has no route map"];
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const n of route.nodes) {
    if (ids.has(n.id)) problems.push(`node "${n.id}" is listed twice`);
    ids.add(n.id);
    if (!onGround(n.pos, level.solids)) problems.push(`node "${n.id}" is not standing on ground`);
  }
  route.links.forEach((l) => {
    for (const end of [l.from, l.to])
      if (!ids.has(end)) problems.push(`link ${l.from}→${l.to}: no node "${end}"`);
  });
  const starts = route.nodes.filter((n) => n.kind === "start");
  const goals = route.nodes.filter((n) => n.kind === "arena");
  if (starts.length !== 1) problems.push(`route needs exactly one start (has ${starts.length})`);
  if (goals.length !== 1) problems.push(`route needs exactly one arena node (has ${goals.length})`);
  if (problems.length > 0) return problems;
  const start = (starts[0] as { id: string }).id;
  const goal = goals[0] as { id: string; pos: Vec3 };
  if (
    level.arena &&
    Math.hypot(goal.pos.x - level.arena.center.x, goal.pos.z - level.arena.center.z) > level.arena.radius
  )
    problems.push(`arena node is outside the arena`);

  // 1. Every team gets from the start to the arena.
  for (const team of allTeams()) {
    if (!reachable(route, start, team).has(goal.id))
      problems.push(`team [${team.join(", ")}] can't reach the arena`);
  }

  // 2. Next to every key there is a way round for everyone.
  route.links.forEach((l, i) => {
    if (!l.needs) return;
    if (!reachable(route, l.from, null, i).has(l.to))
      problems.push(`key ${l.from}→${l.to} (${l.needs}) has no way round for everyone`);
  });

  // 3. Jumps on links for everyone are within every hero's plain jump.
  for (const l of route.links) {
    if (l.needs) continue;
    for (const j of l.jumps ?? []) {
      const who = jumpFailures(j);
      if (who.length > 0)
        problems.push(
          `link ${l.from}→${l.to}: jump up ${j.up} m, across ${j.across} m is too much for ${who.join(", ")}`,
        );
    }
  }

  // 4. Checkpoints: on the level's posts, one right before the arena, none too far apart.
  const posts = (level.objects ?? []).filter((o) => o.kind === "checkpoint").map((o) => o.pos);
  const cps = route.nodes.filter((n) => n.kind === "checkpoint" || n.kind === "start");
  for (const n of cps) {
    if (n.kind === "checkpoint" && !posts.some((p) => dist(p, n.pos) <= LEVEL_RULES.checkpointSnap))
      problems.push(`checkpoint node "${n.id}" has no checkpoint post next to it`);
  }
  const beforeArena = route.links.some((l) => {
    const other = l.to === goal.id ? l.from : l.from === goal.id ? l.to : null;
    return other !== null && route.nodes.find((n) => n.id === other)?.kind === "checkpoint";
  });
  if (!beforeArena) problems.push("no checkpoint right before the arena");
  // Along the open path from the start, each stretch between checkpoints stays short.
  const order = [...cps, goal]
    .map((n) => ({ n, d: openPathLength(route, start, n.id) }))
    .sort((a, b) => a.d - b.d);
  for (let i = 1; i < order.length; i++) {
    const a = order[i - 1];
    const b = order[i];
    if (!a || !b || !Number.isFinite(b.d)) continue;
    if (b.d - a.d > LEVEL_RULES.maxCheckpointGap)
      problems.push(`${Math.round(b.d - a.d)} m without a checkpoint between "${a.n.id}" and "${b.n.id}"`);
  }
  // 5. Spirits (SPEC-0007): every gated part has spirits to spare, and every cage is by a place
  // every team can get to.
  const gates = (level.props ?? []).filter((p) => p.kind === "spiritGate");
  const cages = (level.props ?? []).filter((p) => p.kind === "cage");
  for (const g of gates) {
    const part = g.part ?? 0;
    const sources =
      cages.filter((c) => (c.part ?? 0) === part).length +
      (level.enemies ?? []).filter((e) => e.part === part).length;
    if (sources < tuning.spirits.perGate + LEVEL_RULES.spareSpirits)
      problems.push(
        `part ${part} has ${sources} spirits for a gate of ${tuning.spirits.perGate} (want ${LEVEL_RULES.spareSpirits} spare)`,
      );
  }
  const everyone = allTeams().map((team) => reachable(route, start, team));
  for (const c of cages) {
    const near = route.nodes.filter((n) => Math.hypot(n.pos.x - c.pos.x, n.pos.z - c.pos.z) <= 2.5);
    if (!near.some((n) => everyone.every((seen) => seen.has(n.id))))
      problems.push(`cage at (${c.pos.x}, ${c.pos.z}) is not next to a place every team reaches`);
  }
  return problems;
}
