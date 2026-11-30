import { beforeAll, describe, expect, it } from "vitest";
import { SIM_DT } from "../constants.ts";
import type { HeroId } from "../heroes.ts";
import { type InputFrame, NO_INPUT } from "../input.ts";
import type { Arena, Level, Solid } from "../level/types.ts";
import { initPhysics, PhysicsWorld } from "../physics/world.ts";
import { tuning } from "../tuning.ts";
import { ARENA_GATE_KEY, type BossState } from "./boss.ts";
import { createGame, type GameEvent, type GameState, stepGame } from "./game.ts";

const K = tuning.boss;
const STAND_Y = tuning.capsule.halfHeight + tuning.capsule.radius;
const FLOOR: Solid = { pos: { x: 0, y: -0.5, z: 0 }, size: { x: 80, y: 1, z: 80 }, style: "grass" };
/** Arena up the screen from the start; the gate is across its lower edge. */
const ARENA: Arena = {
  center: { x: 0, y: 0, z: 14 },
  radius: 9,
  gate: { pos: { x: 0, y: 1.5, z: 4.5 }, size: { x: 5, y: 3, z: 0.5 } },
};

beforeAll(async () => {
  await initPhysics();
});

function setup(heroes: HeroId[]) {
  const level: Level = { name: "t", spawn: { x: 0, y: STAND_Y + 0.05, z: 0 }, solids: [FLOOR], arena: ARENA };
  const world = new PhysicsWorld(level);
  const ids = heroes.map((_, i) => "abcd"[i] ?? "x");
  const game = createGame(world, level, ids, heroes);
  return { world, game, ids };
}

type Inputs = Record<string, Partial<InputFrame>>;
function play(world: PhysicsWorld, game: GameState, at: (t: number) => Inputs, ticks: number) {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const inputs = Object.fromEntries(Object.entries(at(i)).map(([k, v]) => [k, { ...NO_INPUT, ...v }]));
    events.push(...stepGame(world, game, inputs, SIM_DT));
  }
  return events;
}

function boss(g: GameState): BossState {
  if (!g.boss) throw new Error("no boss");
  return g.boss;
}

/** Puts every hero inside the arena (spread out) and keeps them from getting hurt. */
function enter(game: GameState, safe = true) {
  Object.values(game.heroes).forEach((h, i) => {
    if (!h) return;
    h.mover = { ...h.mover, pos: { x: -3 + i * 2, y: 2, z: ARENA.center.z - 2 } };
    if (safe) h.invuln = 1e6;
  });
}

/** Starts the fight with these heroes inside. */
function fight(heroes: HeroId[]) {
  const s = setup(heroes);
  enter(s.game);
  const events = play(s.world, s.game, () => ({}), 2);
  return { ...s, events };
}

/** Aim of hero `id` at the boss (on the ground plane). */
function aimAtBoss(game: GameState, id: string) {
  const h = game.heroes[id];
  const b = boss(game);
  if (!h) throw new Error();
  const dx = b.pos.x - h.mover.pos.x;
  const dz = b.pos.z - h.mover.pos.z;
  const d = Math.hypot(dx, dz);
  return { aimX: dx / d, aimZ: dz / d };
}

/** Freezes the boss over one spot in the air with no action coming (for aimed hits). */
function hover(game: GameState) {
  const b = boss(game);
  b.cooldown = 1e6;
  b.diveTo = null;
}

describe("Raven Sorcerer", () => {
  it("waits until every hero is inside, then shuts the gate", () => {
    const { world, game } = setup(["rubfir", "emi"]);
    play(world, game, () => ({}), 30);
    expect(boss(game).mode).toBe("waiting");
    expect(world.hasBox(ARENA_GATE_KEY)).toBe(false);

    const a = game.heroes.a;
    if (!a) throw new Error();
    a.mover = { ...a.mover, pos: { x: 0, y: 2, z: ARENA.center.z } };
    play(world, game, () => ({}), 30);
    expect(boss(game).mode).toBe("waiting"); // b is still outside

    enter(game);
    const events = play(world, game, () => ({}), 2);
    expect(boss(game).mode).toBe("air");
    expect(events).toContainEqual({ type: "bossStart", players: 2 });
    expect(world.hasBox(ARENA_GATE_KEY)).toBe(true);
  });

  it("has more health and balance with more heroes", () => {
    const hp = (heroes: HeroId[]) => boss(fight(heroes).game).maxHp;
    expect(hp(["rubfir"])).toBe(K.baseHp);
    expect(hp(["rubfir", "emi"])).toBe(Math.round(K.baseHp * 1.5));
    expect(hp(["rubfir", "emi", "erl", "nevetes"])).toBe(Math.round(K.baseHp * 2.5));
    expect(boss(fight(["rubfir", "emi", "erl"]).game).maxBalance).toBe(
      K.baseBalance + 2 * K.balancePerPlayer,
    );
  });

  it("can't be hurt by swings in the air; thrown weapons knock its balance down until it falls", () => {
    const { world, game } = fight(["erl"]);
    hover(game);
    const b = boss(game);
    const h = game.heroes.a;
    if (!h) throw new Error();
    // Stand right under it and swing.
    h.mover = { ...h.mover, pos: { x: b.pos.x, y: 1.2, z: b.pos.z - 1.5 } };
    play(world, game, () => ({ a: { aimX: 0, aimZ: 1, attack: true } }), 60);
    expect(b.hp).toBe(b.maxHp);
    expect(b.balance).toBe(b.maxBalance);

    // Throw at it from a distance until it falls.
    h.mover = { ...h.mover, pos: { x: b.pos.x, y: 1.2, z: b.pos.z - 6 } };
    let events: GameEvent[] = [];
    for (let i = 0; i < 10 && b.mode === "air"; i++) {
      events = events.concat(
        play(world, game, (t) => ({ a: { ...aimAtBoss(game, "a"), throw: t < 2 } }), 50),
      );
    }
    expect(events.some((e) => e.type === "bossStagger")).toBe(true);
    expect(["falling", "ground"]).toContain(b.mode);
    expect(b.hp).toBe(b.maxHp);
  });

  it("on the ground any hit hurts it; then it flies up again with full balance", () => {
    const { world, game } = fight(["rubfir"]);
    hover(game);
    const b = boss(game);
    b.balance = 0.5;
    const h = game.heroes.a;
    if (!h) throw new Error();
    h.mover = { ...h.mover, pos: { x: b.pos.x, y: 1.3, z: b.pos.z - 7 } };
    play(world, game, (t) => ({ a: { ...aimAtBoss(game, "a"), throw: t < 2 } }), 60);
    expect(b.mode).toBe("ground");
    // Walk up and punch it.
    h.mover = { ...h.mover, pos: { x: b.pos.x, y: 1.3, z: b.pos.z - 1.8 }, vel: { x: 0, y: 0, z: 0 } };
    const events = play(world, game, () => ({ a: { aimX: 0, aimZ: 1, attack: true } }), 60);
    expect(events.some((e) => e.type === "bossHit")).toBe(true);
    expect(b.hp).toBeLessThan(b.maxHp);
    play(world, game, () => ({}), Math.ceil((K.groundTime + K.riseTime) / SIM_DT) + 5);
    expect(b.mode).toBe("air");
    expect(b.balance).toBe(b.maxBalance);
  });

  it("is dragged down at once by Emi's whip", () => {
    const { world, game } = fight(["emi"]);
    hover(game);
    const b = boss(game);
    const h = game.heroes.a;
    if (!h) throw new Error();
    h.mover = { ...h.mover, pos: { x: b.pos.x, y: 1.2, z: b.pos.z - 5 } };
    const events = play(world, game, (t) => ({ a: { ...aimAtBoss(game, "a"), throw: t < 2 } }), 40);
    expect(events.some((e) => e.type === "bossStagger")).toBe(true);
  });

  it("is knocked off balance by its own orb, batted back by Nevetes", () => {
    const { world, game } = fight(["nevetes"]);
    hover(game);
    const b = boss(game);
    const h = game.heroes.a;
    if (!h) throw new Error();
    h.mover = { ...h.mover, pos: { x: b.pos.x + 5, y: 1, z: b.pos.z - 5 } };
    play(world, game, () => ({}), 5);
    // An orb flying at Nevetes; he faces it.
    game.bolts.push({
      id: 999,
      pos: { x: h.mover.pos.x, y: h.mover.pos.y, z: h.mover.pos.z + 4 },
      vel: { x: 0, y: 0, z: -K.orbSpeed },
      age: 0,
      reflected: false,
    });
    const events = play(world, game, () => ({ a: { aimX: 0, aimZ: 1 } }), 120);
    expect(events.some((e) => e.type === "reflect")).toBe(true);
    expect(b.balance).toBe(b.maxBalance - K.reflectedPower);
  });

  it("hurts heroes where it dives", () => {
    const { world, game } = fight(["rubfir", "erl"]);
    hover(game);
    const b = boss(game);
    const [a, c] = [game.heroes.a, game.heroes.b];
    if (!a || !c) throw new Error();
    a.invuln = 0;
    a.crystals = 3;
    c.crystals = 3;
    play(world, game, () => ({}), 30);
    // Dive at a; b stands far away.
    c.mover = { ...c.mover, pos: { x: ARENA.center.x + 6, y: 1, z: ARENA.center.z } };
    const aFeet = { x: a.mover.pos.x, y: 0, z: a.mover.pos.z };
    b.diveTo = aFeet;
    b.t = 0;
    const events = play(world, game, () => ({}), Math.ceil((K.diveWindup + K.diveTime) / SIM_DT) + 3);
    expect(events).toContainEqual(expect.objectContaining({ type: "hit", hero: "a" }));
    expect(events.some((e) => e.type === "hit" && e.hero === "b")).toBe(false);
  });

  it("casts orbs, dives and calls more runners in later phases and with more heroes", () => {
    const counts = (heroes: HeroId[], phase: number) => {
      const { world, game } = fight(heroes);
      const b = boss(game);
      b.hp = phase === 1 ? b.maxHp : phase === 2 ? b.maxHp * 0.5 : b.maxHp * 0.2;
      const events = play(world, game, () => ({}), Math.ceil(80 / SIM_DT));
      return {
        summons: events.flatMap((e) => (e.type === "bossSummon" ? [e.count] : [])),
        casts: events.filter((e) => e.type === "bossCast").length,
        dives: events.filter((e) => e.type === "bossDive").length,
      };
    };
    const solo = counts(["rubfir"], 1);
    expect(solo.casts).toBeGreaterThan(0);
    expect(solo.dives).toBeGreaterThan(0);
    expect(solo.summons[0]).toBe(K.summonBase);
    expect(counts(["rubfir", "emi"], 1).summons[0]).toBe(K.summonBase + 1);
    const late = counts(["rubfir"], 3);
    expect(late.summons[0]).toBe(K.summonBase + 2);
    // Acts more often in phase 3.
    expect(late.casts + late.dives + late.summons.length).toBeGreaterThan(
      solo.casts + solo.dives + solo.summons.length,
    );
  });

  it("starts over if every hero goes down", () => {
    const { world, game } = fight(["rubfir", "emi"]);
    const b = boss(game);
    b.hp = 10;
    game.enemies.push({
      id: 77,
      spawn: null,
      pos: { x: 0, y: 0, z: 14 },
      vy: 0,
      yaw: 0,
      chasing: null,
      alive: true,
      deadT: 0,
    });
    for (const h of Object.values(game.heroes)) {
      if (!h) continue;
      h.invuln = 0;
      h.downed = 0.01;
    }
    const events = play(world, game, () => ({}), 10);
    expect(events.some((e) => e.type === "bossReset")).toBe(true);
    expect(b.mode).toBe("waiting");
    expect(b.hp).toBe(K.baseHp);
    expect(world.hasBox(ARENA_GATE_KEY)).toBe(false);
    expect(game.enemies.some((r) => r.spawn === null)).toBe(false);
  });

  it("is defeated when its health runs out on the ground, and the gate opens", () => {
    const { world, game } = fight(["rubfir"]);
    hover(game);
    const b = boss(game);
    b.hp = 1;
    b.balance = 0.5;
    const h = game.heroes.a;
    if (!h) throw new Error();
    h.mover = { ...h.mover, pos: { x: b.pos.x, y: 1.3, z: b.pos.z - 7 } };
    play(world, game, (t) => ({ a: { ...aimAtBoss(game, "a"), throw: t < 2 } }), 60);
    h.mover = { ...h.mover, pos: { x: b.pos.x, y: 1.3, z: b.pos.z - 1.8 }, vel: { x: 0, y: 0, z: 0 } };
    const events = play(world, game, () => ({ a: { aimX: 0, aimZ: 1, attack: true } }), 60);
    expect(events.some((e) => e.type === "bossDefeated")).toBe(true);
    // That finishes the level.
    expect(events.some((e) => e.type === "levelComplete")).toBe(true);
    expect(game.finished).not.toBeNull();
    expect(game.finished ?? Infinity).toBeLessThanOrEqual(game.time);
    expect(b.mode).toBe("dead");
    expect(world.hasBox(ARENA_GATE_KEY)).toBe(false);
  });

  it("is deterministic", () => {
    const run = () => {
      const { world, game } = fight(["erl", "nevetes"]);
      play(world, game, (i) => ({ a: { moveX: i % 80 < 40 ? 1 : -1 }, b: { moveZ: 0.4 } }), 1200);
      return JSON.stringify({ boss: game.boss, enemies: game.enemies, bolts: game.bolts });
    };
    expect(run()).toBe(run());
  });
});
