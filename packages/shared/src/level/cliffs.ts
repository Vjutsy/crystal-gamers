import { LevelBuilder } from "./builder.ts";
import { orientLevel } from "./orient.ts";

/**
 * "Cliffs over the sea" (SPEC-0005): the first real level. Goes up the screen from a beach
 * to the Raven's arena at the top of the cliff. Every hero key has a way round for everyone.
 * Screen-aligned coordinates (+Z = up the screen), see orientLevel. Under it all is the sea:
 * fall off and you are back at the last checkpoint.
 *
 * Built so far: 1 beach, 2 cliff path, 3 rockfall.
 */
const b = new LevelBuilder();

// --- 1. Beach under the cliff: warm-up, no enemies ---------------------------------------
b.ground(-8, 8, -4, 24, 0, "sand")
  .node("start", { x: 0, y: 0, z: 0 }, "start")
  .crystalLine({ x: -4, y: 0, z: 6 }, { x: 4, y: 0, z: 6 }, 5)
  .crystalLine({ x: 0, y: 0, z: 12 }, { x: 0, y: 0, z: 20 }, 4)
  // Rough rock stairs up to the first ledge (each step needs a little hop).
  .stairsUp(-3, 3, 24, 0, 5, 0.4, 1.2)
  .ground(-3, 3, 30, 42, 2)
  .node("ledge-a", { x: 0, y: 2, z: 36 })
  .path("start", "ledge-a", [{ up: 0.4, across: 0 }]);

// --- 2. Cliff path: a gap over the sea, then a wide ledge with the first runners ---------
b.ground(-3, 3, 44.5, 56, 3)
  .node("ledge-b", { x: 0, y: 3, z: 50 })
  .path("ledge-a", "ledge-b", [{ up: 1, across: 2.5 }])
  .crystalLine({ x: 0, y: 2, z: 40 }, { x: 0, y: 3, z: 47 }, 3)
  .ground(-3, 17, 56, 70, 3)
  .node("ledge-c", { x: 7, y: 3, z: 63 })
  .path("ledge-b", "ledge-c")
  .runner({ x: 6, y: 3, z: 64 })
  .runner({ x: 11, y: 3, z: 66 })
  .runner({ x: 14, y: 3, z: 60 })
  .crystalLine({ x: 2, y: 3, z: 58 }, { x: 15, y: 3, z: 58 }, 6)
  .checkpoint("cp1", { x: 14, y: 3, z: 68.5 })
  .path("ledge-c", "cp1");

// --- 3. Rockfall: Rubfir smashes the cracked wall, everyone else hops round over the sea --
b.ground(10, 17, 70, 100, 3)
  // Corridor walls; the left one has two gaps: out to the hops and back in.
  .wall(10, 11, 70, 74, 3, 5)
  .wall(10, 11, 77, 94, 3, 5)
  .wall(10, 11, 97, 100, 3, 5)
  .wall(17, 18, 70, 100, 3, 5)
  // The corridor narrows to the cracked wall.
  .wall(11, 12.5, 81.7, 82.3, 3, 5)
  .wall(15.5, 17, 81.7, 82.3, 3, 5)
  .prop({ kind: "cracked", pos: { x: 14, y: 3, z: 82 } })
  .node("wall-front", { x: 14, y: 3, z: 78 })
  .path("cp1", "wall-front")
  .node("corridor-end", { x: 14, y: 3, z: 98 })
  .key("wall-front", "corridor-end", "rubfir")
  // Behind the wall: the shortcut's reward.
  .crystalLine({ x: 14, y: 3, z: 85 }, { x: 14, y: 3, z: 92 }, 5)
  // The way round: rock pillars over the sea, out of the first gap and back in at the second.
  .ground(6, 8.5, 74, 77.5, 3)
  .ground(6, 8.5, 80, 82.5, 4)
  .ground(6, 8.5, 85, 87.5, 4.5)
  .ground(6, 8.5, 90, 92.5, 3.5)
  .ground(6, 8.5, 94, 97, 3)
  .node("hop-1", { x: 7.25, y: 3, z: 75.75 })
  .node("hop-5", { x: 7.25, y: 3, z: 95.5 })
  .path("wall-front", "hop-1", [{ up: 0, across: 1.5 }])
  .path(
    "hop-1",
    "hop-5",
    [
      { up: 1, across: 2.5 },
      { up: 0.5, across: 2.5 },
      { up: -1, across: 2.5 },
      { up: -0.5, across: 1.5 },
    ],
    { length: 24 },
  )
  .path("hop-5", "corridor-end", [{ up: 0, across: 1.5 }])
  .crystalLine({ x: 7.25, y: 4, z: 81 }, { x: 7.25, y: 3.5, z: 91 }, 3);

export const cliffsLevel = orientLevel(b.build("cliffs-over-the-sea", { x: 0, y: 1, z: 0 }));
