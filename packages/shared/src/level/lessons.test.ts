import { describe, expect, it } from "vitest";
import { tuning } from "../tuning.ts";
import { cliffsLevel } from "./cliffs.ts";
import { LESSONS, LessonBook, type LessonFacts, type LessonSpot, lessonSpots } from "./lessons.ts";

const at = (x: number, z: number, y = 0) => ({ x, y, z });
const facts = (pos = at(0, 0), more: Partial<LessonFacts> = {}): LessonFacts => ({
  pos,
  downed: [],
  used: new Set(),
  ...more,
});
/** Runs the book for `secs` seconds of 60 Hz frames with the same facts. */
function run(book: LessonBook, f: LessonFacts, secs: number) {
  let out: LessonSpot | null = null;
  for (let i = 0; i < Math.round(secs * 60); i++) out = book.update(f, 1 / 60);
  return out;
}

describe("lessonSpots", () => {
  it("finds a spot for every kind of new thing in the first level", () => {
    const kinds = new Set(lessonSpots(cliffsLevel).map((s) => s.lesson));
    for (const k of [
      "spring",
      "booster",
      "spikes",
      "lever",
      "plate",
      "cracked",
      "cage",
      "spiritGate",
      "enemy",
    ])
      expect(kinds, k).toContain(k);
  });

  it("ties prop lessons to the prop's index in the level", () => {
    const level = cliffsLevel;
    for (const s of lessonSpots(level)) {
      if (s.prop === undefined) continue;
      expect(level.props?.[s.prop]?.kind).toBe(s.lesson);
    }
  });

  it("knows every lesson it can produce", () => {
    for (const s of lessonSpots(cliffsLevel)) expect(LESSONS).toContain(s.lesson);
  });
});

describe("LessonBook", () => {
  const lever: LessonSpot = { lesson: "lever", pos: at(5, 0), prop: 3 };
  const spring: LessonSpot = { lesson: "spring", pos: at(-5, 0) };
  const r = tuning.lessons.radius;

  it("shows the nearest new thing within reach, nothing when far", () => {
    const book = new LessonBook([lever, spring]);
    expect(book.update(facts(at(0, 50)), 1 / 60)).toBeNull();
    expect(book.update(facts(at(4, 0)), 1 / 60)?.lesson).toBe("lever");
  });

  it("ignores spots far above or below (another tier of the cliff)", () => {
    const book = new LessonBook([lever]);
    expect(book.update(facts(at(5, 0, tuning.lessons.height + 1)), 1 / 60)).toBeNull();
  });

  it("keeps showing the current lesson while you stay a little beyond reach", () => {
    const book = new LessonBook([lever]);
    book.update(facts(at(5, 0)), 1 / 60);
    expect(book.update(facts(at(5 + r + 0.5, 0)), 1 / 60)?.lesson).toBe("lever");
    expect(book.update(facts(at(5 + tuning.lessons.keepRadius + 1, 0)), 1 / 60)).toBeNull();
  });

  it("learns a prop lesson once that prop is used, and never shows it again", () => {
    const book = new LessonBook([lever, { lesson: "lever", pos: at(40, 0), prop: 9 }]);
    run(book, facts(at(5, 0)), 1);
    expect(book.update(facts(at(5, 0), { used: new Set([3]) }), 1 / 60)).toBeNull();
    expect(book.learned.has("lever")).toBe(true);
    // A second lever elsewhere: already known.
    expect(run(book, facts(at(40, 0)), 1)).toBeNull();
  });

  it("does not learn a prop lesson from another prop being used", () => {
    const book = new LessonBook([lever]);
    run(book, facts(at(5, 0)), 1);
    expect(book.update(facts(at(5, 0), { used: new Set([7]) }), 1 / 60)?.lesson).toBe("lever");
  });

  it("learns a passive lesson (spring) after it was on screen long enough", () => {
    const book = new LessonBook([spring]);
    expect(run(book, facts(at(-5, 0)), tuning.lessons.passiveTime - 0.5)?.lesson).toBe("spring");
    expect(run(book, facts(at(-5, 0)), 1)).toBeNull();
    expect(book.learned.has("spring")).toBe(true);
  });

  it("stops nagging: any lesson counts as learned after a long while on screen", () => {
    const book = new LessonBook([lever]);
    expect(run(book, facts(at(5, 0)), tuning.lessons.maxShow + 0.5)).toBeNull();
  });

  it("shows how to revive when a friend is down nearby, learned once they are up", () => {
    const book = new LessonBook([]);
    const down = facts(at(0, 0), { downed: [at(2, 0)] });
    expect(book.update(down, 1 / 60)?.lesson).toBe("revive");
    run(book, down, 1);
    expect(book.update(facts(at(0, 0)), 1 / 60)).toBeNull();
    expect(book.learned.has("revive")).toBe(true);
  });

  it("starts from lessons learned earlier (kept between visits)", () => {
    const book = new LessonBook([lever], ["lever"]);
    expect(book.update(facts(at(5, 0)), 1 / 60)).toBeNull();
  });
});
