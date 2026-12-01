import {
  createGame,
  initPhysics,
  type Level,
  NO_INPUT,
  PhysicsWorld,
  SIM_DT,
  stepGame,
  tuning,
} from "@cg/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { PlaytestRecorder, parsePlaytestLogs } from "./playtest-log.ts";
import { buildReport } from "./playtest-report.ts";

const STAND_Y = tuning.capsule.halfHeight + tuning.capsule.radius;
const level: Level = {
  name: "t",
  spawn: { x: 0, y: STAND_Y + 0.05, z: 0 },
  solids: [{ pos: { x: 0, y: -0.5, z: 0 }, size: { x: 20, y: 1, z: 20 }, style: "grass" }],
  props: [{ kind: "spiritGate", pos: { x: -6, y: 0, z: -6 }, part: 0 }],
};

beforeAll(async () => {
  await initPhysics();
});

function setup(ids = ["sess-a"]) {
  const world = new PhysicsWorld(level);
  const game = createGame(world, level, ids);
  const rec = new PlaytestRecorder("cliffs", "ABCD", "2026-12-01T18:00:00.000Z");
  return { world, game, rec };
}

describe("PlaytestRecorder", () => {
  it("records a fall where the hero last stood, without names", () => {
    const { world, game, rec } = setup();
    for (let i = 0; i < 400; i++) {
      stepGame(world, game, { "sess-a": { ...NO_INPUT, moveZ: 1 } }, SIM_DT);
      rec.observe(game);
    }
    const log = rec.finish(game);
    const fall = log.events.find((e) => e.type === "fall");
    expect(fall).toBeDefined();
    // The floor ends at z = 10: the fall is marked at its edge, not deep in the sea.
    expect(fall?.pos?.z).toBeGreaterThan(7);
    expect(fall?.pos?.z).toBeLessThan(11);
    expect(fall?.player).toBe(0);
    expect(JSON.stringify(log)).not.toContain("sess-a");
    expect(log.players).toEqual([{ player: 0, hero: game.heroes["sess-a"]?.hero }]);
  });

  it("marks a spot where a hero stood still for a minute, once", () => {
    const { world, game, rec } = setup();
    for (let i = 0; i < Math.round(130 / SIM_DT); i++) {
      stepGame(world, game, { "sess-a": NO_INPUT }, SIM_DT);
      rec.observe(game);
    }
    expect(rec.finish(game).events.filter((e) => e.type === "stuck")).toHaveLength(1);
  });

  it("records when each part of the level was finished (its spirit gate opened)", () => {
    const { world, game, rec } = setup();
    for (let i = 0; i < 30; i++) {
      stepGame(world, game, {}, SIM_DT);
      rec.observe(game);
    }
    const gate = game.props[0];
    if (!gate) throw new Error("no gate");
    gate.broken = true;
    stepGame(world, game, {}, SIM_DT);
    rec.observe(game);
    const part = rec.finish(game).events.find((e) => e.type === "part");
    expect(part).toMatchObject({ type: "part", part: 0 });
    expect(part?.t).toBeCloseTo(31 * SIM_DT, 1);
  });

  it("knows whether it has anything worth keeping", () => {
    const { world, game, rec } = setup();
    expect(rec.worthKeeping(game)).toBe(false);
    for (let i = 0; i < Math.round(31 / SIM_DT); i++) {
      stepGame(world, game, {}, SIM_DT);
      rec.observe(game);
    }
    expect(rec.worthKeeping(game)).toBe(true);
  });
});

describe("playtest logs", () => {
  it("are read back from a server log, among other lines", () => {
    const { game, rec } = setup();
    const line = `PLAYTEST ${JSON.stringify(rec.finish(game))}`;
    const logs = parsePlaytestLogs(`boot\n2026-12-01 ${line}\nother\n${line}\n`);
    expect(logs).toHaveLength(2);
    expect(logs[0]?.room).toBe("ABCD");
  });

  it("make a report page: a dot per event on the level map and a table of parts", () => {
    const { world, game, rec } = setup();
    for (let i = 0; i < 400; i++) {
      stepGame(world, game, { "sess-a": { ...NO_INPUT, moveZ: 1 } }, SIM_DT);
      rec.observe(game);
    }
    const html = buildReport([rec.finish(game)], level);
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain('class="ev fall"');
    expect(html).toContain("ABCD");
  });
});
