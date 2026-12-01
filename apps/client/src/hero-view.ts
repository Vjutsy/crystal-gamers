import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Viewport } from "@babylonjs/core/Maths/math.viewport";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { type HeroId, heroes, standHeight, tuning, type Vec3 } from "@cg/shared";
import { makeMaterial } from "./level-view.ts";
import { applyPose, buildHeroRig, type HeroRig, placeRoot } from "./models/hero-model.ts";
import { PoseState, poseFor } from "./models/pose.ts";
import type { Dust } from "./render/dust.ts";
import { HeldWeapon } from "./weapon-view.ts";

/** Feet-to-centre distance of a hero's capsule. */
export function heroFeet(hero: HeroId): number {
  return standHeight({ capsule: heroes[hero].capsule });
}

/** Everything needed to draw one hero for one frame. */
export interface HeroLook {
  pos: Vec3;
  spinCharge: number;
  rolling: boolean;
  /** Rubfir slamming down. */
  pounding?: boolean;
  /** Seconds of Erl's air dash left. */
  dash?: number;
  downed: number;
  invuln: number;
  /** Aim direction on the ground plane. */
  aim?: { x: number; z: number };
  /** Seconds since the last swing (animation). */
  attackT?: number;
  /** The weapon is thrown (not in hand). */
  weaponOut?: boolean;
}

/** Rendering group of a hero's extra parts (after group 1, the silhouette). */
export const HERO_PARTS_GROUP = 2;

/** Seconds of vertical motion before the rig takes its air pose. */
const AIR_POSE_DELAY = 0.08;

const labelLayer = document.getElementById("labels") as HTMLElement;

/**
 * A hero: an invisible capsule (the shape the see-through silhouette is drawn from) carrying
 * the low-poly rig, its poses and effects, and an optional nickname above the head.
 */
export class HeroView {
  /** Shared dust puffs for landings, sharp turns and reappearing (set once by main.ts). */
  static dust: Dust | null = null;
  readonly mesh: Mesh;
  private mat: StandardMaterial;
  private readonly rig: HeroRig;
  private readonly poseState: PoseState;
  /** Clocks for the pose (SPEC-0009): seconds since each thing happened (big = long ago). */
  private since = { hurt: 99, up: 99, land: 99, jump: 99, airJump: 99, idle: 0 };
  private landImpact = 0;
  /** Lowest vertical speed of the current fall (how hard the landing will be). */
  private fallVy = 0;
  private prevLook: { downed: number; invuln: number; vy: number; air: boolean } | null = null;
  private won = false;
  private rollAngle = 0;
  private runDir: number | null = null;
  private turnCd = 0;
  private last: { x: number; y: number; z: number; t: number } | null = null;
  private label: HTMLDivElement | null = null;
  /** Seconds of continuous vertical motion (drives the air pose). */
  private airT = 0;
  private readonly height: number;
  private readonly radius: number;
  private wasPounding = false;
  private readonly weapon: HeldWeapon;
  /** Last facing (yaw, radians): kept while there is no aim. */
  private yaw = 0;
  /** Shock ring of a slam landing (Rubfir): grows and fades. */
  private shock: { mesh: Mesh; born: number } | null = null;

  constructor(
    private scene: Scene,
    shadows: ShadowGenerator,
    readonly hero: HeroId,
  ) {
    const def = heroes[hero];
    this.radius = def.lookRadius ?? def.capsule.radius;
    this.height = 2 * heroFeet(hero);
    this.mesh = CreateCapsule("hero", { height: this.height, radius: this.radius }, scene);
    this.mat = makeMaterial(scene, `hero-${hero}`, def.color);
    this.mesh.material = this.mat;
    // The capsule itself is not drawn: it only gives the silhouette its shape.
    this.mesh.isVisible = false;
    this.rig = buildHeroRig(scene, hero, this.height);
    this.rig.root.parent = this.mesh;
    this.poseState = new PoseState(hero);
    for (const m of this.rig.meshes) shadows.addShadowCaster(m);
    const weaponMat = makeMaterial(scene, `weapon-${hero}`, "#b8b3a8");
    this.weapon = new HeldWeapon(scene, hero, weaponMat, this.radius);
    // Drawn after the see-through silhouette, so a hero's own hat or shield never counts as
    // something hiding the hero (they still hide behind walls: depth is kept, see main.ts).
    for (const m of [...this.rig.meshes, ...this.weapon.root.getChildMeshes()]) {
      m.renderingGroupId = HERO_PARTS_GROUP;
    }
  }

  setName(name: string | null) {
    if (!name) {
      this.label?.remove();
      this.label = null;
      return;
    }
    if (!this.label) {
      this.label = document.createElement("div");
      this.label.className = "nick";
      labelLayer.appendChild(this.label);
    }
    if (this.label.textContent !== name) this.label.textContent = name;
  }

  private feet(pos: Vec3): Vec3 {
    return { x: pos.x, y: pos.y - this.height / 2, z: pos.z };
  }

  /** The level is beaten: the hero strikes its victory pose (SPEC-0009). */
  setWon(won: boolean) {
    this.won = won;
  }

  /** Squash while charging, ball while rolling, lying when downed, blinking when hurt. */
  update(look: HeroLook) {
    const { pos } = look;
    // Speed from how far the hero moved since the last frame (drives the run cycle).
    const now = performance.now() / 1000;
    const prev = this.last;
    const dt = prev ? Math.min(0.1, Math.max(1e-3, now - prev.t)) : 1 / 60;
    const speed = prev ? Math.hypot(pos.x - prev.x, pos.z - prev.z) / dt : 0;
    const vy = prev ? (pos.y - prev.y) / dt : 0;
    this.last = { x: pos.x, y: pos.y, z: pos.z, t: now };
    // Air pose only after a moment of real vertical motion: a stair step lifts the hero in a
    // single frame, and that blip must not flash the jump pose.
    this.airT = Math.abs(vy) > 0.5 ? this.airT + dt : 0;
    const m = this.mesh;
    m.position.set(pos.x, pos.y, pos.z);
    if (look.aim && (look.aim.x !== 0 || look.aim.z !== 0)) this.yaw = Math.atan2(look.aim.x, look.aim.z);
    m.rotation.set(0, this.yaw, 0);
    const glow = this.mat.emissiveColor;
    if (look.downed > 0) {
      m.scaling.set(1, 1, 1);
      glow.set(0, 0, 0);
    } else if (look.spinCharge >= 0) {
      const lvl = Math.min(3, 1 + Math.floor(look.spinCharge / tuning.spinDash.levelTime));
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / (120 - lvl * 25));
      m.scaling.set(1.15, 0.7, 1.15);
      glow.set(0.15 * lvl * pulse, 0.25 * lvl * pulse, 0.6 * lvl * pulse);
    } else if (look.pounding) {
      m.scaling.set(0.85, 1.25, 0.85);
      glow.set(0.6, 0.25, 0.1);
    } else if ((look.dash ?? 0) > 0) {
      m.scaling.set(1.1, 0.8, 1.1);
      glow.set(0.2, 0.7, 0.9);
    } else if (look.rolling) {
      m.scaling.set(1.05, 0.55, 1.05);
      glow.set(0.1, 0.35, 0.9);
    } else {
      m.scaling.set(1, 1, 1);
      glow.set(0, 0, 0);
    }
    m.position.y -= ((1 - m.scaling.y) * this.height) / 2;

    // What just happened, for the pose: hit, got up, took off, landed, jumped in mid-air.
    const grounded = this.airT < AIR_POSE_DELAY;
    const before = this.prevLook;
    const sn = this.since;
    for (const k of ["hurt", "up", "land", "jump", "airJump"] as const) sn[k] = Math.min(99, sn[k] + dt);
    sn.idle = speed < 0.3 && grounded ? sn.idle + dt : 0;
    if (before) {
      if (look.invuln > before.invuln + 0.2 && look.downed <= 0) sn.hurt = 0;
      if (before.downed > 0 && look.downed <= 0) sn.up = 0;
      if (!before.air && !grounded && vy > 2) sn.jump = 0;
      if (before.air && !grounded && vy > before.vy + 4 && vy > 3) sn.airJump = 0;
      if (before.air && grounded) {
        sn.land = 0;
        this.landImpact = Math.min(1, Math.max(0, -this.fallVy / 18));
        if (this.landImpact > 0.3) HeroView.dust?.burst(this.feet(pos), Math.round(4 + 6 * this.landImpact));
      }
    }
    this.fallVy = grounded ? 0 : Math.min(this.fallVy, vy);
    // A sharp turn at speed kicks up a little dust behind the feet: the heading of the last
    // moment (smoothed) and the heading now differ a lot.
    this.turnCd = Math.max(0, this.turnCd - dt);
    if (prev && grounded && speed > 4) {
      const dir = Math.atan2(pos.x - prev.x, pos.z - prev.z);
      if (this.runDir === null) this.runDir = dir;
      const diff = Math.atan2(Math.sin(dir - this.runDir), Math.cos(dir - this.runDir));
      if (Math.abs(diff) > 1.2 && this.turnCd === 0) {
        HeroView.dust?.burst(this.feet(pos), 3, 1, 0.25);
        this.turnCd = 0.3;
      }
      this.runDir += diff * Math.min(1, dt * 8);
    } else this.runDir = null;
    // Back on a checkpoint (a jump of several metres in one frame): a puff where it appears.
    if (prev && Math.hypot(pos.x - prev.x, pos.y - prev.y, pos.z - prev.z) > 3)
      HeroView.dust?.burst(this.feet(pos), 10, 2.2, 0.45);
    this.prevLook = { downed: look.downed, invuln: look.invuln, vy, air: !grounded };

    const pose = poseFor(
      this.poseState,
      {
        hero: this.hero,
        speed,
        vy,
        grounded,
        attackT: look.attackT ?? 99,
        charging: look.spinCharge >= 0,
        rolling: look.rolling,
        pounding: look.pounding ?? false,
        dashing: (look.dash ?? 0) > 0,
        downed: look.downed > 0,
        hurtT: sn.hurt,
        upT: sn.up,
        landT: sn.land,
        landImpact: this.landImpact,
        jumpT: sn.jump,
        airJumpT: sn.airJump,
        idleT: sn.idle,
        won: this.won,
      },
      dt,
    );
    applyPose(this.rig, pose, this.poseState.time);
    // Charge, slam and dash glows show on the whole figure.
    for (const mat of this.rig.materials)
      if (mat.name !== `${this.hero}-star`) mat.emissiveColor.copyFrom(glow);
    // Rolling: the curled-up hero tumbles along; a somersault flips it; lying tips it back.
    this.rollAngle = look.rolling ? (this.rollAngle + speed * dt * 2.5) % (Math.PI * 2) : 0;
    placeRoot(this.rig, pose, this.radius, this.rollAngle);
    this.updateShock(look, pos);
    this.weapon.update(
      pos,
      look.aim ?? { x: 0, z: 1 },
      look.attackT ?? 99,
      look.downed <= 0 && !look.weaponOut && !look.rolling && look.spinCharge < 0,
    );
    this.setVisibility(look.invuln > 0 && Math.floor(performance.now() / 90) % 2 === 0 ? 0.25 : 1);
  }

  /** Fades the whole hero (body and its parts). */
  setVisibility(v: number) {
    this.mesh.visibility = v;
    for (const p of this.rig.meshes) p.visibility = v;
  }

  get visibility(): number {
    return this.mesh.visibility;
  }

  /** A ring that spreads from where a slam lands (as far as the shock reaches). */
  private updateShock(look: HeroLook, pos: Vec3) {
    const now = performance.now();
    if (this.wasPounding && !look.pounding && look.downed <= 0) {
      this.shock?.mesh.dispose();
      const ring = CreateTorus("shock", { diameter: 1, thickness: 0.08, tessellation: 32 }, this.scene);
      ring.material = this.mat;
      ring.position.set(pos.x, pos.y - this.height / 2 + 0.05, pos.z);
      this.shock = { mesh: ring, born: now };
    }
    this.wasPounding = look.pounding ?? false;
    if (this.shock) {
      const k = (now - this.shock.born) / 350;
      if (k >= 1) {
        this.shock.mesh.dispose();
        this.shock = null;
      } else {
        const d = 2 * tuning.tricks.poundRadius * (0.3 + 0.7 * k);
        this.shock.mesh.scaling.set(d, 1, d);
        this.shock.mesh.visibility = 1 - k;
      }
    }
  }

  /** Places the nickname above the head in screen space (CSS pixels). */
  placeLabel(canvas: HTMLCanvasElement) {
    if (!this.label) return;
    const head = this.mesh.position.add(new Vector3(0, this.height / 2 + 0.35, 0));
    const p = Vector3.Project(
      head,
      Matrix.IdentityReadOnly,
      this.scene.getTransformMatrix(),
      new Viewport(0, 0, canvas.clientWidth, canvas.clientHeight),
    );
    this.label.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
  }

  dispose() {
    this.setName(null);
    this.shock?.mesh.dispose();
    this.weapon.dispose();
    this.rig.root.dispose();
    for (const m of this.rig.materials) {
      m.diffuseTexture?.dispose();
      m.dispose();
    }
    this.mesh.dispose();
    this.mat.dispose();
  }
}
