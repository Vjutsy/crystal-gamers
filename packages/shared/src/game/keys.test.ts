import { beforeAll, describe, expect, it } from "vitest";
import { SIM_DT } from "../constants.ts";
import { HERO_IDS, type HeroId } from "../heroes.ts";
import { type InputFrame, NO_INPUT } from "../input.ts";
import type { Level, Prop, Solid } from "../level/types.ts";
import { initPhysics, PhysicsWorld } from "../physics/world.ts";
import { tuning } from "../tuning.ts";
import { createGame, type GameEvent, type GameState, stepGame } from "./game.ts";

const STAND_Y = tuning.capsule.halfHeight + tuning.capsule.radius;
const FLOOR: Solid = { pos: { x: 0, y: -0.5, z: 0 }, size: { x: 120, y: 1, z: 120 }, style: "grass" };

beforeAll(async () => {
  await initPhysics();
});

/** Heroes start at x = 0, 1.5, 3, … on z = 0, facing +Z. */
function setup(heroes: HeroId[], props: Prop[], solids: Solid[] = []) {
  const level: Level = {
    name: "t",
    spawn: { x: 0, y: STAND_Y + 0.05, z: 0 },
    solids: [FLOOR, ...solids],
    props,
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

const up = { aimX: 0, aimZ: 1 };
const gate = (z: number): Prop => ({ kind: "gate", id: "g", pos: { x: 0, y: 0, z } });

describe("cracked wall: Rubfir's heavy blow breaks it at once, anyone else in many blows", () => {
  for (const hero of HERO_IDS) {
    it(`${hero}`, () => {
      const { world, game } = setup([hero], [{ kind: "cracked", pos: { x: 0, y: 0, z: 1.6 } }]);
      play(world, game, () => ({}), 20);
      // One blow: only Rubfir's breaks it.
      play(world, game, (i) => ({ a: { ...up, attack: i < 2 } }), 30);
      expect(game.props[0]?.broken, "after one blow").toBe(hero === "rubfir");
      // Keep swinging: it gives way to anyone in the end (solo play must never get stuck).
      play(world, game, (i) => ({ a: { ...up, attack: i < 600 } }), 600);
      expect(game.props[0]?.broken, "after many blows").toBe(true);
    });
  }
});

describe("heavy plate: only Rubfir's slam presses it", () => {
  for (const hero of HERO_IDS) {
    it(`${hero}`, () => {
      const { world, game } = setup(
        [hero],
        [{ kind: "plate", opens: "g", pos: { x: 0, y: 0, z: 0 } }, gate(6)],
      );
      play(world, game, () => ({}), 20);
      // Jump on the plate and press jump again in the air (the slam for Rubfir).
      play(world, game, (i) => ({ a: { jump: i < 10 || (i >= 16 && i < 22) } }), 90);
      expect(game.props[1]?.broken, "gate open").toBe(hero === "rubfir");
    });
  }
});

describe("lever: any thrown weapon pulls it from a distance (playtest: it seemed dead)", () => {
  for (const hero of HERO_IDS) {
    it(`${hero}`, () => {
      const { world, game } = setup(
        [hero],
        [{ kind: "lever", opens: "g", pos: { x: 0, y: 0, z: 6 } }, gate(-6)],
      );
      play(world, game, () => ({}), 20);
      play(world, game, (i) => ({ a: { ...up, throw: i < 2 } }), 80);
      expect(game.props[1]?.broken, "gate open").toBe(true);
    });
  }
});

describe("lever: a blow up close pulls it too", () => {
  for (const hero of HERO_IDS) {
    it(`${hero}`, () => {
      const { world, game } = setup(
        [hero],
        [{ kind: "lever", opens: "g", pos: { x: 0, y: 0, z: 1.2 } }, gate(-6)],
      );
      play(world, game, () => ({}), 20);
      play(world, game, (i) => ({ a: { ...up, attack: i < 2 } }), 30);
      expect(game.props[1]?.broken, "gate open").toBe(true);
    });
  }
});

describe("totem", () => {
  // Totem 8 m ahead (+Z) shooting back towards the start (-Z).
  const totem: Prop = { kind: "totem", pos: { x: 0, y: 0, z: 8 }, yaw: 180 };

  it("its bolts hurt a hero standing in line", () => {
    const { world, game } = setup(["erl"], [totem]);
    const events = play(world, game, () => ({ a: up }), 240);
    expect(events.some((e) => e.type === "downed" || e.type === "hit" || e.type === "guard")).toBe(true);
  });

  it("Nevetes facing it turns the bolts back and they destroy it", () => {
    const { world, game } = setup(["nevetes"], [totem]);
    const events = play(world, game, () => ({ a: up }), 300);
    expect(events.some((e) => e.type === "reflect")).toBe(true);
    expect(events.some((e) => e.type === "downed" || e.type === "hit" || e.type === "guard")).toBe(false);
    expect(game.props[0]?.broken).toBe(true);
  });

  it("Nevetes also covers a teammate standing behind him", () => {
    // b (Erl) at x = 1.5 would be in line if the totem were there; put the totem in front of Nevetes.
    const { world, game } = setup(["nevetes", "erl"], [totem]);
    const events = play(world, game, () => ({ a: up, b: { moveX: -1 } }), 12);
    events.push(...play(world, game, () => ({ a: up }), 300));
    expect(events.some((e) => (e.type === "hit" || e.type === "downed") && e.hero === "b")).toBe(false);
  });
});

describe("Erl's stuck spear is a platform", () => {
  const wall: Solid = { pos: { x: 0, y: 2, z: 6 }, size: { x: 6, y: 4, z: 1 }, style: "block" };

  it("appears when the spear sticks and goes when it is recalled", () => {
    const { world, game } = setup(["erl"], [], [wall]);
    play(world, game, () => ({}), 20);
    play(world, game, (i) => ({ a: { ...up, throw: i < 2 } }), 60);
    const spear = game.projectiles[0];
    expect(spear?.phase).toBe("stuck");
    const above = { x: 0, y: 3, z: (spear?.pos.z ?? 0) - 0.6 };
    const top = world.raycast(above, { x: 0, y: -1, z: 0 }, 5);
    expect(3 - (top?.dist ?? 99)).toBeGreaterThan(0.7); // the spear, not the floor
    play(world, game, (i) => ({ a: { throw: i < 2 } }), 5);
    const after = world.raycast(above, { x: 0, y: -1, z: 0 }, 5);
    expect(3 - (after?.dist ?? 99)).toBeLessThan(0.1); // floor again
  });

  it("a teammate dropped onto it stands on it", () => {
    const { world, game } = setup(["erl", "rubfir"], [], [wall]);
    play(world, game, () => ({}), 20);
    play(world, game, (i) => ({ a: { ...up, throw: i < 2 } }), 60);
    const spear = game.projectiles[0];
    const b = game.heroes.b;
    if (!spear || !b) throw new Error("setup");
    b.mover = { ...b.mover, pos: { x: 0, y: spear.pos.y + 2, z: spear.pos.z - 0.6 }, grounded: false };
    play(world, game, () => ({}), 60);
    expect(b.mover.grounded).toBe(true);
    expect(b.mover.pos.y - 1.2).toBeGreaterThan(spear.pos.y - 0.3); // feet on the spear (Rubfir stands 1.2)
  });
});

describe("Emi's whip pulls teammates", () => {
  it("a hooked teammate flies towards Emi", () => {
    // a = Emi at x 0, b = Nevetes moved 6 m ahead.
    const { world, game } = setup(["emi", "nevetes"], []);
    const b = game.heroes.b;
    if (!b) throw new Error("setup");
    b.mover = { ...b.mover, pos: { ...b.mover.pos, x: 0, z: 6 } };
    play(world, game, () => ({}), 20);
    const z0 = game.heroes.b?.mover.pos.z ?? 0;
    play(world, game, (i) => ({ a: { ...up, throw: i < 2 } }), 40);
    expect(game.heroes.b?.mover.pos.z ?? 99).toBeLessThan(z0 - 2);
  });
});
