import { type HeroId, heroes } from "@cg/shared";

/**
 * Hero poses (SPEC-0009): what every joint of a hero does this frame, from what the hero is
 * doing. Pure and deterministic (no clock, no Babylon): `PoseState` carries the run cycle and
 * the blinking from frame to frame, the caller passes `dt`. Applying a pose to the rig's
 * nodes is `applyPose` in hero-model.ts.
 *
 * Angles in radians, about the joint's local X unless said otherwise:
 * - hips and shoulders: negative swings the limb forward;
 * - knees: positive bends the shin back (never forward);
 * - elbows: negative bends the forearm forward (never backward).
 */
export interface PoseInput {
  hero: HeroId;
  /** Horizontal speed, m/s. */
  speed: number;
  /** Vertical speed, m/s (positive = rising). */
  vy: number;
  grounded: boolean;
  /** Seconds since the last swing of the weapon (big = none). */
  attackT: number;
  charging: boolean;
  rolling: boolean;
  pounding: boolean;
  dashing: boolean;
  downed: boolean;
  /** Seconds since the hero was hit (big = none). */
  hurtT: number;
  /** Seconds since the hero got up (revived or back on a checkpoint). */
  upT: number;
  /** Seconds since landing, and how hard (0..1). */
  landT: number;
  landImpact: number;
  /** Seconds since leaving the ground with a jump. */
  jumpT: number;
  /** Seconds since a jump in mid-air (Nevetes' double jump). */
  airJumpT: number;
  /** Seconds standing still. */
  idleT: number;
  /** The level is beaten: victory pose. */
  won: boolean;
}

export interface Pose {
  hipL: number;
  kneeL: number;
  hipR: number;
  kneeR: number;
  shoulderL: number;
  elbowL: number;
  shoulderR: number;
  elbowR: number;
  /** Arms out to the side (about Z), each positive away from the body. */
  armOutL: number;
  armOutR: number;
  /** Torso forward (+) or back (−). */
  lean: number;
  headYaw: number;
  /** Hips up/down from rest, metres. */
  bob: number;
  /** Height scale of the whole figure (squash < 1 < stretch); width keeps the volume. */
  squash: number;
  /** Somersault, about the hero's side axis. */
  flip: number;
  /** Lying on the back: 0 upright … π/2 flat. */
  lying: number;
  /** Eyes open 1 … closed 0. */
  eyes: number;
  /** Brows: −1 scared … 0 calm … 1 frowning. */
  brow: number;
  face: "open" | "x";
  /** Stars circling the head (knocked out). */
  stars: boolean;
  /** Hood, cloak or plume swing. */
  sway: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => {
  const x = clamp(k, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Frame-to-frame memory of a hero's animation. */
export class PoseState {
  phase = 0;
  time = 0;
  private seed: number;
  nextBlink: number;
  blinkUntil = -1;

  constructor(hero: HeroId) {
    this.seed = [...hero].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
    this.nextBlink = 1.5 + this.rand() * 2;
  }

  /** Seeded random (no Math.random: the same hero blinks the same way every time). */
  rand(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 2 ** 32;
  }
}

/** Arms (and a bit of body) at the height of each hero's strike. */
const STRIKE: Record<HeroId, Partial<Pose>> = {
  // A straight punch with the rocket gauntlet.
  rubfir: { shoulderR: -1.6, elbowR: -0.1, shoulderL: 0.3, elbowL: -1.2, lean: 0.3 },
  // A shove with the shield (left arm), the other arm braced.
  nevetes: { shoulderL: -1.5, elbowL: -0.2, shoulderR: -0.9, elbowR: -0.9, lean: 0.25 },
  // A long lunge with the spear.
  erl: { shoulderR: -1.4, elbowR: -0.05, shoulderL: -0.9, elbowL: -0.4, lean: 0.35, hipL: -0.6, kneeR: 0.6 },
  // The whip cracks round in a wide arc.
  emi: { shoulderR: -1.7, elbowR: -0.3, armOutR: 0.9, shoulderL: 0.4, elbowL: -0.6, lean: 0.15 },
};

/** Each hero's way of celebrating. */
const VICTORY: Record<HeroId, Partial<Pose>> = {
  rubfir: { shoulderL: -2.8, elbowL: -0.3, shoulderR: -2.8, elbowR: -0.3, armOutL: 0.4, armOutR: 0.4 },
  nevetes: { shoulderL: -2.6, elbowL: -0.2, shoulderR: -0.6, elbowR: -1.2 },
  erl: { shoulderR: -3.0, elbowR: -0.1, shoulderL: -0.2, elbowL: -1.0, armOutL: 0.6 },
  emi: { shoulderR: -2.2, elbowR: -1.4, shoulderL: -1.2, elbowL: -0.6, lean: -0.1 },
};

function blend(p: Pose, target: Partial<Pose>, k: number) {
  for (const [key, v] of Object.entries(target) as [keyof Pose, number][]) {
    (p as unknown as Record<string, number>)[key] = lerp(p[key] as number, v, k);
  }
}

/** The pose for this frame. Advances `s` by `dt`. */
export function poseFor(s: PoseState, p: PoseInput, dt: number): Pose {
  s.time += dt;
  const t = s.time;
  const run = clamp(p.speed / 7, 0, 1.3);
  s.phase += dt * (3 + p.speed * 1.5);
  const sin = Math.sin(s.phase);

  // Standing / running.
  const hip = sin * 0.65 * run;
  const pose: Pose = {
    hipL: hip,
    hipR: -hip,
    kneeL: run * (0.2 + 0.9 * Math.max(0, Math.sin(s.phase - 1.2))),
    kneeR: run * (0.2 + 0.9 * Math.max(0, Math.sin(s.phase - 1.2 + Math.PI))),
    // Each arm swings with the opposite leg.
    shoulderL: -hip * 0.85,
    shoulderR: hip * 0.85,
    elbowL: -0.15 - 0.6 * Math.min(1, run),
    elbowR: -0.15 - 0.6 * Math.min(1, run),
    armOutL: 0.12,
    armOutR: 0.12,
    lean: run * 0.22,
    headYaw: 0,
    bob: p.grounded ? Math.abs(Math.cos(s.phase)) * run * 0.05 : 0,
    squash: 1,
    flip: 0,
    lying: 0,
    eyes: 1,
    brow: 0,
    face: "open",
    stars: false,
    sway: -run * 0.35 + Math.sin(t * 3) * 0.05 - Math.max(0, p.vy) * 0.03,
  };
  // Breathing.
  pose.bob += Math.sin(t * 2.2) * 0.012 * (1 - Math.min(1, run));

  if (!p.grounded && !p.downed) {
    // Knees up while rising, legs reaching down while falling, arms up for balance.
    const up = clamp(p.vy / 8, -1, 1);
    blend(
      pose,
      {
        hipL: -0.6 * up - 0.3,
        hipR: 0.2 * up + 0.1,
        kneeL: 0.9,
        kneeR: 0.4 + 0.4 * up,
        shoulderL: -1.0 - 0.3 * up,
        shoulderR: -1.0 - 0.3 * up,
        elbowL: -0.4,
        elbowR: -0.4,
        armOutL: 0.4,
        armOutR: 0.4,
        lean: 0.1,
      },
      1,
    );
    if (p.jumpT < 0.15) pose.squash = 1 + 0.15 * (1 - p.jumpT / 0.15);
  }
  if (p.hero === "nevetes" && p.airJumpT < 0.4 && !p.grounded) {
    // Double jump: a quick tucked somersault.
    pose.flip = -Math.PI * 2 * smooth(p.airJumpT / 0.4);
    blend(pose, { kneeL: 1.8, kneeR: 1.8, hipL: -1.2, hipR: -1.2, shoulderL: -1.4, shoulderR: -1.4 }, 1);
  }
  if (p.pounding) {
    blend(
      pose,
      {
        hipL: -1.2,
        hipR: -1.2,
        kneeL: 1.6,
        kneeR: 1.6,
        shoulderL: -2.6,
        shoulderR: -2.6,
        elbowL: -0.2,
        elbowR: -0.2,
        lean: 0.3,
      },
      1,
    );
  }
  if (p.dashing) {
    blend(
      pose,
      {
        hipL: -0.7,
        hipR: 0.4,
        kneeL: 0.4,
        kneeR: 1.0,
        shoulderL: 0.9,
        shoulderR: 0.9,
        elbowL: -0.2,
        elbowR: -0.2,
        lean: 0.7,
      },
      1,
    );
    pose.squash = 1.1;
  }
  if (p.charging || p.rolling) {
    // Curled up into a ball.
    blend(
      pose,
      {
        hipL: -1.5,
        hipR: -1.5,
        kneeL: 2.2,
        kneeR: 2.2,
        shoulderL: -1.6,
        shoulderR: -1.6,
        elbowL: -1.4,
        elbowR: -1.4,
        lean: 0.9,
      },
      1,
    );
    pose.bob = 0;
  }

  // Landing: knees give, the body squashes, harder for a longer fall.
  if (p.landT < 0.35 && p.grounded) {
    const k = p.landImpact * (1 - p.landT / 0.35) ** 2;
    pose.squash = Math.min(pose.squash, 1 - 0.3 * k);
    pose.kneeL += k;
    pose.kneeR += k;
    pose.hipL -= k * 0.5;
    pose.hipR -= k * 0.5;
    pose.bob -= k * 0.12;
  }

  // Weapon: a short wind-up, the strike held, then back to rest by the next swing.
  const cd = heroes[p.hero].weapon.melee.cooldown;
  const striking = p.attackT < cd && !p.charging && !p.rolling && !p.downed;
  if (striking) {
    const wind = 0.04;
    const strikeEnd = cd * 0.45;
    if (p.attackT < wind) {
      const back = p.attackT / wind;
      pose.shoulderR += 0.65 * back;
      pose.elbowR = lerp(pose.elbowR, -1.3, back);
      pose.lean -= 0.1 * back;
    } else {
      const k = p.attackT < strikeEnd ? 1 : 1 - smooth((p.attackT - strikeEnd) / (cd - strikeEnd));
      blend(pose, STRIKE[p.hero], k);
    }
    pose.brow = 0.8;
  }

  // Standing still a while: each hero's own fidget.
  const still = p.grounded && p.speed < 0.3 && !striking && !p.downed && !p.won;
  if (still && p.idleT > 5) {
    const w = smooth((p.idleT - 5) / 0.5);
    const fidget: Partial<Pose> =
      p.hero === "rubfir"
        ? // Cracks the knuckles of the gauntlet.
          { shoulderR: -0.9, elbowR: -1.6 + 0.3 * Math.sin(t * 8), shoulderL: -0.8, elbowL: -1.4 }
        : p.hero === "nevetes"
          ? // Looks around, a bit worried.
            { headYaw: 0.8 * Math.sin(t * 1.5), shoulderL: -0.5, elbowL: -0.9 }
          : p.hero === "erl"
            ? // Leans on the spear.
              { shoulderR: -0.6, elbowR: -1.1, lean: -0.05, hipL: 0.15, armOutR: 0.3 }
            : // Twirls the whip.
              {
                shoulderR: -1.2 + 0.3 * Math.sin(t * 5),
                armOutR: 0.5,
                elbowR: -0.7 + 0.5 * Math.sin(t * 10),
              };
    blend(pose, fidget, w);
  }

  if (p.won && !p.downed) {
    blend(pose, VICTORY[p.hero], 1);
    pose.bob += Math.abs(Math.sin(t * 5)) * 0.08;
  }

  // Hit: flinch back, arms up, scared.
  if (p.hurtT < 0.35 && !p.downed) {
    const h = 1 - p.hurtT / 0.35;
    pose.lean = lerp(pose.lean, -0.5, h);
    pose.shoulderL = lerp(pose.shoulderL, -0.8, h);
    pose.shoulderR = lerp(pose.shoulderR, -0.8, h);
    pose.brow = lerp(pose.brow, -1, h);
  }

  if (p.downed) {
    // On its back, limbs loose, seeing stars.
    blend(
      pose,
      {
        hipL: -0.2,
        hipR: 0.1,
        kneeL: 0.3,
        kneeR: 0.1,
        shoulderL: -0.3,
        shoulderR: 0.2,
        elbowL: -0.3,
        elbowR: -0.2,
        lean: 0,
      },
      1,
    );
    pose.armOutL = pose.armOutR = 0.6;
    pose.lying = (Math.PI / 2) * 0.95;
    pose.face = "x";
    pose.stars = true;
    pose.bob = 0;
    pose.squash = 1;
  } else if (p.upT < 0.6) {
    // Getting up: from lying to standing, knees bent.
    const k = 1 - smooth(p.upT / 0.6);
    pose.lying = (Math.PI / 2) * 0.95 * k;
    pose.kneeL += 0.8 * k;
    pose.kneeR += 0.8 * k;
  }

  // Blinking (not while knocked out: then the eyes are crosses).
  if (t >= s.nextBlink && s.blinkUntil < t) {
    s.blinkUntil = t + 0.12;
    s.nextBlink = t + 2 + s.rand() * 3;
  }
  if (t < s.blinkUntil) pose.eyes = 0.1;
  if (pose.brow > 0.5) pose.eyes = Math.min(pose.eyes, 0.7);

  // Joints never bend the wrong way.
  pose.kneeL = clamp(pose.kneeL, 0, 2.4);
  pose.kneeR = clamp(pose.kneeR, 0, 2.4);
  pose.elbowL = clamp(pose.elbowL, -2.4, 0);
  pose.elbowR = clamp(pose.elbowR, -2.4, 0);
  pose.squash = clamp(pose.squash, 0.6, 1.4);
  return pose;
}
