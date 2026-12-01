import { describe, expect, it } from "vitest";
import { cliffsLevel } from "./cliffs.ts";
import { routeHint, wayToGoal } from "./hint.ts";
import type { Route } from "./types.ts";

const node = (id: string, x: number, z: number, kind?: "start" | "arena") => ({
  id,
  pos: { x, y: 0, z },
  ...(kind ? { kind } : {}),
});

// start → a → b → goal, plus a shortcut a → goal that needs Rubfir.
const route: Route = {
  nodes: [node("start", 0, 0, "start"), node("a", 0, 10), node("b", 10, 10), node("goal", 10, 20, "arena")],
  links: [
    { from: "start", to: "a" },
    { from: "a", to: "b" },
    { from: "b", to: "goal" },
    { from: "a", to: "goal", needs: "rubfir" },
  ],
};
const level = { name: "t", spawn: { x: 0, y: 0, z: 0 }, solids: [], route };

describe("route hint", () => {
  it("counts the way to the arena along links everyone can take", () => {
    const way = wayToGoal(route);
    expect(way.get("goal")?.dist).toBe(0);
    expect(way.get("a")?.next).toBe("b"); // not the Rubfir-only shortcut
    expect(way.get("start")?.dist).toBeCloseTo(30, 5);
  });

  it("points from where the hero stands to the next place on the way", () => {
    expect(routeHint(level, { x: 0, y: 0, z: 1 })).toMatchObject({ x: 0, z: 10 });
    expect(routeHint(level, { x: 0.5, y: 0, z: 9.5 })).toMatchObject({ x: 10, z: 10 });
    expect(routeHint(level, { x: 10, y: 0, z: 19 })).toMatchObject({ x: 10, z: 20 });
  });

  it("has no hint on a level without a route", () => {
    expect(routeHint({ ...level, route: undefined }, { x: 0, y: 0, z: 0 })).toBeNull();
  });

  it("leads from every place on the cliffs to the Raven's arena", () => {
    const way = wayToGoal(cliffsLevel.route as Route);
    for (const n of cliffsLevel.route?.nodes ?? []) {
      expect(way.has(n.id), n.id).toBe(true);
    }
  });
});
