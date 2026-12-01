import { beforeAll, describe, expect, it } from "vitest";
import { SIM_DT } from "../constants.ts";
import { HERO_IDS, type HeroId } from "../heroes.ts";
import { type InputFrame, NO_INPUT } from "../input.ts";
import type { EnemySpawn, Level, Solid } from "../level/types.ts";
import { initPhysics, PhysicsWorld } from "../physics/world.ts";
import { tuning } from "../tuning.ts";
import { createGame, type GameEvent, type GameState, stepGame } from "./game.ts";

const STAND_Y = tuning.capsule.halfHeight + tuning.capsule.radius;
const FLOOR: Solid = { pos: { x: 0, y: -0.5, z: 0 }, size: { x: 120, y: 1, z: 120 }, style: "grass" };
const R = tuning.enemies.runner;

beforeAll(async () => {
  await initPhysics();
});

/** Heroes start at x = 0, 1.5, 3, … on z = 0. */
function setup(heroes: HeroId[], enemies: EnemySpawn[], solids: Solid[] = [FLOOR]) {
  const level: Level = { name: "t", spawn: { x: 0, y: STAND_Y + 0.05, z: 0 }, solids, enemies };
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

const runner = (x: number, z: number, y = 0): EnemySpawn => ({ kind: "runner", pos: { x, y, z } });
const first = (g: GameState) => {
  const r = g.enemies[0];
  if (!r) throw new Error("no runner");
  return r;
};

describe("runner", () => {
  it("waits while nobody is near", () => {
    const { world, game } = setup(["rubfir"], [runner(0, R.noticeRadius + 3)]);
    play(world, game, () => ({}), 120);
    expect(first(game).chasing).toBeNull();
    expect(first(game).pos.z).toBeCloseTo(R.noticeRadius + 3, 3);
  });

  it("runs at a hero who comes close and knocks the crystals out of them", () => {
    const { world, game } = setup(["erl"], [runner(0, 6)]);
    const h = game.heroes.a;
    if (!h) throw new Error();
    h.crystals = 5;
    play(world, game, () => ({}), 10);
    expect(first(game).chasing).toBe("a");
    const events = play(world, game, () => ({}), 160);
    expect(events.some((e) => e.type === "hit" && e.hero === "a")).toBe(true);
    expect(h.crystals).toBe(0);
  });

  it("chases the nearest hero", () => {
    const { world, game } = setup(["rubfir", "nevetes", "erl"], [runner(3.5, 5)]);
    play(world, game, () => ({}), 5);
    expect(first(game).chasing).toBe("c"); // erl, at x = 3
  });

  for (const hero of HERO_IDS) {
    it(`goes down from ${hero}'s swing and from ${hero}'s throw`, () => {
      const swing = setup([hero], [runner(0, 2)]);
      play(swing.world, swing.game, (i) => ({ a: { aimX: 0, aimZ: 1, attack: i < 60 } }), 60);
      expect(first(swing.game).alive).toBe(false);

      const toss = setup([hero], [runner(0, 7)]);
      play(toss.world, toss.game, (i) => ({ a: { aimX: 0, aimZ: 1, throw: i < 2 } }), 30);
      expect(first(toss.game).alive).toBe(false);
    });
  }

  it("goes down when a hero lands on it, and the hero bounces up", () => {
    const { world, game } = setup(["nevetes"], [runner(0, 0)]);
    const h = game.heroes.a;
    if (!h) throw new Error();
    // Drop the hero from above the runner.
    h.mover = { ...h.mover, pos: { x: 0, y: 4, z: 0.1 }, vel: { x: 0, y: -5, z: 0 }, grounded: false };
    const events = play(world, game, () => ({}), 40);
    expect(first(game).alive).toBe(false);
    expect(events.some((e) => e.type === "stomp")).toBe(true);
    expect(events.some((e) => e.type === "hit" || e.type === "downed")).toBe(false);
  });

  it("goes down from a spin dash", () => {
    const { world, game } = setup(["emi"], [runner(0, 9)]);
    // Charge, then release: dash up the screen at it.
    const events = play(world, game, (i) => ({ a: { moveZ: i > 20 ? 1 : 0, spin: i < 20 } }), 90);
    expect(first(game).alive).toBe(false);
    expect(events.some((e) => e.type === "hit" || e.type === "downed")).toBe(false);
  });

  it("goes down from Rubfir's slam nearby", () => {
    const { world, game } = setup(["rubfir"], [runner(2, 0)]);
    // Jump, then slam right away (the runner has barely moved).
    play(world, game, (i) => ({ a: { jump: i === 0 || i === 12 } }), 60);
    expect(first(game).alive).toBe(false);
  });

  it("cannot follow a hero up onto a ledge", () => {
    const ledge: Solid = { pos: { x: 0, y: 0.5, z: -3 }, size: { x: 6, y: 1, z: 4 }, style: "block" };
    const { world, game } = setup(["rubfir"], [runner(0, 5)], [FLOOR, ledge]);
    const h = game.heroes.a;
    if (!h) throw new Error();
    h.mover = { ...h.mover, pos: { ...h.mover.pos, y: 1 + STAND_Y + 0.05, z: -3 } };
    const events = play(world, game, () => ({}), 240);
    expect(first(game).alive).toBe(true);
    expect(first(game).pos.y).toBeLessThan(0.1);
    expect(events.some((e) => e.type === "hit")).toBe(false);
  });

  it("falls off an edge and is gone", () => {
    const floor: Solid = { pos: { x: 0, y: -0.5, z: 0 }, size: { x: 10, y: 1, z: 10 }, style: "grass" };
    const { world, game } = setup(["rubfir"], [runner(0, 4.6, 0)], [floor]);
    const r = first(game);
    r.yaw = 0; // facing +Z, off the edge
    r.chasing = null;
    // Push it over the edge by hand.
    r.pos.z = 5.6;
    play(world, game, () => ({}), 200);
    expect(first(game).alive).toBe(false);
  });

  it("comes back to its spot later, if nobody stands there", () => {
    const { world, game } = setup(["rubfir"], [runner(0, 2)]);
    play(world, game, (i) => ({ a: { aimX: 0, aimZ: 1, attack: i < 20 } }), 20);
    expect(first(game).alive).toBe(false);
    // Hero walks away (down the screen) and waits.
    play(world, game, (i) => ({ a: { moveZ: i < 120 ? -1 : 0 } }), Math.ceil(R.respawnTime / SIM_DT) + 60);
    expect(first(game).alive).toBe(true);
    expect(first(game).pos.z).toBeCloseTo(2, 1);
  });

  it("is deterministic", () => {
    const run = () => {
      const { world, game } = setup(["erl", "emi"], [runner(-2, 8), runner(3, 9), runner(0, 12)]);
      play(world, game, (i) => ({ a: { moveX: i % 50 < 25 ? 1 : -1 }, b: { moveZ: 0.5 } }), 300);
      return JSON.stringify(game.enemies);
    };
    expect(run()).toBe(run());
  });
});
