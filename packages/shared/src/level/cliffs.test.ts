import { beforeAll, describe, expect, it } from "vitest";
import { SIM_DT } from "../constants.ts";
import { createGame, stepGame } from "../game/game.ts";
import { HERO_IDS, heroTuning, standHeight } from "../heroes.ts";
import { NO_INPUT } from "../input.ts";
import { initPhysics, PhysicsWorld } from "../physics/world.ts";
import { cliffsLevel } from "./cliffs.ts";
import { rotateY, SCREEN_YAW_DEG } from "./orient.ts";
import { jumpFailures, validateLevel } from "./validate.ts";

describe("Cliffs over the sea", () => {
  it("has every jump on the shared way within every hero's plain jump", () => {
    for (const l of cliffsLevel.route?.links ?? []) {
      if (l.needs) continue;
      for (const j of l.jumps ?? []) expect(jumpFailures(j), `${l.from}→${l.to}`).toEqual([]);
    }
  });

  it("puts every place on the route map on ground, and has a checkpoint post at each checkpoint", () => {
    const problems = validateLevel(cliffsLevel).filter(
      (p) =>
        p.includes("not standing on ground") ||
        p.includes("checkpoint post") ||
        p.includes("is listed twice"),
    );
    expect(problems).toEqual([]);
  });

  it("passes the level validator: every team can finish it", () => {
    expect(validateLevel(cliffsLevel)).toEqual([]);
  });

  it("has a way round every key", () => {
    expect(validateLevel(cliffsLevel).filter((p) => p.includes("no way round"))).toEqual([]);
  });
});

describe("Cliffs over the sea, in motion", () => {
  it("lets Nevetes standing in the totem lane bat a bolt back and break the totem", () => {
    const world = new PhysicsWorld(cliffsLevel);
    const game = createGame(world, cliffsLevel, ["a"], ["nevetes"]);
    game.enemies.length = 0;
    const h = game.heroes.a;
    const node = cliffsLevel.route?.nodes.find((n) => n.id === "lane");
    if (!h || !node) throw new Error("setup");
    const st = standHeight(heroTuning("nevetes"));
    h.mover = { ...h.mover, pos: { x: node.pos.x, y: node.pos.y + st + 0.05, z: node.pos.z } };
    // Aim up the lane (screen up).
    const up = rotateY({ x: 0, y: 0, z: 1 }, SCREEN_YAW_DEG);
    const totem = game.props.find((p) => p.kind === "totem");
    for (let i = 0; i < 600 && !totem?.broken; i++) {
      stepGame(world, game, { a: { ...NO_INPUT, aimX: up.x, aimZ: up.z } }, SIM_DT);
    }
    expect(totem?.broken).toBe(true);
  });

  beforeAll(async () => {
    await initPhysics();
  });

  for (const hero of HERO_IDS) {
    it(`${hero} walks up the beach stairs without jumping`, () => {
      const world = new PhysicsWorld(cliffsLevel);
      const game = createGame(world, cliffsLevel, ["a"], [hero]);
      const h = game.heroes.a;
      if (!h) throw new Error("setup");
      // Up the screen (W) for 6 s, no jump (the beach is long, Nevetes is slow).
      const up = rotateY({ x: 0, y: 0, z: 1 }, SCREEN_YAW_DEG);
      let top = 0;
      for (let i = 0; i < 360; i++) {
        stepGame(world, game, { a: { ...NO_INPUT, moveX: up.x, moveZ: up.z } }, SIM_DT);
        top = Math.max(top, h.mover.pos.y - standHeight(heroTuning(hero)));
      }
      expect(top).toBeGreaterThan(1.9);
    });

    it(`${hero} waiting at the corridor's end is out of the totem's reach`, () => {
      const world = new PhysicsWorld(cliffsLevel);
      const game = createGame(world, cliffsLevel, ["a"], [hero]);
      game.enemies.length = 0;
      const h = game.heroes.a;
      const node = cliffsLevel.route?.nodes.find((n) => n.id === "corridor-end");
      if (!h || !node) throw new Error("setup");
      const st = standHeight(heroTuning(hero));
      h.mover = { ...h.mover, pos: { x: node.pos.x, y: node.pos.y + st + 0.05, z: node.pos.z } };
      let hits = 0;
      for (let i = 0; i < 600; i++) {
        const ev = stepGame(world, game, { a: NO_INPUT }, SIM_DT);
        hits += ev.filter((e) => e.type === "boltHit").length;
      }
      expect(hits).toBe(0);
      expect(h.downed).toBe(0);
    });

    it(`the spring by the broken bridge throws ${hero} up onto the ledge`, () => {
      const world = new PhysicsWorld(cliffsLevel);
      const game = createGame(world, cliffsLevel, ["a"], [hero]);
      const spring = cliffsLevel.objects?.find((o) => o.kind === "spring");
      const h = game.heroes.a;
      if (!spring || !h) throw new Error("setup");
      const t = heroTuning(hero);
      h.mover = {
        ...h.mover,
        pos: { x: spring.pos.x, y: spring.pos.y + standHeight(t) + 0.3, z: spring.pos.z },
      };
      for (let i = 0; i < 240; i++) stepGame(world, game, { a: { ...NO_INPUT } }, SIM_DT);
      expect(h.mover.pos.y - standHeight(t)).toBeGreaterThan(5.1);
      expect(h.mover.grounded).toBe(true);
    });
  }
});
