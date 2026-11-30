import { describe, expect, it } from "vitest";
import { cliffsLevel } from "./cliffs.ts";
import { jumpFailures, validateLevel } from "./validate.ts";

describe("Cliffs over the sea", () => {
  it("has every jump on the shared way within every hero's plain jump", () => {
    for (const l of cliffsLevel.route?.links ?? []) {
      if (l.needs) continue;
      for (const j of l.jumps ?? []) expect(jumpFailures(j), `${l.from}→${l.to}`).toEqual([]);
    }
  });

  it("puts every place on the route map on ground, and has a checkpoint post at each checkpoint", () => {
    const problems = validateLevel(cliffsLevel).filter(
      (p) =>
        p.includes("not standing on ground") ||
        p.includes("checkpoint post") ||
        p.includes("is listed twice"),
    );
    expect(problems).toEqual([]);
  });

  it("has a way round every key", () => {
    expect(validateLevel(cliffsLevel).filter((p) => p.includes("no way round"))).toEqual([]);
  });
});
