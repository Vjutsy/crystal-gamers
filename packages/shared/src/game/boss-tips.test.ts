import { describe, expect, it } from "vitest";
import { tuning } from "../tuning.ts";
import { BossTips } from "./boss-tips.ts";

const air = { mode: "air" as const, phase: 1, diving: false };
const step = (tips: BossTips, s: Parameters<BossTips["update"]>[0], secs = 1 / 60) => {
  let out = tips.update(s, 0);
  for (let i = 0; i < Math.round(secs * 60); i++) out = tips.update(s, 1 / 60);
  return out;
};

describe("BossTips", () => {
  it("says nothing before the fight", () => {
    expect(step(new BossTips(), { mode: "waiting", phase: 1, diving: false })).toBeNull();
  });

  it("explains how to bring it down when the fight starts, then goes quiet", () => {
    const tips = new BossTips();
    step(tips, { mode: "waiting", phase: 1, diving: false });
    expect(step(tips, air)).toBe("start");
    expect(step(tips, air, tuning.boss.tipTime + 0.1)).toBeNull();
  });

  it("tells you to hit it while it is down, the first time only", () => {
    const tips = new BossTips();
    step(tips, air, tuning.boss.tipTime + 1);
    expect(step(tips, { ...air, mode: "ground" })).toBe("grounded");
    step(tips, { ...air, mode: "ground" }, tuning.boss.tipTime + 1);
    step(tips, air, 1);
    expect(step(tips, { ...air, mode: "ground" })).toBeNull();
  });

  it("warns about the first dive's shadow", () => {
    const tips = new BossTips();
    step(tips, air, tuning.boss.tipTime + 1);
    expect(step(tips, { ...air, diving: true })).toBe("dive");
  });

  it("marks each new phase", () => {
    const tips = new BossTips();
    step(tips, air, tuning.boss.tipTime + 1);
    expect(step(tips, { ...air, phase: 2 })).toBe("phase2");
    step(tips, { ...air, phase: 2 }, tuning.boss.tipTime + 1);
    expect(step(tips, { ...air, phase: 3 })).toBe("phase3");
  });

  it("a newer tip replaces the one on screen", () => {
    const tips = new BossTips();
    step(tips, air);
    expect(step(tips, { ...air, mode: "falling" })).toBe("grounded");
  });

  it("starts over after a wipe (the fight resets to waiting)", () => {
    const tips = new BossTips();
    step(tips, air, tuning.boss.tipTime + 1);
    step(tips, { ...air, mode: "waiting" });
    expect(step(tips, air)).toBe("start");
  });
});
