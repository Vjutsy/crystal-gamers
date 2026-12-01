import { LevelBuilder } from "./builder.ts";
import { orientLevel } from "./orient.ts";
import type { LevelLook } from "./types.ts";

/**
 * "Cliffs over the sea" (SPEC-0005): the first real level. Goes up the screen from a beach
 * to the Raven's arena at the top of the cliff. Every hero key has a way round for everyone.
 * Screen-aligned coordinates (+Z = up the screen), see orientLevel. Under it all is the sea:
 * fall off and you are back at the last checkpoint.
 *
 * Sections: 1 beach, 2 cliff path, 3 rockfall, 4 totem cave, 5 broken bridge, 6 old gates,
 * 7 summit and the Raven's arena.
 */
const b = new LevelBuilder();

// --- 1. Beach under the cliff: warm-up, no enemies ---------------------------------------
b.ground(-8, 8, -4, 24, 0, "sand")
  .node("start", { x: 0, y: 0, z: 0 }, "start")
  .crystalLine({ x: -4, y: 0, z: 6 }, { x: 4, y: 0, z: 6 }, 5)
  .crystalLine({ x: 0, y: 0, z: 12 }, { x: 0, y: 0, z: 20 }, 4)
  // Rock stairs up to the first ledge: low enough steps that every hero just walks up.
  .stairsUp(-3, 3, 24, 0, 10, 0.2, 0.6)
  .ground(-3, 3, 30, 42, 2)
  .node("ledge-a", { x: 0, y: 2, z: 36 })
  .path("start", "ledge-a");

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

// --- 4. Totem cave: a narrow lane plugged by a totem that shoots down it -----------------
// Nevetes bats a bolt back and breaks the totem, which opens the lane; everyone else takes
// the gallery to the right (longer, with a gap to jump).
b.ground(10, 26, 100, 102, 3)
  .ground(10, 16.5, 102, 127, 3)
  .ground(16.5, 26, 102, 110, 3)
  .ground(16.5, 26, 112.5, 127, 3)
  .ground(10, 26, 127, 133, 3)
  // Lane walls, and the top of the lane with a totem-sized hole the totem sits in.
  .wall(10, 12.5, 102, 126, 3, 5)
  .wall(15.5, 16.5, 102, 126, 3, 5)
  .wall(10, 13.35, 126, 127, 3, 5)
  .wall(14.65, 16.5, 126, 127, 3, 5)
  .wall(25, 26, 100, 127, 3, 5)
  // Its bolts stop at the mouth of the lane: no shots in the back from off screen.
  .prop({ kind: "totem", pos: { x: 14, y: 3, z: 126.5 }, yaw: 180, range: 23 })
  .node("lane", { x: 14, y: 3, z: 104 })
  .path("corridor-end", "lane")
  .node("cave-exit", { x: 14, y: 3, z: 130 })
  .key("lane", "cave-exit", "nevetes")
  .crystalLine({ x: 14, y: 3, z: 108 }, { x: 14, y: 3, z: 122 }, 5)
  .node("cave-strip", { x: 20, y: 3, z: 101 })
  .path("corridor-end", "cave-strip")
  .node("gallery-top", { x: 21, y: 3, z: 120 })
  .path("cave-strip", "gallery-top", [{ up: 0, across: 2.5 }])
  .path("gallery-top", "cave-exit")
  .crystalLine({ x: 21, y: 3, z: 104 }, { x: 21, y: 3, z: 124 }, 4)
  .checkpoint("cp2", { x: 20, y: 3, z: 130.5 })
  .path("cave-exit", "cp2");

// --- 5. Broken bridge: a 2.2 m cliff face, then planks over the sea ----------------------
// Erl sticks his spear in the face and steps up; everyone else drops to a lower ledge on the
// left and takes a spring back up.
b.ground(10, 26, 133, 140, 3)
  .ground(10, 26, 140, 150, 5.2)
  .node("foot", { x: 14, y: 3, z: 137 })
  .path("cp2", "foot")
  .node("ledge-top", { x: 14, y: 5.2, z: 145 })
  .key("foot", "ledge-top", "erl")
  .crystalLine({ x: 18, y: 5.2, z: 142 }, { x: 24, y: 5.2, z: 142 }, 3)
  .ground(2, 10, 128, 148, 1)
  .node("low-ledge", { x: 6, y: 1, z: 138 })
  .path("foot", "low-ledge", [], { oneWay: true })
  .object({ kind: "spring", pos: { x: 8, y: 1, z: 145 }, power: 22, push: { x: 7, z: 0 } })
  .path("low-ledge", "ledge-top", [], { oneWay: true, length: 15 })
  .slab(15, 19, 150, 157, 5.2)
  .slab(15, 19, 159.5, 166, 5.2)
  .node("bridge-end", { x: 17, y: 5.2, z: 163 })
  .path("ledge-top", "bridge-end", [{ up: 0, across: 2.5 }])
  .crystalLine({ x: 17, y: 5.2, z: 151 }, { x: 17, y: 5.2, z: 165 }, 4);

// --- 6. Old gates: Emi's whip pulls a lever across the gap, or Rubfir slams the plate; ----
// everyone else climbs the rocks on the right and drops in behind the wall.
b.ground(8, 26, 166, 178, 5.2)
  .wall(8, 12.5, 178, 178.6, 5.2, 5)
  .wall(15.5, 21, 178, 178.6, 5.2, 5)
  .prop({ kind: "gate", pos: { x: 14, y: 5.2, z: 178.3 }, id: "old-gate" })
  .ground(2, 5, 171, 174, 5.2)
  .prop({ kind: "lever", pos: { x: 3.5, y: 5.2, z: 172.5 }, opens: "old-gate" })
  .prop({ kind: "plate", pos: { x: 11, y: 5.2, z: 172 }, opens: "old-gate" })
  .runner({ x: 20, y: 5.2, z: 170 })
  .runner({ x: 12, y: 5.2, z: 168 })
  .node("gate-front", { x: 14, y: 5.2, z: 174 })
  .path("bridge-end", "gate-front")
  .ground(8, 26, 180, 200, 5.2)
  .node("summit", { x: 14, y: 5.2, z: 186 })
  .key("gate-front", "summit", "emi")
  .key("gate-front", "summit", "rubfir")
  .crystalLine({ x: 14, y: 5.2, z: 181 }, { x: 14, y: 5.2, z: 184 }, 3)
  // The climb round: two rock steps, a ledge over the end of the wall, a drop down.
  .ground(22, 26, 172, 175, 6.2)
  .ground(22, 26, 175, 178, 7.2)
  .ground(21, 26, 178, 180, 7.2)
  .node("climb-top", { x: 23.5, y: 7.2, z: 179 })
  .path("gate-front", "climb-top", [
    { up: 1, across: 0 },
    { up: 1, across: 0 },
  ])
  .path("climb-top", "summit", [], { oneWay: true })
  .checkpoint("cp3", { x: 18, y: 5.2, z: 184 })
  .path("summit", "cp3");

// --- 7. Summit: the last runners, a rock bridge, a checkpoint at the gate, the Raven -------
b.runner({ x: 11, y: 5.2, z: 193 })
  .runner({ x: 22, y: 5.2, z: 196 })
  .crystalLine({ x: 10, y: 5.2, z: 190 }, { x: 24, y: 5.2, z: 190 }, 5)
  .ground(15, 19, 200, 206, 5.2)
  .checkpoint("cp4", { x: 17, y: 5.2, z: 203 })
  .path("summit", "cp4");
const arena = b.arena({ x: 17, y: 5.2, z: 217 }, 9, 180);
b.node("arena", { x: 17, y: 5.2, z: 217 }, "arena").path("cp4", "arena");

/** Dawn over the sea: a low warm sun from the right, cool blue-violet shadows, peach haze. */
const dawn: LevelLook = {
  skyTop: "#8fa3bd",
  skyBottom: "#f0c6a0",
  sun: { dir: { x: -0.75, y: -0.45, z: 0.5 }, color: "#ffc896", intensity: 1.15 },
  ambient: { sky: "#9aa6c4", ground: "#5b4a55", intensity: 0.55 },
  haze: { color: "#e8c7ad", start: 60, end: 95 },
  sea: { y: -2.5 },
};

export const cliffsLevel = orientLevel(b.build("cliffs-over-the-sea", { x: 0, y: 1, z: 0 }, arena, dawn));
