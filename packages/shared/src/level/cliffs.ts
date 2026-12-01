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
 * 7 summit, 8 tide stones, 9 monastery ruins, 10 windy terraces, 11 storm ridge and the Raven's arena.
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
  .path("start", "ledge-a")
  // Spirit cages (SPEC-0007) in the beach's far corners.
  .cage("beach-nook", { x: -6.5, y: 0, z: 21.5 }, "start")
  .cage("beach-rock", { x: 6.5, y: 0, z: -2.5 }, "start");

// --- 2. Cliff path: a gap over the sea, then a wide ledge with the first runners ---------
b.ground(-3, 3, 44.5, 56, 3)
  .node("ledge-b", { x: 0, y: 3, z: 50 })
  .path("ledge-a", "ledge-b", [{ up: 1, across: 2.5 }])
  .crystalLine({ x: 0, y: 2, z: 40 }, { x: 0, y: 3, z: 47 }, 3)
  .ground(-3, 17, 56, 70, 3)
  .node("ledge-c", { x: 7, y: 3, z: 63 })
  .path("ledge-b", "ledge-c")
  .runner({ x: 6, y: 3, z: 64 })
  .runner({ x: 9, y: 3, z: 61 })
  .runner({ x: 14, y: 3, z: 60 })
  .crystalLine({ x: 2, y: 3, z: 58 }, { x: 15, y: 3, z: 58 }, 6)
  .cage("ledge-nook", { x: 16, y: 3, z: 57 }, "ledge-c")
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
  // A cage on the highest pillar of the way round.
  .cage("hop-3", { x: 7.25, y: 4.5, z: 86.25 }, "hop-1", [
    { up: 1, across: 2.5 },
    { up: 0.5, across: 2.5 },
  ])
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
  .cage("gallery-nook", { x: 24, y: 3, z: 104 }, "cave-strip")
  // The first spirit gate closes both the lane and the gallery.
  .spiritGate({ x: 18, y: 3, z: 127.6 }, 16)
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
  .cage("low-nook", { x: 3.5, y: 1, z: 146 }, "low-ledge")
  .slab(15, 19, 150, 157, 5.2)
  .slab(15, 19, 159.5, 166, 5.2)
  .node("bridge-end", { x: 17, y: 5.2, z: 163 })
  .path("ledge-top", "bridge-end", [{ up: 0, across: 2.5 }])
  .crystalLine({ x: 17, y: 5.2, z: 151 }, { x: 17, y: 5.2, z: 165 }, 4)
  .cage("bridge-nook", { x: 18.2, y: 5.2, z: 165 }, "bridge-end");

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

// --- 7. Summit: the last runners, a rock bridge, a checkpoint -------------------------------
b.runner({ x: 11, y: 5.2, z: 193 })
  .runner({ x: 22, y: 5.2, z: 196 })
  .crystalLine({ x: 10, y: 5.2, z: 190 }, { x: 24, y: 5.2, z: 190 }, 5)
  .cage("summit-nook", { x: 9.5, y: 5.2, z: 198.5 }, "summit")
  .ground(15, 19, 200, 206, 5.2)
  .spiritGate({ x: 17, y: 5.2, z: 200.4 }, 4)
  .checkpoint("cp4", { x: 17, y: 5.2, z: 203 })
  .path("summit", "cp4");

// --- 8. Tide stones: down to the tide line, stones over the sea, a booster run ------------
// Three rock shelves step down (one way), then stones over the water with crystals over the
// gaps, a sandy shore with runners, and a booster along the shore over two spike strips.
b.ground(13, 21, 206, 212, 4.2)
  .ground(13, 21, 212, 218, 3.2)
  .ground(10, 24, 218, 224, 2.2)
  .node("tide-top", { x: 17, y: 2.2, z: 221 })
  .path(
    "cp4",
    "tide-top",
    [
      { up: -1, across: 0 },
      { up: -1, across: 0 },
      { up: -1, across: 0 },
    ],
    { oneWay: true },
  )
  .ground(15.75, 18.25, 226.5, 229, 2.2)
  .ground(15.75, 18.25, 231, 233.5, 2.2)
  .ground(15.75, 18.25, 235.5, 238, 2.7)
  .ground(15.75, 18.25, 240, 242.5, 2.2)
  .crystalLine({ x: 17, y: 2.2, z: 225.25 }, { x: 17, y: 2.2, z: 243.5 }, 5)
  .ground(10, 30, 244.5, 256, 2.2, "sand")
  .node("shore", { x: 17, y: 2.2, z: 250 })
  .path("tide-top", "shore", [
    { up: 0, across: 2.5 },
    { up: 0, across: 2 },
    { up: 0.5, across: 2 },
    { up: -0.5, across: 2 },
    { up: 0, across: 2 },
  ])
  .cage("shore-nook", { x: 11.5, y: 2.2, z: 254.5 }, "shore")
  .runner({ x: 12, y: 2.2, z: 253 })
  .runner({ x: 27, y: 2.2, z: 246 })
  // The shore runs right: a booster, then two spike strips to jump.
  .ground(30, 50, 248, 252, 2.2, "sand")
  .object({ kind: "booster", pos: { x: 31.5, y: 2.2, z: 250 }, length: 2, width: 3, yaw: 90, speed: 14 })
  .object({ kind: "spikes", pos: { x: 39, y: 2.2, z: 250 }, length: 1, width: 4, yaw: 90 })
  .object({ kind: "spikes", pos: { x: 45, y: 2.2, z: 250 }, length: 1, width: 4, yaw: 90 })
  .crystalLine({ x: 34, y: 2.2, z: 250 }, { x: 48, y: 2.2, z: 250 }, 5)
  .ground(50, 58, 246, 258, 2.2, "sand")
  .checkpoint("cp5", { x: 54, y: 2.2, z: 250 })
  .path("shore", "cp5", [
    { up: 0, across: 1.2 },
    { up: 0, across: 1.2 },
  ]);

// --- 9. Monastery ruins: a crate barricade, a pack of runners, a second totem lane --------
// Up the stairs into a walled courtyard (crates block the top of the stairs: break them or hop
// over). Beyond it the same choice as the totem cave: Nevetes breaks the totem at the top of
// the lane, everyone else takes the gallery on the right with a gap to jump.
b.stairsUp(50, 56, 258, 2.2, 10, 0.2, 0.6)
  .prop({ kind: "crate", pos: { x: 50.5, y: 4.2, z: 264.6 } })
  .prop({ kind: "crate", pos: { x: 51.6, y: 4.2, z: 264.6 } })
  .prop({ kind: "crate", pos: { x: 52.7, y: 4.2, z: 264.6 } })
  .prop({ kind: "crate", pos: { x: 53.8, y: 4.2, z: 264.6 } })
  .prop({ kind: "crate", pos: { x: 54.9, y: 4.2, z: 264.6 } })
  .ground(40, 62, 264, 272, 4.2, "block")
  .node("court", { x: 51, y: 4.2, z: 268 })
  .path("cp5", "court")
  .runner({ x: 44, y: 4.2, z: 268 })
  .runner({ x: 58, y: 4.2, z: 267 })
  .runner({ x: 48, y: 4.2, z: 270.5 })
  .crystalLine({ x: 42, y: 4.2, z: 266 }, { x: 60, y: 4.2, z: 266 }, 5)
  .cage("court-nook", { x: 41.5, y: 4.2, z: 265.5 }, "court")
  // The lane (walls on both sides, ruins mass on the left) and the totem at its top.
  .ground(47, 54, 272, 292, 4.2, "block")
  .wall(40, 47, 272, 292, 4.2, 5)
  .wall(47, 49.5, 272, 290, 4.2, 5)
  .wall(52.5, 54, 272, 290, 4.2, 5)
  .wall(47, 50.35, 290, 291, 4.2, 5)
  .wall(51.65, 54, 290, 291, 4.2, 5)
  .prop({ kind: "totem", pos: { x: 51, y: 4.2, z: 290.5 }, yaw: 180, range: 17.5 })
  .node("lane-bottom", { x: 51, y: 4.2, z: 274 })
  .path("court", "lane-bottom")
  .crystalLine({ x: 51, y: 4.2, z: 277 }, { x: 51, y: 4.2, z: 287 }, 4)
  // The gallery: a gap halfway.
  .ground(54, 62, 272, 280, 4.2, "block")
  .ground(54, 62, 282.5, 292, 4.2, "block")
  .wall(61, 62, 272, 292, 4.2, 5)
  .node("gallery-bottom", { x: 57.5, y: 4.2, z: 275 })
  .path("court", "gallery-bottom")
  .node("gallery-end", { x: 57.5, y: 4.2, z: 288 })
  .path("gallery-bottom", "gallery-end", [{ up: 0, across: 2.5 }])
  .crystalLine({ x: 57.5, y: 4.2, z: 276 }, { x: 57.5, y: 4.2, z: 290 }, 3)
  .cage("gallery-end-nook", { x: 60, y: 4.2, z: 290.5 }, "gallery-end")
  .ground(40, 62, 292, 300, 4.2, "block")
  .node("ruins-top", { x: 51, y: 4.2, z: 296 })
  .key("lane-bottom", "ruins-top", "nevetes")
  .path("gallery-end", "ruins-top")
  .checkpoint("cp6", { x: 56, y: 4.2, z: 297 })
  .path("ruins-top", "cp6")
  // The third spirit gate fences off the spring up to the terraces.
  .spiritGate({ x: 58.6, y: 4.2, z: 296 }, 8, 90);

// --- 10. Windy terraces: two springs up the cliff, runners on the middle terrace ----------
// Each spring stands 2 m before a 4.2 m rock face and throws the hero over its edge, the same
// set-up as the spring by the broken bridge.
b.object({ kind: "spring", pos: { x: 60, y: 4.2, z: 296 }, power: 22, push: { x: 7, z: 0 } })
  .ground(62, 78, 292, 316, 8.4)
  .node("terrace-b", { x: 70, y: 8.4, z: 300 })
  .path("cp6", "terrace-b", [], { oneWay: true, length: 20 })
  .runner({ x: 66, y: 8.4, z: 306 })
  .runner({ x: 75, y: 8.4, z: 310 })
  .crystalLine({ x: 64, y: 8.4, z: 294 }, { x: 76, y: 8.4, z: 294 }, 4)
  .cage("terrace-nook", { x: 63.5, y: 8.4, z: 293.5 }, "terrace-b")
  .object({ kind: "spring", pos: { x: 70, y: 8.4, z: 314 }, power: 22, push: { x: 0, z: 7 } })
  .ground(62, 78, 316, 328, 12.6)
  .node("terrace-c", { x: 70, y: 12.6, z: 320 })
  .path("terrace-b", "terrace-c", [], { oneWay: true, length: 16 })
  .checkpoint("cp7", { x: 65, y: 12.6, z: 324 })
  .path("terrace-c", "cp7")
  .cage("terrace-c-nook", { x: 76.5, y: 12.6, z: 326.5 }, "terrace-c");

// --- 11. Storm ridge: a narrow crest with gaps, up to the Raven's arena -------------------
b.ground(69, 71, 328, 336, 12.6)
  .node("ridge-start", { x: 70, y: 12.6, z: 332 })
  .path("terrace-c", "ridge-start")
  .ground(69, 71, 338, 346, 13.1)
  .ground(69, 71, 348, 354, 12.6)
  .ground(65, 75, 354, 362, 12.6)
  .object({ kind: "spikes", pos: { x: 70, y: 12.6, z: 358 }, length: 1.2, width: 3, yaw: 0 })
  .runner({ x: 73, y: 12.6, z: 360 })
  .cage("ridge-nook", { x: 66, y: 12.6, z: 355.5 }, "ridge-start", [
    { up: 0.5, across: 2 },
    { up: -0.5, across: 2 },
  ])
  .node("ridge-mid", { x: 67, y: 12.6, z: 358 })
  .path("ridge-start", "ridge-mid", [
    { up: 0.5, across: 2 },
    { up: -0.5, across: 2 },
  ])
  .crystalLine({ x: 70, y: 12.6, z: 330 }, { x: 70, y: 12.6, z: 352 }, 6)
  .ground(69, 71, 364.5, 372, 12.6)
  .ground(67, 73, 374, 381, 12.6)
  .crystalLine({ x: 70, y: 12.6, z: 365 }, { x: 70, y: 12.6, z: 371 }, 3)
  .checkpoint("cp8", { x: 70, y: 12.6, z: 377 })
  .cage("cp8-nook", { x: 67.8, y: 12.6, z: 374.8 }, "cp8")
  // The last spirit gate, before the Raven's arena.
  .spiritGate({ x: 70, y: 12.6, z: 380.6 }, 6)
  .path("ridge-mid", "cp8", [
    { up: 0, across: 2.5 },
    { up: 0, across: 2 },
  ]);
const arena = b.arena({ x: 70, y: 12.6, z: 392 }, 9, 180);
b.node("arena", { x: 70, y: 12.6, z: 392 }, "arena").path("cp8", "arena");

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
