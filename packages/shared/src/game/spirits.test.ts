import { beforeAll, describe, expect, it } from "vitest";
import { SIM_DT } from "../constants.ts";
import type { HeroId } from "../heroes.ts";
import { type InputFrame, NO_INPUT } from "../input.ts";
import type { EnemySpawn, Level, LevelObject, Prop, Solid } from "../level/types.ts";
import { initPhysics, PhysicsWorld } from "../physics/world.ts";
import { tuning } from "../tuning.ts";
import { createGame, type GameEvent, type GameState, stepGame } from "./game.ts";
import { spiritTarget } from "./spirits.ts";

const STAND_Y = tuning.capsule.halfHeight + tuning.capsule.radius;
const FLOOR: Solid = { pos: { x: 0, y: -0.5, z: 0 }, size: { x: 120, y: 1, z: 120 }, style: "grass" };
const S = tuning.spirits;

beforeAll(async () => {
  await initPhysics();
});

function setup(
  heroes: HeroId[],
  props: Prop[],
  extra: { enemies?: EnemySpawn[]; objects?: LevelObject[] } = {},
) {
  const level: Level = {
    name: "t",
    spawn: { x: 0, y: STAND_Y + 0.05, z: 0 },
    solids: [FLOOR],
    props,
    ...extra,
  };
  const world = new PhysicsWorld(level);
  const ids = heroes.map((_, i) => "abcd"[i] ?? "x");
  const game = createGame(world, level, ids, heroes);
  return { world, game };
}

type Inputs = Record<string, Partial<InputFrame>>;
function play(world: PhysicsWorld, game: GameState, at: (t: number) => Inputs, ticks: number) {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const raw = at(i);
    const inputs = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, { ...NO_INPUT, ...v }]));
    events.push(...stepGame(world, game, inputs, SIM_DT));
  }
  return events;
}

const cage = (x: number, z: number, part = 0): Prop => ({ kind: "cage", pos: { x, y: 0, z }, part });
const gate = (z: number, part = 0): Prop => ({
  kind: "spiritGate",
  pos: { x: 0, y: 0, z },
  part,
  width: 6,
});
const up = { aimX: 0, aimZ: 1 };
const hero = (g: GameState, id = "a") => {
  const h = g.heroes[id];
  if (!h) throw new Error("no hero");
  return h;
};
/** Put hero `id` with its feet at (x, z). */
function place(g: GameState, x: number, z: number, id = "a") {
  const h = hero(g, id);
  h.mover = { ...h.mover, pos: { x, y: STAND_Y + 0.05, z }, vel: { x: 0, y: 0, z: 0 } };
}

describe("spirits (SPEC-0007)", () => {
  it("a cage breaks under any blow and lets its spirit out", () => {
    const { world, game } = setup(["nevetes"], [cage(0, 1.6), gate(30)]);
    expect(game.spirits).toHaveLength(1);
    expect(game.spirits[0]?.state).toBe("held");
    const ev = play(world, game, (i) => ({ a: { ...up, attack: i < 2 } }), 30);
    expect(game.props[0]?.broken).toBe(true);
    expect(ev.some((e) => e.type === "spiritFreed")).toBe(true);
    expect(game.spirits[0]?.state).not.toBe("held");
  });

  it("a beaten runner lets its spirit out", () => {
    const { world, game } = setup(["rubfir"], [gate(30)], {
      enemies: [{ kind: "runner", pos: { x: 0, y: 0, z: 2 }, part: 0 }],
    });
    expect(game.spirits).toHaveLength(1);
    play(world, game, (i) => ({ a: { ...up, attack: i < 20 } }), 20);
    expect(game.enemies[0]?.alive).toBe(false);
    expect(game.spirits[0]?.state).not.toBe("held");
  });

  it("a free spirit joins the hero who touches it and follows them", () => {
    const { world, game } = setup(["erl"], [cage(0, 1.6), gate(30)]);
    play(world, game, (i) => ({ a: { ...up, attack: i < 2 } }), 30);
    // Walk through where the cage was.
    play(world, game, () => ({ a: { moveZ: 1 } }), 30);
    const s = game.spirits[0];
    expect(s?.state).toBe("following");
    expect(s?.carrier).toBe("a");
    // It keeps up with the hero.
    play(world, game, () => ({ a: { moveX: 1 } }), 90);
    const h = hero(game);
    expect(Math.hypot((s?.pos.x ?? 0) - h.mover.pos.x, (s?.pos.z ?? 0) - h.mover.pos.z)).toBeLessThan(2.5);
  });

  it("a hit scatters the hero's spirits (even one the guard took)", () => {
    const { world, game } = setup(["erl"], [cage(0, 1.6), gate(30)], {
      objects: [{ kind: "spikes", pos: { x: 0, y: 0, z: 6 }, length: 1, width: 4, yaw: 0 }],
    });
    play(world, game, (i) => ({ a: { ...up, attack: i < 2 } }), 30);
    play(world, game, () => ({ a: { moveZ: 1 } }), 30);
    expect(game.spirits[0]?.state).toBe("following");
    const ev = play(world, game, () => ({ a: { moveZ: 1 } }), 60);
    expect(ev.some((e) => e.type === "guard" || e.type === "hit")).toBe(true);
    expect(ev.some((e) => e.type === "spiritsScattered")).toBe(true);
    expect(game.spirits[0]?.state).toBe("free");
    expect(game.spirits[0]?.carrier).toBeNull();
  });

  it("a scattered spirit drifts back to where it was freed", () => {
    const { world, game } = setup(["erl"], [cage(0, 1.6), gate(30)]);
    play(world, game, (i) => ({ a: { ...up, attack: i < 2 } }), 30);
    const s = game.spirits[0];
    if (!s?.home) throw new Error("no home");
    // Pretend it was thrown 3 m away, and the hero walked off.
    place(game, 20, 0);
    s.pos = { x: s.home.x + 3, y: s.home.y, z: s.home.z };
    play(world, game, () => ({}), Math.ceil(4 / S.returnSpeed / SIM_DT));
    expect(Math.hypot(s.pos.x - s.home.x, s.pos.z - s.home.z)).toBeLessThan(0.2);
  });

  it("brought to the gate, spirits fly in; the gate opens on the last one", () => {
    const n = S.perGate;
    const cages = Array.from({ length: n }, (_, i) => cage(-4 + i * 2, 1.6));
    const { world, game } = setup(["erl"], [...cages, gate(12)]);
    const g = game.props[n];
    // Free every spirit and gather them.
    for (const s of game.spirits) {
      s.state = "free";
      s.home = { ...s.pos };
    }
    // Step up to each cage (in front of it: cages are solid).
    for (let i = 0; i < n; i++) {
      place(game, -4 + i * 2, 0.6);
      play(world, game, () => ({}), 3);
    }
    expect(game.spirits.map((s) => s.state)).toEqual(Array(n).fill("following"));
    expect(g?.broken).toBe(false);
    place(game, 0, 9);
    const ev = play(world, game, () => ({}), 60);
    expect(g?.count).toBe(n);
    expect(game.spirits.every((s) => s.state === "delivered")).toBe(true);
    expect(g?.broken).toBe(true);
    expect(ev.some((e) => e.type === "spiritGateOpen")).toBe(true);
  });

  it("a hero who goes down sends their spirits back home; delivered ones stay", () => {
    const { world, game } = setup(["erl"], [cage(0, 1.6), cage(4, 1.6), gate(12)]);
    for (const s of game.spirits) {
      s.state = "free";
      s.home = { ...s.pos };
    }
    place(game, 0, 0.6);
    play(world, game, () => ({}), 3);
    place(game, 0, 9);
    play(world, game, () => ({}), 30);
    expect(game.spirits[0]?.state).toBe("delivered");
    place(game, 4, 0.6);
    play(world, game, () => ({}), 3);
    expect(game.spirits[1]?.state).toBe("following");
    hero(game).guard = 999;
    hero(game).downed = 1; // as if a hit with nothing left
    play(world, game, () => ({}), 2);
    expect(game.spirits[1]?.state).toBe("free");
    expect(game.spirits[1]?.pos.x).toBeCloseTo(4, 1);
    expect(game.spirits[0]?.state).toBe("delivered");
  });

  it("a hero who falls and comes back at the checkpoint sends their spirits home", () => {
    const { world, game } = setup(["erl"], [cage(4, 1.6), gate(30)]);
    const s = game.spirits[0];
    if (!s) throw new Error("setup");
    s.state = "free";
    s.home = { ...s.pos };
    place(game, 4, 0.6);
    play(world, game, () => ({}), 3);
    expect(s.state).toBe("following");
    // Off the edge of the floor, into the void.
    place(game, 70, 0);
    hero(game).mover = { ...hero(game).mover, pos: { x: 70, y: -5, z: 0 } };
    const ev = play(world, game, () => ({}), 200);
    expect(ev.some((e) => e.type === "respawn")).toBe(true);
    expect(s.state).toBe("free");
    expect(s.pos.x).toBeCloseTo(4, 1);
  });

  it("only spirits of the gate's own part fly into it", () => {
    const { world, game } = setup(["erl"], [cage(0, 1.6, 1), gate(12, 0)]);
    // The cage's part (1) has no gate here: no spirit is made for it.
    expect(game.spirits).toHaveLength(0);
    play(world, game, () => ({}), 2);
  });

  it("points the way: to the nearest spirit source while spirits are missing, then along the route", () => {
    const { game } = setup(["erl"], [cage(-6, 1.6), cage(5, 3), gate(12)]);
    const t = spiritTarget(game.spirits, game.props, { x: 0, y: 0, z: 0 });
    expect(t).toMatchObject({ x: 5, z: 3 });
    for (const s of game.spirits) s.state = "delivered";
    const g = game.props[2];
    if (g) g.count = S.perGate;
    expect(spiritTarget(game.spirits, game.props, { x: 0, y: 0, z: 0 })).toBeNull();
  });

  it("is deterministic", () => {
    const run = () => {
      const { world, game } = setup(["erl", "emi"], [cage(0, 1.6), cage(2, 3), gate(12)], {
        enemies: [{ kind: "runner", pos: { x: -3, y: 0, z: 6 }, part: 0 }],
      });
      play(
        world,
        game,
        (i) => ({ a: { ...up, attack: i % 20 < 2, moveZ: i % 60 < 30 ? 1 : -1 }, b: { moveX: 0.5 } }),
        300,
      );
      return JSON.stringify(game.spirits);
    };
    expect(run()).toBe(run());
  });
});
