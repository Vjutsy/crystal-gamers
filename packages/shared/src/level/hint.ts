import type { Vec3 } from "../math.ts";
import type { Level, Route } from "./types.ts";

/** For one place on the route map: how far it is to the goal, and the next place on the way. */
export interface WayStep {
  dist: number;
  /** Next place on the way (null at the goal itself). */
  next: string | null;
}

/**
 * Shortest way from every place on the route map to the level's goal (the arena node),
 * over the links everyone can take (no hero keys: those are shortcuts for one hero, and the
 * validator proves there is always a way round them). One-way links are followed one way.
 */
export function wayToGoal(route: Route): Map<string, WayStep> {
  const pos = new Map(route.nodes.map((n) => [n.id, n.pos]));
  const goal = route.nodes.find((n) => n.kind === "arena") ?? route.nodes[route.nodes.length - 1];
  const out = new Map<string, WayStep>();
  if (!goal) return out;
  // Edges reversed: who can reach `to` directly, and at what cost.
  const into = new Map<string, { from: string; cost: number }[]>();
  const add = (from: string, to: string, cost: number) => {
    const list = into.get(to) ?? [];
    list.push({ from, cost });
    into.set(to, list);
  };
  for (const l of route.links) {
    if (l.needs) continue;
    const a = pos.get(l.from);
    const b = pos.get(l.to);
    if (!a || !b) continue;
    const cost = l.length ?? Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    add(l.from, l.to, cost);
    if (!l.oneWay) add(l.to, l.from, cost);
  }
  // Dijkstra from the goal backwards (the maps are small: a plain scan is plenty).
  out.set(goal.id, { dist: 0, next: null });
  const done = new Set<string>();
  for (;;) {
    let cur: string | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const [id, s] of out) {
      if (!done.has(id) && s.dist < best) {
        best = s.dist;
        cur = id;
      }
    }
    if (cur === null) break;
    done.add(cur);
    for (const e of into.get(cur) ?? []) {
      const d = best + e.cost;
      const old = out.get(e.from);
      if (!old || d < old.dist) out.set(e.from, { dist: d, next: cur });
    }
  }
  return out;
}

const cache = new WeakMap<Route, Map<string, WayStep>>();

/**
 * Where to head next from `feet`: the place after the nearest one on the way to the goal
 * (or the goal itself once there). Null when the level has no route map.
 * Height differences count double when finding the nearest place, so a ledge right above
 * or below is not mistaken for the spot the hero stands on.
 */
export function routeHint(level: Pick<Level, "route">, feet: Vec3): Vec3 | null {
  const route = level.route;
  if (!route || route.nodes.length === 0) return null;
  let way = cache.get(route);
  if (!way) {
    way = wayToGoal(route);
    cache.set(route, way);
  }
  let nearest: string | null = null;
  let best = Number.POSITIVE_INFINITY;
  for (const n of route.nodes) {
    if (!way.has(n.id)) continue;
    const d = Math.hypot(n.pos.x - feet.x, (n.pos.y - feet.y) * 2, n.pos.z - feet.z);
    if (d < best) {
      best = d;
      nearest = n.id;
    }
  }
  if (nearest === null) return null;
  const target = way.get(nearest)?.next ?? nearest;
  return route.nodes.find((n) => n.id === target)?.pos ?? null;
}
