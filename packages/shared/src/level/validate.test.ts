import { describe, expect, it } from "vitest";
import { HERO_IDS } from "../heroes.ts";
import type { Level, Route, RouteLink } from "./types.ts";
import { allTeams, jumpFailures, jumpReach, validateLevel } from "./validate.ts";

const FLOOR = { pos: { x: 0, y: -0.5, z: 50 }, size: { x: 40, y: 1, z: 120 }, style: "grass" as const };
const at = (z: number) => ({ x: 0, y: 0, z });

/** Start → cp1 → (key or way round) → cp2 → arena, all on one long floor. */
function level(over: Partial<Route> = {}, extraLinks: RouteLink[] = []): Level {
  const route: Route = {
    nodes: [
      { id: "start", pos: at(0), kind: "start" },
      { id: "cp1", pos: at(20), kind: "checkpoint" },
      { id: "wall", pos: at(30) },
      { id: "cp2", pos: at(40), kind: "checkpoint" },
      { id: "arena", pos: at(60), kind: "arena" },
    ],
    links: [
      { from: "start", to: "cp1", jumps: [{ up: 0.8, across: 2 }] },
      { from: "cp1", to: "wall" },
      { from: "wall", to: "cp2", needs: "rubfir" },
      { from: "wall", to: "cp2", length: 40, jumps: [{ up: 0, across: 3 }] },
      { from: "cp2", to: "arena" },
      ...extraLinks,
    ],
    ...over,
  };
  return {
    name: "t",
    spawn: { x: 0, y: 1, z: 0 },
    solids: [FLOOR],
    objects: [
      { kind: "checkpoint", pos: at(20) },
      { kind: "checkpoint", pos: at(40) },
    ],
    route,
  };
}

describe("level validator", () => {
  it("knows all 15 possible teams", () => {
    const teams = allTeams();
    expect(teams).toHaveLength(15);
    expect(teams).toContainEqual([...HERO_IDS]);
    for (const h of HERO_IDS) expect(teams).toContainEqual([h]);
  });

  it("works out jump reach from each hero's numbers", () => {
    for (const h of HERO_IDS) {
      const r = jumpReach(h, 0);
      expect(r.height).toBeGreaterThan(1);
      expect(r.across).toBeGreaterThan(4);
      expect(jumpReach(h, r.height * 0.9).across).toBeLessThan(r.across);
    }
    // Rubfir is the heaviest: the lowest jump; Erl floats the highest.
    const heights = Object.fromEntries(HERO_IDS.map((h) => [h, jumpReach(h, 0).height]));
    expect(Math.min(...Object.values(heights))).toBe(heights.rubfir);
    expect(Math.max(...Object.values(heights))).toBe(heights.erl);
  });

  it("passes a level every team can finish", () => {
    expect(validateLevel(level())).toEqual([]);
  });

  it("finds teams that get stuck at a key with no way round", () => {
    const l = level();
    l.route = { ...(l.route as Route), links: (l.route as Route).links.filter((k) => k.length !== 40) };
    const problems = validateLevel(l);
    expect(problems).toContain("key wall→cp2 (rubfir) has no way round for everyone");
    expect(problems).toContain("team [nevetes] can't reach the arena");
    expect(problems.some((p) => p.includes("[rubfir]"))).toBe(false);
  });

  it("finds a jump the weakest jumper can't make", () => {
    const tooHigh = jumpReach("rubfir", 0).height;
    const l = level();
    const links = (l.route as Route).links.map((k) =>
      k.from === "start" ? { ...k, jumps: [{ up: tooHigh, across: 1 }] } : k,
    );
    l.route = { ...(l.route as Route), links };
    const problems = validateLevel(l);
    expect(problems.some((p) => p.startsWith("link start→cp1") && p.includes("rubfir"))).toBe(true);
    expect(jumpFailures({ up: tooHigh, across: 1 })).not.toContain("erl");
  });

  it("doesn't check jumps behind a key (the key does the work)", () => {
    const l = level({}, [{ from: "cp1", to: "cp2", needs: "erl", jumps: [{ up: 5, across: 2 }] }]);
    expect(validateLevel(l)).toEqual([]);
  });

  it("wants a checkpoint post at each checkpoint, one right before the arena, and none too far apart", () => {
    const noPost = level();
    noPost.objects = [{ kind: "checkpoint", pos: at(20) }];
    expect(validateLevel(noPost)).toContain('checkpoint node "cp2" has no checkpoint post next to it');

    const far = level();
    const r = far.route as Route;
    far.route = {
      nodes: r.nodes,
      links: r.links.map((k) => (k.from === "cp2" ? { ...k, length: 500 } : k)),
    };
    expect(validateLevel(far).some((p) => p.includes('between "cp2" and "arena"'))).toBe(true);

    const noneBefore = level();
    const r2 = noneBefore.route as Route;
    noneBefore.route = {
      nodes: r2.nodes,
      links: [...r2.links.filter((k) => k.to !== "arena"), { from: "wall", to: "arena" }],
    };
    expect(validateLevel(noneBefore)).toContain("no checkpoint right before the arena");
  });

  it("wants every place on the map to stand on ground", () => {
    const l = level();
    const r = l.route as Route;
    l.route = {
      ...r,
      nodes: r.nodes.map((n) => (n.id === "wall" ? { ...n, pos: { x: 100, y: 0, z: 30 } } : n)),
    };
    expect(validateLevel(l)).toContain('node "wall" is not standing on ground');
  });

  it("wants each spirit gate's part to have spirits to spare, and cages by places everyone reaches", () => {
    const base = level();
    const cage = (x: number, z: number) => ({ kind: "cage" as const, pos: { x, y: 0, z }, part: 0 });
    const gate = { kind: "spiritGate" as const, pos: at(45), part: 0, width: 6 };
    // Too few: 2 cages for a gate of 5.
    const few = validateLevel({ ...base, props: [gate, cage(0, 20), cage(0, 40)] });
    expect(few.some((p) => p.includes("part 0 has 2 spirits"))).toBe(true);
    // Enough (5 + 2), counting runners; one cage far from any place on the map.
    const runners = Array.from({ length: 4 }, (_, i) => ({
      kind: "runner" as const,
      pos: at(10 + i),
      part: 0,
    }));
    const ok = validateLevel({
      ...base,
      enemies: runners,
      props: [gate, cage(0, 20), cage(0, 40), cage(15, 30)],
    });
    expect(ok.some((p) => p.includes("spirits for a gate"))).toBe(false);
    expect(ok.some((p) => p.includes("cage at (15, 30)"))).toBe(true);
  });

  it("treats one-way drops as one-way", () => {
    const l = level({}, []);
    const r = l.route as Route;
    // The only way on is a drop from cp2 back to cp1: nobody gets past the wall without Rubfir.
    l.route = {
      nodes: r.nodes,
      links: [
        ...r.links.filter((k) => !(k.from === "wall" && k.to === "cp2" && !k.needs)),
        { from: "cp2", to: "wall", oneWay: true },
      ],
    };
    expect(validateLevel(l)).toContain("team [erl] can't reach the arena");
  });
});
