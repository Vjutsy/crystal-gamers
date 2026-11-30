import { cliffsLevel } from "./cliffs.ts";
import { testLevel } from "./test-level.ts";
import type { Level } from "./types.ts";

/** Every level a room can be created with (SPEC-0005). */
export const LEVELS = {
  cliffs: cliffsLevel,
  playground: testLevel,
} satisfies Record<string, Level>;

export type LevelId = keyof typeof LEVELS;

/** The level a new room gets when none is asked for. Stays the playground until the cliffs are done. */
export const DEFAULT_LEVEL: LevelId = "playground";

export function isLevelId(v: unknown): v is LevelId {
  return typeof v === "string" && Object.hasOwn(LEVELS, v);
}

export function levelById(id: unknown): Level {
  return LEVELS[isLevelId(id) ? id : DEFAULT_LEVEL];
}
