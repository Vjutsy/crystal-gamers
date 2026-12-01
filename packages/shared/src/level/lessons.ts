import type { Vec3 } from "../math.ts";
import { tuning } from "../tuning.ts";
import type { Level } from "./types.ts";

/**
 * Things a newcomer has to be taught once (SPEC-0008): each gets a short hint next to it the
 * first time a hero comes near.
 */
export const LESSONS = [
  "spring",
  "booster",
  "spikes",
  "crate",
  "lever",
  "plate",
  "cracked",
  "totem",
  "cage",
  "spiritGate",
  "enemy",
  "revive",
] as const;
export type Lesson = (typeof LESSONS)[number];

/** A place in the level where a lesson can be given. */
export interface LessonSpot {
  lesson: Lesson;
  pos: Vec3;
  /** For a prop: its index in `level.props` (using that prop teaches the lesson). */
  prop?: number;
}

/** Lessons that are "learned" by being seen: there is nothing in particular to do with them. */
const PASSIVE: ReadonlySet<Lesson> = new Set(["spring", "booster", "spikes", "enemy"]);

/** Every place in the level a lesson can be given, in level order. */
export function lessonSpots(level: Level): LessonSpot[] {
  const out: LessonSpot[] = [];
  for (const o of level.objects ?? []) {
    if (o.kind === "spring" || o.kind === "booster" || o.kind === "spikes")
      out.push({ lesson: o.kind, pos: o.pos });
  }
  (level.props ?? []).forEach((p, i) => {
    if (p.kind === "dummy" || p.kind === "gate") return;
    out.push({ lesson: p.kind, pos: p.pos, prop: i });
  });
  for (const e of level.enemies ?? []) out.push({ lesson: "enemy", pos: e.pos });
  return out;
}

/** What happened this frame, as far as lessons care. */
export interface LessonFacts {
  /** Our hero's feet. */
  pos: Vec3;
  /** Friends who are down (waiting to be revived), anywhere. */
  downed: Vec3[];
  /** Props (level indices) that changed this frame: pulled, pressed, broken, filled. */
  used: ReadonlySet<number>;
}

function near(a: Vec3, b: Vec3, radius: number): boolean {
  return Math.hypot(a.x - b.x, a.z - b.z) <= radius && Math.abs(a.y - b.y) <= tuning.lessons.height;
}

/**
 * Which hint to show, frame by frame. A hint appears by the nearest new thing in reach, stays
 * while the hero lingers, and is learned for good once it is used (a prop), seen long enough
 * (a spring, spikes) or after a long while anyway. Pure: no clock, the caller passes `dt`.
 */
export class LessonBook {
  readonly learned: Set<Lesson>;
  private current: LessonSpot | null = null;
  /** Seconds each lesson has been on screen, over all its spots. */
  private shown = new Map<Lesson, number>();

  constructor(
    private readonly spots: readonly LessonSpot[],
    learned: Iterable<Lesson> = [],
  ) {
    this.learned = new Set(learned);
  }

  update(f: LessonFacts, dt: number): LessonSpot | null {
    const k = tuning.lessons;
    const cur = this.current;
    if (cur) {
      const used = cur.prop !== undefined && f.used.has(cur.prop);
      const t = (this.shown.get(cur.lesson) ?? 0) + dt;
      this.shown.set(cur.lesson, t);
      const seen = (PASSIVE.has(cur.lesson) && t >= k.passiveTime) || t >= k.maxShow;
      const revived = cur.lesson === "revive" && f.downed.length === 0;
      if (used || seen || revived) {
        this.learned.add(cur.lesson);
        this.current = null;
      } else if (cur.lesson === "revive") {
        const still = f.downed.some((d) => near(f.pos, d, k.keepRadius));
        if (!still) this.current = null;
      } else if (!near(f.pos, cur.pos, k.keepRadius)) {
        this.current = null;
      }
    }
    if (this.current) return this.current;
    // A friend down nearby comes first: it is the most urgent thing to know.
    if (!this.learned.has("revive")) {
      const d = f.downed.find((p) => near(f.pos, p, k.radius));
      if (d) {
        this.current = { lesson: "revive", pos: d };
        return this.current;
      }
    }
    let best: LessonSpot | null = null;
    let bestD = Number.POSITIVE_INFINITY;
    for (const s of this.spots) {
      if (this.learned.has(s.lesson) || !near(f.pos, s.pos, k.radius)) continue;
      const d = Math.hypot(f.pos.x - s.pos.x, f.pos.z - s.pos.z);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    this.current = best;
    return best;
  }
}
