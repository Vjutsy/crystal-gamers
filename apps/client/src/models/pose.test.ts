import { HERO_IDS, type HeroId, heroes } from "@cg/shared";
import { describe, expect, it } from "vitest";
import { type Pose, type PoseInput, PoseState, poseFor } from "./pose.ts";

const DT = 1 / 60;
const idle = (hero: HeroId, more: Partial<PoseInput> = {}): PoseInput => ({
  hero,
  speed: 0,
  vy: 0,
  grounded: true,
  attackT: 99,
  charging: false,
  rolling: false,
  pounding: false,
  dashing: false,
  downed: false,
  hurtT: 99,
  upT: 99,
  landT: 99,
  landImpact: 0,
  jumpT: 99,
  airJumpT: 99,
  idleT: 0,
  won: false,
  ...more,
});
/** Plays `secs` of frames; `input(t)` may change over time. Returns every pose. */
function play(
  hero: HeroId,
  secs: number,
  input: (t: number) => Partial<PoseInput>,
  s = new PoseState(hero),
): Pose[] {
  const out: Pose[] = [];
  for (let i = 0; i < Math.round(secs / DT); i++) out.push(poseFor(s, idle(hero, input(i * DT)), DT));
  return out;
}
const last = <T>(a: T[]) => a[a.length - 1] as T;
const ANGLES: (keyof Pose)[] = [
  "hipL",
  "kneeL",
  "hipR",
  "kneeR",
  "shoulderL",
  "elbowL",
  "shoulderR",
  "elbowR",
  "lean",
  "headYaw",
  "flip",
];

describe("poseFor", () => {
  it("is deterministic: the same frames give the same poses", () => {
    const run = (t: number) => ({ speed: 7, attackT: t > 1 ? t - 1 : 99, idleT: 0 });
    expect(play("erl", 3, run)).toEqual(play("erl", 3, run));
  });

  it("never bends a knee forwards or an elbow backwards, and gives no NaN", () => {
    for (const hero of HERO_IDS) {
      // A messy mix of everything, frame after frame.
      const poses = play(hero, 12, (t) => ({
        speed: 9 * Math.abs(Math.sin(t)),
        vy: 10 * Math.sin(t * 3),
        grounded: Math.sin(t * 3) < 0.3,
        attackT: t % 1.3,
        rolling: t % 5 > 4,
        pounding: t % 7 > 6.6,
        dashing: t % 6 > 5.7,
        hurtT: t % 4,
        landT: t % 2,
        landImpact: 0.8,
        airJumpT: t % 3,
        idleT: t > 9 ? t - 9 : 0,
        downed: t > 11,
      }));
      for (const p of poses) {
        for (const k of ANGLES) expect(Number.isFinite(p[k] as number), `${hero} ${k}`).toBe(true);
        expect(p.kneeL).toBeGreaterThanOrEqual(0);
        expect(p.kneeR).toBeGreaterThanOrEqual(0);
        expect(p.elbowL).toBeLessThanOrEqual(0);
        expect(p.elbowR).toBeLessThanOrEqual(0);
        expect(p.squash).toBeGreaterThan(0.5);
        expect(p.squash).toBeLessThan(1.5);
      }
    }
  });

  it("runs with the legs swinging opposite each other, knees bending, leaning in", () => {
    const poses = play("rubfir", 2, () => ({ speed: 8 }));
    const swing = Math.max(...poses.map((p) => Math.abs(p.hipL - p.hipR)));
    expect(swing).toBeGreaterThan(0.8);
    for (const p of poses.slice(30)) expect(Math.sign(p.hipL) * Math.sign(p.hipR)).toBeLessThanOrEqual(0);
    expect(Math.max(...poses.map((p) => p.kneeL))).toBeGreaterThan(0.6);
    expect(last(poses).lean).toBeGreaterThan(0.15);
  });

  it("squashes on a hard landing and springs back", () => {
    const s = new PoseState("emi");
    const soft = poseFor(s, idle("emi", { landT: 0.05, landImpact: 0.2 }), DT).squash;
    const hard = poseFor(new PoseState("emi"), idle("emi", { landT: 0.05, landImpact: 1 }), DT).squash;
    expect(hard).toBeLessThan(soft);
    expect(hard).toBeLessThan(0.85);
    expect(last(play("emi", 0.6, (t) => ({ landT: 0.05 + t, landImpact: 1 }))).squash).toBeCloseTo(1, 2);
  });

  it("stretches up at take-off", () => {
    expect(
      poseFor(new PoseState("erl"), idle("erl", { grounded: false, vy: 10, jumpT: 0.06 }), DT).squash,
    ).toBeGreaterThan(1.05);
  });

  it("each hero's strike reaches forward right after the swing, and is over by the next one", () => {
    for (const hero of HERO_IDS) {
      const cd = heroes[hero].weapon.melee.cooldown;
      const rest = poseFor(new PoseState(hero), idle(hero), DT);
      const strike = poseFor(new PoseState(hero), idle(hero, { attackT: cd * 0.25 }), DT);
      const done = poseFor(new PoseState(hero), idle(hero, { attackT: cd }), DT);
      // Arms swing forward with negative x: the striking arm is well ahead of where it rests.
      const reach = Math.min(strike.shoulderR - rest.shoulderR, strike.shoulderL - rest.shoulderL);
      expect(reach, hero).toBeLessThan(-0.7);
      expect(done.shoulderR, hero).toBeCloseTo(rest.shoulderR, 1);
      expect(done.shoulderL, hero).toBeCloseTo(rest.shoulderL, 1);
    }
  });

  it("winds up before the strike: the arm first goes back", () => {
    const rest = poseFor(new PoseState("rubfir"), idle("rubfir"), DT);
    const wind = poseFor(new PoseState("rubfir"), idle("rubfir", { attackT: 0.02 }), DT);
    expect(wind.shoulderR).toBeGreaterThan(rest.shoulderR);
  });

  it("flinches back with a scared face when hit", () => {
    const p = poseFor(new PoseState("nevetes"), idle("nevetes", { hurtT: 0.08 }), DT);
    expect(p.lean).toBeLessThan(-0.2);
    expect(p.brow).toBeLessThan(0);
  });

  it("frowns while striking", () => {
    expect(poseFor(new PoseState("erl"), idle("erl", { attackT: 0.1 }), DT).brow).toBeGreaterThan(0.5);
  });

  it("lies on its back with crossed-out eyes and stars when knocked out", () => {
    const p = poseFor(new PoseState("emi"), idle("emi", { downed: true }), DT);
    expect(p.lying).toBeGreaterThan(1.2);
    expect(p.face).toBe("x");
    expect(p.stars).toBe(true);
  });

  it("gets up after a revive rather than popping upright", () => {
    const p = poseFor(new PoseState("emi"), idle("emi", { upT: 0.1 }), DT);
    expect(p.lying).toBeGreaterThan(0.3);
    expect(poseFor(new PoseState("emi"), idle("emi", { upT: 1 }), DT).lying).toBe(0);
  });

  it("blinks now and then", () => {
    const poses = play("rubfir", 10, () => ({}));
    expect(Math.min(...poses.map((p) => p.eyes))).toBeLessThan(0.3);
    expect(poses.filter((p) => p.eyes > 0.9).length).toBeGreaterThan(poses.length * 0.8);
  });

  it("Nevetes flips on her double jump", () => {
    const flips = play("nevetes", 0.5, (t) => ({ grounded: false, vy: 6, airJumpT: t }));
    expect(Math.max(...flips.map((p) => Math.abs(p.flip)))).toBeGreaterThan(3);
    expect(last(play("nevetes", 1, (t) => ({ grounded: false, airJumpT: t }))).flip).toBe(0);
  });

  it("fidgets in its own way after standing still a while", () => {
    const fidget = (hero: HeroId) => play(hero, 2, (t) => ({ idleT: 6 + t }));
    const calm = (hero: HeroId) => play(hero, 2, () => ({ idleT: 1 }));
    for (const hero of HERO_IDS) {
      const move = (ps: Pose[]) =>
        Math.max(
          ...ps.map(
            (p) => Math.abs(p.shoulderR) + Math.abs(p.elbowR) + Math.abs(p.headYaw) + Math.abs(p.shoulderL),
          ),
        );
      expect(move(fidget(hero)), hero).toBeGreaterThan(move(calm(hero)) + 0.3);
    }
  });

  it("strikes a victory pose of its own at the end of the level", () => {
    const wins = HERO_IDS.map((h) => last(play(h, 1, () => ({ won: true }))));
    for (const [i, w] of wins.entries()) {
      const rest = last(play(HERO_IDS[i] as HeroId, 1, () => ({})));
      expect(Math.abs(w.shoulderL - rest.shoulderL) + Math.abs(w.shoulderR - rest.shoulderR)).toBeGreaterThan(
        1,
      );
    }
    const keys = wins.map(
      (w) => `${w.shoulderL.toFixed(1)} ${w.shoulderR.toFixed(1)} ${w.elbowR.toFixed(1)}`,
    );
    expect(new Set(keys).size).toBe(4);
  });
});
