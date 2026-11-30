import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { type HeroId, heroes } from "@cg/shared";

/** Greybox weapon shapes until Phase 6 art. Local +Z = forward (the aim). */
function shape(scene: Scene, hero: HeroId, mat: StandardMaterial, parent: TransformNode | null): Mesh {
  let m: Mesh;
  if (hero === "rubfir") {
    // Big battle gauntlet.
    m = CreateBox("gauntlet", { width: 0.45, height: 0.45, depth: 0.55 }, scene);
  } else if (hero === "nevetes") {
    // Round shield facing forward.
    m = CreateCylinder("shield", { diameter: 0.9, height: 0.1, tessellation: 24 }, scene);
    m.rotation.x = Math.PI / 2;
  } else if (hero === "erl") {
    // Long spear along the aim.
    m = CreateCylinder("spear", { diameter: 0.07, height: 2.4, tessellation: 8 }, scene);
    m.rotation.x = Math.PI / 2;
    const tip = CreateCylinder(
      "tip",
      { diameterTop: 0, diameterBottom: 0.18, height: 0.35, tessellation: 8 },
      scene,
    );
    tip.position.y = 1.35;
    tip.parent = m;
    tip.material = mat;
  } else {
    // Coiled spiked whip.
    m = CreateTorus("whip", { diameter: 0.5, thickness: 0.09, tessellation: 16 }, scene);
    m.rotation.z = Math.PI / 2;
  }
  m.material = mat;
  if (parent) m.parent = parent;
  return m;
}

/** The weapon in a hero's hands: follows the aim and plays the swing. */
export class HeldWeapon {
  readonly root: TransformNode;
  private readonly mesh: Mesh;

  constructor(
    scene: Scene,
    private hero: HeroId,
    mat: StandardMaterial,
    private bodyRadius: number,
  ) {
    this.root = new TransformNode(`weapon-${hero}`, scene);
    this.mesh = shape(scene, hero, mat, this.root);
    this.rest();
  }

  private rest() {
    const r = this.bodyRadius;
    const m = this.mesh;
    m.position.set(r + 0.15, 0, 0.25);
    if (this.hero === "erl") m.position.set(r + 0.1, 0.1, 0.6);
    // Shield held off to one side and low, so the small body and its eyes still show.
    if (this.hero === "nevetes") m.position.set(r * 0.75, -0.12, r + 0.12);
  }

  /** `t` = seconds since the swing started (big = idle). */
  update(
    center: { x: number; y: number; z: number },
    aim: { x: number; z: number },
    t: number,
    visible: boolean,
  ) {
    this.root.position.set(center.x, center.y, center.z);
    this.root.rotation.set(0, Math.atan2(aim.x, aim.z), 0);
    this.mesh.setEnabled(visible);
    this.rest();
    const len = 0.22; // swing animation length, s
    if (t >= len) return;
    const k = Math.sin((t / len) * Math.PI); // 0 → 1 → 0
    const reach = heroes[this.hero].weapon.melee.range;
    const m = this.mesh;
    if (this.hero === "emi") {
      // Whip: sweeps across the front, stretched out to its reach.
      const a = ((t / len - 0.5) * heroes.emi.weapon.melee.arc * Math.PI) / 180;
      m.position.set(Math.sin(a) * reach * 0.6, 0, Math.cos(a) * reach * 0.6);
      m.scaling.set(1, 1, 1 + k * 3);
    } else {
      // Punch, bash or thrust straight along the aim.
      m.position.z += k * reach * 0.6;
    }
    if (this.hero !== "emi") m.scaling.set(1, 1, 1);
  }

  dispose() {
    this.root.dispose();
  }
}

/** A thrown weapon in flight. The whip also draws its rope back to Emi. */
export class ThrownWeapon {
  readonly mesh: Mesh;
  private rope: Mesh | null = null;
  private last: { x: number; z: number } | null = null;
  /** Direction of travel (the spear is drawn behind its tip, so a stuck spear sticks out). */
  private dir = { x: 0, z: 1 };

  constructor(
    scene: Scene,
    private hero: HeroId,
    mat: StandardMaterial,
  ) {
    this.mesh =
      hero === "emi"
        ? CreateSphere("hook", { diameter: 0.4, segments: 6 }, scene)
        : shape(scene, hero, mat, null);
    this.mesh.material = mat;
    if (hero === "emi") {
      this.rope = CreateCylinder("rope", { diameter: 0.05, height: 1, tessellation: 6 }, scene);
      this.rope.material = mat;
    }
  }

  update(
    pos: { x: number; y: number; z: number },
    from: { x: number; y: number; z: number } | null,
    stuck: boolean,
  ) {
    const m = this.mesh;
    // Face the direction of travel (the spear keeps its angle once stuck).
    if (this.last && !stuck) {
      const dx = pos.x - this.last.x;
      const dz = pos.z - this.last.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4) {
        this.dir = { x: dx / d, z: dz / d };
        const yaw = Math.atan2(dx, dz);
        if (this.hero === "erl") m.rotation.set(Math.PI / 2, yaw, 0);
        else m.rotation.y = this.hero === "nevetes" ? m.rotation.y + 0.5 : yaw;
      }
    }
    this.last = { x: pos.x, z: pos.z };
    const back = this.hero === "erl" ? 1.1 : 0;
    m.position.set(pos.x - this.dir.x * back, pos.y, pos.z - this.dir.z * back);
    if (this.rope && from) {
      const dx = pos.x - from.x;
      const dy = pos.y - from.y;
      const dz = pos.z - from.z;
      const d = Math.hypot(dx, dy, dz);
      this.rope.position.set((pos.x + from.x) / 2, (pos.y + from.y) / 2, (pos.z + from.z) / 2);
      this.rope.scaling.set(1, d, 1);
      // Cylinder is along Y: tilt it to point from Emi to the hook.
      this.rope.rotation.set(
        Math.acos(Math.max(-1, Math.min(1, dy / Math.max(d, 1e-6)))),
        Math.atan2(dx, dz),
        0,
      );
    }
  }

  dispose() {
    this.mesh.dispose();
    this.rope?.dispose();
  }
}
