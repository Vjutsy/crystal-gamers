/** none | pound (Rubfir) | doubleJump (Nevetes) | airDash (Erl) | ramSpin (Emi, used by breakables) */
export type TrickKind = "none" | "pound" | "doubleJump" | "airDash" | "ramSpin";

/**
 * All gameplay numbers live here, not in logic code.
 * Units: metres, seconds, degrees. The ?debug panel edits these live (SPEC-0001 step 3).
 */
export const tuning = {
  capsule: {
    /** Half of the cylinder part; total height = 2 * (halfHeight + radius). */
    halfHeight: 0.45,
    radius: 0.4,
    /** Gap kept between the capsule and the level, avoids getting stuck. */
    skin: 0.02,
    /** Steepest slope (degrees) the hero can walk up. */
    maxSlopeDeg: 45,
    /** Steps up to this height (m) are climbed automatically. */
    stepHeight: 0.35,
    stepMinWidth: 0.2,
    /** Keeps the hero glued to the ground when running down slopes or off small bumps. */
    snapToGround: 0.3,
  },
  move: {
    /** m/s² while a direction is held */
    accel: 26,
    /** m/s² of slowdown when no direction is held */
    friction: 34,
    /** m/s² of extra braking when pushing against the current direction (fast turnaround) */
    turnDecel: 70,
    /** m/s top running speed */
    maxSpeed: 10,
    /** m/s² of slowdown above maxSpeed (after boosts) */
    overSpeedDecel: 8,
    /** 0..1 share of gravity that pulls the hero along slopes (uphill slower, downhill faster) */
    slopeFactor: 0.6,
  },
  air: {
    /** m/s² downward */
    gravity: 32,
    /** m/s cap on falling speed */
    maxFall: 30,
    /** 0..1 share of ground acceleration and turning available in the air */
    control: 0.6,
    /** 0..1 share of ground friction applied in the air when no direction is held */
    drag: 0.15,
  },
  jump: {
    /** m/s upward at take-off; peak height ≈ velocity² / (2 · gravity) */
    velocity: 12,
    /** Releasing the button while rising multiplies upward speed by this (short hop) */
    releaseCut: 0.4,
    /** s after leaving an edge during which a jump still works */
    coyoteTime: 0.1,
    /** s a press is remembered before landing */
    bufferTime: 0.12,
  },
  spinDash: {
    /** s of holding per charge level (3 levels) */
    levelTime: 0.3,
    /** m/s added on top of maxSpeed at charge levels 1, 2 and 3 */
    boost1: 5,
    boost2: 9,
    boost3: 13,
    /** m/s² braking while charging */
    chargeBrake: 60,
    /** m/s² slowdown of a rolling hero with no input (gentler than friction, so dashes carry) */
    rollDecel: 6,
  },
  /** Hero movement tricks (SPEC-0003): a second jump press in the air, or Emi's ramming spin. */
  tricks: {
    /** Which trick this body has; set per hero by heroTuning. */
    kind: "none" as TrickKind,
    /** Nevetes: second jump, share of the normal jump speed */
    doubleJump: 0.85,
    /** Rubfir: m/s straight down while slamming */
    poundSpeed: 30,
    /** Rubfir: m/s upward given to teammates standing near the landing */
    poundBounce: 9,
    /** Rubfir: m reach of the landing shock */
    poundRadius: 3,
    /** Erl: m/s of the air dash and how long it lasts, s (no falling meanwhile) */
    dashSpeed: 16,
    dashTime: 0.2,
  },
  /** Level keys (SPEC-0003 step 4). */
  /** Spirits (SPEC-0007): bring enough to the glowing gate at the end of each part. */
  /** First-time hints next to new things in the level (SPEC-0008). */
  lessons: {
    /** m (on the ground plane) within which a new thing's hint appears */
    radius: 7,
    /** m the hint stays while you linger, once shown */
    keepRadius: 9,
    /** m above or below that still counts (not another tier of the cliff) */
    height: 4,
    /** s on screen after which a hint with nothing to do (a spring, spikes) counts as learned */
    passiveTime: 4,
    /** s on screen after which any hint counts as learned, used or not */
    maxShow: 20,
  },
  spirits: {
    /** Spirits a gate needs before it opens */
    perGate: 5,
    /** m from a hero's centre within which a free spirit joins them */
    catchRadius: 1.4,
    /** m/s a following spirit flies to its place in the line */
    followSpeed: 14,
    /** m between spirits in a hero's line */
    followGap: 0.8,
    /** m above the feet the spirits fly */
    height: 1.4,
    /** m a hit throws a hero's spirits away from them */
    scatterRadius: 3,
    /** m/s a free spirit drifts back to where it was freed */
    returnSpeed: 1.2,
    /** m from the gate (horizontal) within which a carried spirit flies in */
    deliverRadius: 4.5,
  },
  keys: {
    /** Damage a blow needs to break a cracked wall (Rubfir hits for 3, everyone else less) */
    crackedPower: 3,
    /** Toughness of a cracked wall against lighter blows: anyone gets through in the end (solo) */
    crackedHp: 9,
    /** s between totem shots */
    totemPeriod: 1.4,
    /** m/s of a bolt, and how long it flies, s */
    boltSpeed: 8,
    boltLife: 4,
    /** m, bolt hit radius */
    boltRadius: 0.3,
    /** m in front of Nevetes where his shield turns bolts back */
    shieldReach: 1.5,
    /** m/s of a reflected bolt */
    reflectSpeed: 14,
    /** Emi's whip: speed a hooked teammate is pulled towards her, and the hop it gets, m/s */
    pullSpeed: 15,
    pullUp: 7,
    /** Erl's stuck spear becomes a platform this long (along the throw), wide and thick, m */
    spearLength: 1.3,
    spearWidth: 0.35,
    spearThick: 0.15,
  },
  objects: {
    /** Horizontal reach of a spring, m (added to the capsule radius) */
    springRadius: 0.45,
  },
  hazards: {
    /** m/s pushed away from the hazard on a hit */
    knockback: 7,
    /** m/s upward on a hit */
    knockbackUp: 8,
    /** s of invulnerability after a hit (the hero blinks) */
    invulnTime: 2,
    /** s without hits before a used-up guard is back (a hit with no crystals uses it) */
    guardRecharge: 10,
    /** s a downed hero stays down before respawning at the checkpoint (solo) */
    downedTime: 1.2,
  },
  coop: {
    /** m reach for reviving a downed teammate with E (centre to centre) */
    reviveRadius: 1.8,
    /** s of invulnerability after being revived */
    reviveInvuln: 1.5,
    /** m: when a checkpoint is activated, teammates farther than this from it are moved there */
    pullDistance: 20,
  },
  scatter: {
    /** Lost crystals that are thrown out (the rest are gone for good) */
    max: 16,
    /** m/s outward and upward when crystals are thrown */
    speed: 6,
    up: 7,
    /** s before thrown crystals can be picked up again, and before they vanish */
    pickupDelay: 0.5,
    life: 3,
    /** m reach for picking up any crystal (hero centre to crystal) */
    pickupRadius: 1,
  },
  world: {
    /** Below this height the hero respawns. */
    killY: -15,
  },
  /** The Raven Sorcerer (SPEC-0004). */
  boss: {
    /** s a boss-fight tip stays under the health bar (SPEC-0008) */
    tipTime: 5,
    /** Health solo; ×hpScale[players − 1] with more heroes */
    baseHp: 60,
    hpScale: [1, 1.5, 2, 2.5],
    /** Balance (hits from below before it falls), + per extra hero */
    baseBalance: 6,
    balancePerPlayer: 2,
    /** Body size, m */
    radius: 1.2,
    halfHeight: 0.9,
    /** Height of its centre over the arena floor while flying, m: just over the heroes' heads,
     *  low enough for every hero's thrown weapon to reach it */
    airHeight: 1.9,
    /** Circling: radius as a share of the arena radius, and speed, rad/s */
    orbitRadius: 0.55,
    orbitSpeed: 0.35,
    /** s before the first action, then between actions in phases 1, 2, 3 */
    firstAction: 2,
    actionEvery: [3.2, 2.5, 1.9],
    /** Chances of calling runners and of diving (the rest is casting an orb) */
    summonChance: 0.2,
    diveChance: 0.35,
    /** Runners per call: base + 1 per extra hero + 1 per phase past the first; never more than the cap alive */
    summonBase: 2,
    summonCap: 10,
    /** Orb speed, m/s (totem bolts fly at 8) */
    orbSpeed: 7,
    /** Dive: shadow shown for windup s, drop takes diveTime s, hurts within diveRadius m */
    diveWindup: 1.2,
    diveTime: 0.4,
    diveRadius: 2.2,
    /** s to fall, s on the ground (the window to hurt it), s to rise again */
    fallTime: 0.5,
    groundTime: 4.5,
    riseTime: 1,
    /** Balance taken by a reflected orb; health taken by Rubfir's slam on the ground */
    reflectedPower: 3,
    poundDamage: 4,
    /** s of the hit flash */
    flash: 0.2,
  },
  /** Enemies (SPEC-0004). */
  enemies: {
    runner: {
      /** m: a hero this close (and in sight) is noticed */
      noticeRadius: 6.5,
      /** m: the chase is given up beyond this */
      loseRadius: 11,
      /** m/s running speed (heroes run 7.5–12.5): slow enough to outrun or jump over */
      speed: 5,
      /** rad/s turning while running */
      turnRate: 5,
      /** body radius and height, m */
      radius: 0.45,
      height: 0.8,
      /** m: the highest step it walks onto (it cannot follow heroes up stairs or ledges) */
      stepUp: 0.3,
      /** s before a runner placed in the level comes back (if no hero is near its spot) */
      respawnTime: 15,
      /** Beaten runners placed in the level come back (playtest: off, they came back too soon) */
      respawns: false,
      /** m/s upward bounce of a hero that lands on a runner */
      stompBounce: 11,
    },
  },
};

export type Tuning = typeof tuning;
