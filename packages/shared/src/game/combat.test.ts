import { beforeAll, describe, expect, it } from "vitest";
import { SIM_DT } from "../constants.ts";
import { type HeroId, heroes } from "../heroes.ts";
import { type InputFrame, NO_INPUT } from "../input.ts";
import type { Level, Prop, Solid } from "../level/types.ts";
import { initPhysics, PhysicsWorld } from "../physics/world.ts";
import { tuning } from "../tuning.ts";
import { CRATE_HP } from "./combat.ts";
import { createGame, type GameEvent, type GameState, stepGame } from "./game.ts";

const STAND_Y = tuning.capsule.halfHeight + tuning.capsule.radius;
const FLOOR: Solid = { pos: { x: 0, y: -0.5, z: 0 }, size: { x: 120, y: 1, z: 120 }, style: "grass" };

beforeAll(async () => {
  await initPhysics();
});

/** One hero (at the origin, facing +Z) and some props / extra walls. */
function setup(hero: HeroId, props: Prop[], solids: Solid[] = []) {
  const level: Level = {
    name: "t",
    spawn: { x: 0, y: STAND_Y + 0.05, z: 0 },
    solids: [FLOOR, ...solids],
    props,
  };
  const world = new PhysicsWorld(level);
  const game = createGame(world, level, ["a"], [hero]);
  return { world, game };
}

function play(
  world: PhysicsWorld,
  game: GameState,
  inputAt: (t: number) => Partial<InputFrame>,
  ticks: number,
) {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks; i++)
    events.push(...stepGame(world, game, { a: { ...NO_INPUT, ...inputAt(i) } }, SIM_DT));
  return events;
}

const aimZ = { aimX: 0, aimZ: 1 };
const crate = (x: number, z: number): Prop => ({ kind: "crate", pos: { x, y: 0, z } });
const dummy = (x: number, z: number): Prop => ({ kind: "dummy", pos: { x, y: 0, z } });

describe("melee (left click)", () => {
  it("hits a dummy in front, within reach, and not one behind", () => {
    const { world, game } = setup("erl", [dummy(0, 2.4), dummy(0, -2)]);
    play(world, game, () => ({}), 20);
    const events = play(world, game, (i) => ({ ...aimZ, attack: i < 2 }), 10);
    const hits = events.filter((e) => e.type === "propHit").map((e) => (e.type === "propHit" ? e.prop : -1));
    expect(hits).toEqual([0]);
  });

  it("Rubfir breaks a crate with one punch; Nevetes needs three bashes", () => {
    for (const [hero, swings] of [
      ["rubfir", 1],
      ["nevetes", CRATE_HP],
    ] as const) {
      const { world, game } = setup(hero, [crate(0, 1.6)]);
      play(world, game, () => ({}), 20);
      const cd = heroes[hero].weapon.melee.cooldown;
      // Hold the button just long enough for `swings` swings.
      const ticks = Math.ceil(((swings - 1) * cd) / SIM_DT) + 3;
      play(world, game, (i) => ({ ...aimZ, attack: i < ticks }), ticks + 5);
      expect(game.props[0]?.broken, hero).toBe(true);
    }
  });

  it("a broken crate no longer blocks the way", () => {
    const wall = crate(0, 2);
    const { world, game } = setup("rubfir", [wall]);
    play(world, game, () => ({ moveZ: 1 }), 60);
    expect(game.heroes.a?.mover.pos.z).toBeLessThan(1.6);
    play(world, game, (i) => ({ ...aimZ, attack: i < 2 }), 10);
    play(world, game, () => ({ moveZ: 1 }), 60);
    expect(game.heroes.a?.mover.pos.z).toBeGreaterThan(3);
  });
});

describe("thrown weapon (right click)", () => {
  it("Rubfir's gauntlet flies out, hits a far dummy and comes back", () => {
    const { world, game } = setup("rubfir", [dummy(0, 8)]);
    play(world, game, () => ({}), 20);
    const events = play(world, game, (i) => ({ ...aimZ, throw: i < 2 }), 120);
    expect(events.some((e) => e.type === "propHit" && e.prop === 0)).toBe(true);
    expect(game.projectiles).toHaveLength(0); // caught again
  });

  it("only one thrown weapon at a time", () => {
    const { world, game } = setup("nevetes", []);
    play(world, game, () => ({}), 20);
    play(world, game, (i) => ({ ...aimZ, throw: i % 4 < 2 }), 20);
    expect(game.projectiles).toHaveLength(1);
  });

  it("Erl's spear sticks in a wall and comes back on a second right click", () => {
    const wall: Solid = { pos: { x: 0, y: 2, z: 7 }, size: { x: 6, y: 4, z: 1 }, style: "block" };
    const { world, game } = setup("erl", [], [wall]);
    play(world, game, () => ({}), 20);
    play(world, game, (i) => ({ ...aimZ, throw: i < 2 }), 90);
    const spear = game.projectiles[0];
    expect(spear?.phase).toBe("stuck");
    expect(spear?.pos.z).toBeGreaterThan(6);
    expect(spear?.pos.z).toBeLessThan(6.6);
    play(world, game, (i) => ({ throw: i < 2 }), 90);
    expect(game.projectiles).toHaveLength(0);
  });

  it("thrown weapons break crates too", () => {
    const { world, game } = setup("rubfir", [crate(0, 6)]);
    play(world, game, () => ({}), 20);
    play(world, game, (i) => ({ ...aimZ, throw: i < 2 }), 60);
    expect(game.props[0]?.broken).toBe(true);
  });
});

describe("movement tricks against crates", () => {
  it("Emi's spin dash rams through a crate and keeps rolling", () => {
    const { world, game } = setup("emi", [crate(0, 4)]);
    play(world, game, () => ({}), 20);
    // Face +Z, charge, release.
    play(world, game, (i) => ({ moveZ: i < 5 ? 1 : 0, spin: i >= 5 && i < 40 }), 41);
    play(world, game, () => ({}), 40);
    expect(game.props[0]?.broken).toBe(true);
    expect(game.heroes.a?.mover.pos.z).toBeGreaterThan(6);
  });

  it("other heroes' spin dash just bumps into it", () => {
    const { world, game } = setup("nevetes", [crate(0, 4)]);
    play(world, game, () => ({}), 20);
    play(world, game, (i) => ({ moveZ: i < 5 ? 1 : 0, spin: i >= 5 && i < 40 }), 41);
    play(world, game, () => ({}), 40);
    expect(game.props[0]?.broken).toBe(false);
  });

  it("Rubfir's slam breaks crates around the landing", () => {
    const { world, game } = setup("rubfir", [crate(2, 0), crate(0, 8)]);
    play(world, game, () => ({}), 20);
    play(world, game, (i) => ({ jump: i < 10 || (i >= 16 && i < 20) }), 80);
    expect(game.props[0]?.broken).toBe(true);
    expect(game.props[1]?.broken).toBe(false);
  });
});
