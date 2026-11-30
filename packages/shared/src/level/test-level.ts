import { orientLevel } from "./orient.ts";
import type { Level, LevelObject, Prop, Solid } from "./types.ts";

/**
 * Greybox playground for Phase 1 (SPEC-0001).
 * Layout in SCREEN coordinates (+X = right on screen, +Z = up on screen):
 *   - big flat floor around the origin
 *   - three ramps of 15°, 30° and 50° along +X
 *   - a staircase of small steps and one tall step along -X
 *   - a raised platform reachable by the 15° ramp
 */
const RAMP_LEN = 6;

function ramp(x: number, z: number, angleDeg: number): Solid {
  const rad = (angleDeg * Math.PI) / 180;
  const height = Math.sin(rad) * RAMP_LEN;
  // Tilted box resting on the floor: centre lifted by half its rise.
  return {
    pos: { x, y: height / 2 - Math.cos(rad) * 0.25, z },
    size: { x: 3, y: 0.5, z: RAMP_LEN },
    rot: [-angleDeg, 0, 0],
    style: "ramp",
  };
}

const solids: Solid[] = [
  // Floor: top surface at y = 0.
  { pos: { x: 0, y: -0.5, z: 0 }, size: { x: 48, y: 1, z: 48 }, style: "grass" },

  // Ramps rising towards +Z.
  ramp(6, 6, 15),
  ramp(11, 6, 30),
  ramp(16, 6, 50),

  // Platform at the top of the 15° ramp (rise ≈ 1.55 m).
  { pos: { x: 6, y: 0.78, z: 12 }, size: { x: 6, y: 1.55, z: 6 }, style: "block" },

  // Staircase: 0.25 m steps (should be climbed automatically).
  { pos: { x: -6, y: 0.125, z: 4 }, size: { x: 3, y: 0.25, z: 1 }, style: "step" },
  { pos: { x: -6, y: 0.25, z: 5 }, size: { x: 3, y: 0.5, z: 1 }, style: "step" },
  { pos: { x: -6, y: 0.375, z: 6 }, size: { x: 3, y: 0.75, z: 1 }, style: "step" },
  { pos: { x: -6, y: 0.5, z: 8 }, size: { x: 3, y: 1, z: 3 }, style: "step" },

  // A single 0.6 m ledge (too tall to step, needs a jump in step 2).
  { pos: { x: -11, y: 0.3, z: 6 }, size: { x: 3, y: 0.6, z: 3 }, style: "block" },

  // A rock in the runner meadow (1 m: runners can't climb it).
  { pos: { x: -14, y: 0.5, z: -21 }, size: { x: 3, y: 1, z: 3 }, style: "block" },

  // Walls to bump into.
  { pos: { x: 0, y: 1, z: -10 }, size: { x: 8, y: 2, z: 1 }, style: "block" },

  // Jump course along -X: platforms with growing gaps and heights, ending on a tall tower.
  ...jumpCourse(),
];

/** Platforms at (x, top height); gaps grow from 1.5 m to 3.5 m. The last two stand over the void past the floor edge. */
function jumpCourse(): Solid[] {
  const steps: [number, number][] = [
    [-15, 0.6],
    [-18.5, 1.2],
    [-22.5, 1.8],
    [-27, 2.2],
    [-32.5, 1.2],
  ];
  return steps.map(([x, top]) => ({
    pos: { x, y: top / 2, z: -4 },
    size: { x: 2, y: top, z: 2 },
    style: "block" as const,
  }));
}

const objects: LevelObject[] = [
  // Straight-up spring next to the start, just for fun (peak ≈ 6 m).
  { kind: "spring", pos: { x: -3, y: 0, z: -3 }, power: 20 },
  // Diagonal spring that throws the hero onto the raised platform.
  { kind: "spring", pos: { x: 1.5, y: 0, z: 12 }, power: 13, push: { x: 6, z: 0 } },
  // Spring on top of the platform.
  { kind: "spring", pos: { x: 7.5, y: 1.55, z: 13.5 }, power: 16 },
  // Booster aimed up the 15° ramp: run onto it and fly over the platform.
  { kind: "booster", pos: { x: 6, y: 0, z: 0.5 }, length: 2, width: 2.4, yaw: 0, speed: 20 },
  // Booster lane towards the jump course (-X).
  { kind: "booster", pos: { x: -10, y: 0, z: -4 }, length: 2, width: 2, yaw: -90, speed: 16 },

  // Spikes right of the crystal ring, and in the first gap of the jump course (miss the jump = hit).
  // Never put hazards right behind tall solids: the camera cannot show them there.
  { kind: "spikes", pos: { x: 6, y: 0, z: -5 }, length: 3, width: 2, yaw: 0 },
  { kind: "spikes", pos: { x: -16.75, y: 0, z: -4 }, length: 1.5, width: 2, yaw: 90 },

  // Checkpoints: start of the jump course and on top of the platform.
  { kind: "checkpoint", pos: { x: -12.5, y: 0, z: -4 } },
  { kind: "checkpoint", pos: { x: 4.5, y: 1.55, z: 10.5 } },
];

// --- Level keys (SPEC-0003 step 4), along the top of the playground (screen-up = +Z).
const WALL_H = 5; // taller than anyone can jump, double jump included
/** A pen open towards the camera (-Z), 3 m wide inside; the key closes the front. */
function pen(cx: number, z0 = 16.5, depth = 6): Solid[] {
  const zc = z0 + depth / 2;
  return [
    { pos: { x: cx - 1.75, y: WALL_H / 2, z: zc }, size: { x: 0.5, y: WALL_H, z: depth }, style: "block" },
    { pos: { x: cx + 1.75, y: WALL_H / 2, z: zc }, size: { x: 0.5, y: WALL_H, z: depth }, style: "block" },
    {
      pos: { x: cx, y: WALL_H / 2, z: z0 + depth + 0.25 },
      size: { x: 4, y: WALL_H, z: 0.5 },
      style: "block",
    },
  ];
}
const keySolids: Solid[] = [
  ...pen(-18), // cracked wall
  ...pen(-10), // plate + gate
  // Totem corridor: 1.6 m wide, so the totem blocks it.
  { pos: { x: -3.3, y: WALL_H / 2, z: 18 }, size: { x: 0.5, y: WALL_H, z: 12 }, style: "block" },
  { pos: { x: -1.2, y: WALL_H / 2, z: 18 }, size: { x: 0.5, y: WALL_H, z: 12 }, style: "block" },
  { pos: { x: -2.25, y: WALL_H / 2, z: 24.25 }, size: { x: 2.6, y: WALL_H, z: 0.5 }, style: "block" },
  // Ledge 2.2 m high: Erl and Nevetes jump up; Rubfir and Emi need Erl's spear as a step.
  { pos: { x: 15, y: 1.1, z: 20 }, size: { x: 4, y: 2.2, z: 4 }, style: "block" },
  ...pen(21), // lever + gate
];
solids.push(...keySolids);

const keyProps: Prop[] = [
  { kind: "cracked", pos: { x: -18, y: 0, z: 16.5 } },
  { kind: "gate", id: "plate-gate", pos: { x: -10, y: 0, z: 16.5 } },
  { kind: "plate", opens: "plate-gate", pos: { x: -10, y: 0, z: 13 } },
  { kind: "totem", pos: { x: -2.25, y: 0, z: 20 } },
  { kind: "gate", id: "lever-gate", pos: { x: 21, y: 0, z: 16.5 } },
  { kind: "lever", opens: "lever-gate", pos: { x: 23, y: 0, z: 11 } },
];

/** Rewards behind each key. */
const keyCrystals = [
  { x: -18.7, y: 0.8, z: 20 },
  { x: -17.3, y: 0.8, z: 20 },
  { x: -10.7, y: 0.8, z: 20 },
  { x: -9.3, y: 0.8, z: 20 },
  { x: -2.25, y: 0.8, z: 22 },
  { x: -2.25, y: 0.8, z: 23.3 },
  { x: 14.3, y: 3, z: 20 },
  { x: 15.7, y: 3, z: 20 },
  { x: 20.3, y: 0.8, z: 20 },
  { x: 21.7, y: 0.8, z: 20 },
];

/** A ring of crystals below the start, plus a line up the 15° ramp. */
const crystals = [
  ...Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return { x: Math.cos(a) * 3.5, y: 0.8, z: Math.sin(a) * 3.5 - 5 };
  }),
  ...[4, 5.5, 7].map((z) => ({ x: 6, y: 0.8 + Math.tan((15 * Math.PI) / 180) * (z - 3.1), z })),
  ...keyCrystals,
];

/**
 * Training yard (SPEC-0003), bottom right of the start: dummies to hit, crates to break
 * (weapons, Emi's ramming spin, Rubfir's slam) and a far dummy for throws.
 * Spear throws stick into the wall at the bottom (z = -10).
 */
const props: Level["props"] = [
  { kind: "dummy", pos: { x: 13, y: 0, z: -5 } },
  { kind: "dummy", pos: { x: 16, y: 0, z: -5 } },
  { kind: "dummy", pos: { x: 19, y: 0, z: -5 } },
  ...[13, 14.2, 15.4, 16.6, 17.8].map((x) => ({ kind: "crate" as const, pos: { x, y: 0, z: -9 } })),
  { kind: "crate", pos: { x: 21, y: 0, z: -1 } },
  { kind: "crate", pos: { x: 21, y: 0, z: 0.2 } },
  { kind: "dummy", pos: { x: 21, y: 0, z: -14 } },
  ...keyProps,
];

/**
 * Runner meadow (SPEC-0004), bottom left of the start: four runners wait in the open.
 * The jump course (z = -4) and the rock below are places they cannot follow you onto.
 */
const enemies: Level["enemies"] = [
  { kind: "runner", pos: { x: -12, y: 0, z: -15 } },
  { kind: "runner", pos: { x: -17, y: 0, z: -17 } },
  { kind: "runner", pos: { x: -8, y: 0, z: -19 } },
  { kind: "runner", pos: { x: -20, y: 0, z: -12 } },
];

/**
 * Raven arena (SPEC-0004): off the right edge of the playground, over a bridge at z = -14.
 * A round floor walled by 4 m segments, with a gap facing the bridge that the gate shuts.
 */
const ARENA_C = { x: 42, y: 0, z: -14 };
const ARENA_R = 9;
const ARENA_WALL_R = 9.8;
const ARENA_SEGMENTS = 20;
const arenaSolids: Solid[] = [
  // Bridge from the playground and the arena floor.
  { pos: { x: 26.5, y: -0.5, z: -14 }, size: { x: 5, y: 1, z: 4 }, style: "grass" },
  { pos: { x: ARENA_C.x, y: -0.5, z: ARENA_C.z }, size: { x: 22, y: 1, z: 22 }, style: "grass" },
  ...Array.from({ length: ARENA_SEGMENTS }, (_, i) => (i * 360) / ARENA_SEGMENTS)
    // The segment facing the bridge (-X, i.e. 270°) is the way in.
    .filter((deg) => Math.abs(deg - 270) > 1)
    .map(
      (deg): Solid => ({
        pos: {
          x: ARENA_C.x + Math.sin((deg * Math.PI) / 180) * ARENA_WALL_R,
          y: 2,
          z: ARENA_C.z + Math.cos((deg * Math.PI) / 180) * ARENA_WALL_R,
        },
        size: { x: 3.4, y: 4, z: 0.6 },
        rot: [0, deg, 0],
        style: "block",
      }),
    ),
];

/** Authored in screen-aligned coordinates (+Z = up the screen), see orientLevel. */
export const testLevel: Level = orientLevel({
  name: "phase1-playground",
  spawn: { x: 0, y: 1, z: 0 },
  solids: [...solids, ...arenaSolids],
  objects: [...objects, { kind: "checkpoint", pos: { x: 26.5, y: 0, z: -15.4 } }],
  props,
  crystals,
  enemies,
  arena: {
    center: ARENA_C,
    radius: ARENA_R,
    gate: { pos: { x: ARENA_C.x - ARENA_WALL_R, y: 2, z: ARENA_C.z }, size: { x: 0.6, y: 4, z: 3.4 } },
  },
});
