import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { type HeroId, heroes } from "@cg/shared";
import { Kit } from "./models/kit.ts";

/**
 * Low-poly weapons (SPEC-0006 step 3). Local +Z = forward (the aim). Returns the main part;
 * the rest hangs off it (`mat` is the hero's weapon paint, used for the main material).
 */
function shape(scene: Scene, hero: HeroId, mat: StandardMaterial, parent: TransformNode | null): Mesh {
  const k = new Kit(scene, `weapon-${hero}`);
  const iron = k.paint("#5d5856");
  const leather = k.paint("#5a3d2e");
  let m: Mesh;
  if (hero === "rubfir") {
    // A huge battle gauntlet: leather fist, iron knuckle plate with four spikes, a cuff.
    m = k.add(k.box(0.45, 0.45, 0.55), k.paint("#6e3a33"), null);
    k.add(k.box(0.5, 0.2, 0.12), iron, m, 0, 0.08, 0.3);
    for (let i = 0; i < 4; i++) {
      k.add(k.cyl(0, 0.04, 0.14, 4), iron, m, -0.18 + i * 0.12, 0.08, 0.42).rotation.x = Math.PI / 2;
    }
    k.add(k.cyl(0.27, 0.27, 0.12, 6), iron, m, 0, 0, -0.28).rotation.x = Math.PI / 2;
  } else if (hero === "nevetes") {
    // A round wooden shield: plank face, iron rim and boss, a painted ring.
    m = k.add(k.cyl(0.45, 0.45, 0.08, 10), k.textured("wood", "#e6b8c4", 0.4), null);
    m.rotation.x = Math.PI / 2;
    k.add(k.cyl(0.47, 0.47, 0.05, 10), iron, m, 0, -0.02, 0);
    k.add(k.cyl(0.3, 0.3, 0.02, 10), k.paint("#efe0c4"), m, 0, 0.05, 0);
    k.add(k.cyl(0.24, 0.24, 0.025, 10), k.textured("wood", "#e6b8c4", 0.4), m, 0, 0.055, 0);
    k.add(k.blob(0.2, 0.12, 0.2), iron, m, 0, 0.08, 0);
  } else if (hero === "erl") {
    // A long ash spear with a leaf-shaped blade and a bound grip.
    m = k.add(k.cyl(0.035, 0.035, 2.4, 5), k.textured("wood", "#e2d2b8", 0.3), null);
    m.rotation.x = Math.PI / 2;
    k.add(k.blob(0.16, 0.5, 0.05), k.paint("#c8c4bd"), m, 0, 1.4, 0);
    k.add(k.cyl(0.05, 0.05, 0.12, 5), leather, m, 0, 1.12, 0);
    k.add(k.cyl(0.045, 0.045, 0.3, 5), leather, m, 0, -0.3, 0);
  } else {
    // A coiled whip of dark leather studded with thorns.
    m = k.add(k.cyl(0.25, 0.25, 0.09, 8), leather, null);
    m.rotation.z = Math.PI / 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const thorn = k.add(
        k.cyl(0, 0.03, 0.12, 3),
        k.paint("#2e2420"),
        m,
        Math.cos(a) * 0.27,
        0,
        Math.sin(a) * 0.27,
      );
      thorn.rotation.set(0, -a, Math.PI / 2);
    }
    k.add(k.cyl(0.04, 0.04, 0.3, 5), k.paint("#8a6a48"), m, 0, 0, -0.3).rotation.x = Math.PI / 2;
  }
  void mat;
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
