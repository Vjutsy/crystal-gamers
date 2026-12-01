import { tuning } from "../tuning.ts";
import type { BossMode } from "./boss.ts";

/** A line under the boss's health bar that tells newcomers what to do now (SPEC-0008). */
export type BossTip = "start" | "grounded" | "dive" | "phase2" | "phase3";

/** What the tips look at, each frame. */
export interface BossTipFacts {
  mode: BossMode;
  phase: number;
  /** A dive is winding up (its shadow is on the ground). */
  diving: boolean;
}

/**
 * Picks the boss-fight tip to show (SPEC-0008): how to bring the Raven down when the fight
 * starts, to hit it while it is down, to run from the first dive, and a word at each new
 * phase. Each tip shows once per fight for `tuning.boss.tipTime` seconds; a wipe starts over.
 * Pure: no clock, the caller passes `dt`.
 */
export class BossTips {
  private seen = new Set<BossTip>();
  private current: BossTip | null = null;
  private t = 0;
  private prevMode: BossMode | null = null;

  update(f: BossTipFacts, dt: number): BossTip | null {
    if (f.mode === "waiting" || f.mode === "dead") {
      if (f.mode === "waiting") this.seen.clear();
      this.current = null;
      this.prevMode = f.mode;
      return null;
    }
    const wanted: BossTip[] = [];
    if (this.prevMode === "waiting" || this.prevMode === null) wanted.push("start");
    if (f.mode === "falling" || f.mode === "ground") wanted.push("grounded");
    if (f.diving) wanted.push("dive");
    if (f.phase >= 2) wanted.push("phase2");
    if (f.phase >= 3) wanted.push("phase3");
    this.prevMode = f.mode;
    const next = wanted.find((w) => !this.seen.has(w));
    if (next) {
      this.seen.add(next);
      this.current = next;
      this.t = 0;
      return next;
    }
    if (this.current) {
      this.t += dt;
      if (this.t >= tuning.boss.tipTime) this.current = null;
    }
    return this.current;
  }
}
