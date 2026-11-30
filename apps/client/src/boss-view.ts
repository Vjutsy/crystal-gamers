import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { type Arena, bossFighting, tuning } from "@cg/shared";
import { makeMaterial } from "./level-view.ts";
import type { BossSnap } from "./net.ts";

/**
 * Greybox Raven Sorcerer (real model in Phase 6): dark round body, a pale beak, two plate
 * wings that flap, glowing eyes. Underneath: its shadow on the arena floor (so you can tell
 * where it is up there) and, while it winds up a dive, a ring that closes in on the spot.
 * The arena gate is drawn here too, while it is shut.
 */
export class RavenView {
  private readonly root: TransformNode;
  private readonly wings: Mesh[] = [];
  private readonly parts: Mesh[] = [];
  private readonly shadow: Mesh;
  private readonly marker: Mesh;
  private readonly gate: Mesh;
  private readonly bodyMat;
  private flap = 0;
  private yaw = 0;
  private last: { x: number; z: number } | null = null;

  constructor(
    scene: Scene,
    shadows: ShadowGenerator,
    private readonly arena: Arena,
  ) {
    const k = tuning.boss;
    this.root = new TransformNode("raven", scene);
    this.bodyMat = makeMaterial(scene, "raven", "#2a2630");
    const beakMat = makeMaterial(scene, "raven-beak", "#d8cfb8");
    const eyeMat = makeMaterial(scene, "raven-eye", "#3fd6c6");
    eyeMat.emissiveColor.set(0.2, 0.8, 0.75);
    const wingMat = makeMaterial(scene, "raven-wing", "#3a3442");

    const add = (m: Mesh, mat = this.bodyMat) => {
      m.material = mat;
      m.parent = this.root;
      this.parts.push(m);
      shadows.addShadowCaster(m);
      return m;
    };
    const body = add(CreateSphere("raven-body", { diameter: 2 * k.radius, segments: 14 }, scene));
    body.scaling.set(0.85, (2 * k.halfHeight) / (2 * k.radius), 1.05);
    const head = add(CreateSphere("raven-head", { diameter: 1, segments: 12 }, scene));
    head.position.set(0, k.halfHeight * 0.75, k.radius * 0.6);
    const beak = add(
      CreateCylinder(
        "raven-beak",
        { diameterTop: 0, diameterBottom: 0.35, height: 0.9, tessellation: 8 },
        scene,
      ),
      beakMat,
    );
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, k.halfHeight * 0.7, k.radius * 0.6 + 0.85);
    for (const side of [-1, 1]) {
      const eye = add(CreateSphere("raven-eye", { diameter: 0.18, segments: 6 }, scene), eyeMat);
      eye.position.set(side * 0.25, k.halfHeight * 0.85, k.radius * 0.6 + 0.38);
      // A wing: a plate hinged at the shoulder.
      const hinge = new TransformNode("raven-wing-hinge", scene);
      hinge.parent = this.root;
      hinge.position.set(side * k.radius * 0.7, k.halfHeight * 0.3, 0);
      const wing = CreateBox("raven-wing", { width: 2.6, height: 0.12, depth: 1.4 }, scene);
      wing.material = wingMat;
      wing.parent = hinge;
      wing.position.x = side * 1.3;
      shadows.addShadowCaster(wing);
      this.parts.push(wing);
      this.wings.push(wing);
    }
    const tail = add(CreateBox("raven-tail", { width: 0.9, height: 0.1, depth: 1.1 }, scene), wingMat);
    tail.position.set(0, -k.halfHeight * 0.4, -k.radius - 0.3);
    tail.rotation.x = -0.4;

    this.shadow = CreateDisc("raven-shadow", { radius: k.radius * 1.3, tessellation: 24 }, scene);
    this.shadow.rotation.x = Math.PI / 2;
    const shadowMat = makeMaterial(scene, "raven-shadow", "#000000");
    shadowMat.alpha = 0.3;
    this.shadow.material = shadowMat;

    this.marker = CreateTorus(
      "raven-dive",
      { diameter: 2 * k.diveRadius, thickness: 0.15, tessellation: 40 },
      scene,
    );
    const markMat = makeMaterial(scene, "raven-dive", "#ff7a3c");
    markMat.emissiveColor.set(0.9, 0.35, 0.1);
    this.marker.material = markMat;

    const g = arena.gate;
    this.gate = CreateBox("arena-gate", { width: g.size.x, height: g.size.y, depth: g.size.z }, scene);
    this.gate.position.set(g.pos.x, g.pos.y, g.pos.z);
    this.gate.rotation.y = ((g.yaw ?? 0) * Math.PI) / 180;
    this.gate.material = makeMaterial(scene, "arena-gate", "#5b4a3a");
    shadows.addShadowCaster(this.gate);
  }

  update(b: BossSnap, dt: number) {
    const k = tuning.boss;
    const visible = b.mode !== "dead";
    this.root.setEnabled(visible);
    this.shadow.setEnabled(visible);
    this.gate.setEnabled(bossFighting(b.mode));
    if (!visible) {
      this.marker.setEnabled(false);
      return;
    }

    // Faces where it is going; on the ground, keeps its last facing.
    if (this.last) {
      const dx = b.pos.x - this.last.x;
      const dz = b.pos.z - this.last.z;
      if (Math.hypot(dx, dz) > 0.01) this.yaw = Math.atan2(dx, dz);
    }
    this.last = { x: b.pos.x, z: b.pos.z };
    this.root.position.set(b.pos.x, b.pos.y, b.pos.z);
    const grounded = b.mode === "ground" || b.mode === "falling";
    // Stunned on the ground: slumped forward, wings drooping.
    this.root.rotation.set(grounded ? 0.45 : b.mode === "diving" ? 0.7 : 0, this.yaw, 0);
    this.flap += dt * (b.mode === "rising" ? 14 : 8);
    const wingAngle = grounded ? -0.6 : b.mode === "diving" ? 0.9 : Math.sin(this.flap) * 0.6;
    this.wings.forEach((w, i) => {
      const hinge = w.parent as TransformNode;
      hinge.rotation.z = (i === 0 ? -1 : 1) * wingAngle;
    });
    this.bodyMat.emissiveColor.set(b.flash > 0 ? 0.8 : 0, b.flash > 0 ? 0.8 : 0, b.flash > 0 ? 0.8 : 0);

    this.shadow.position.set(b.pos.x, this.arena.center.y + 0.03, b.pos.z);

    // Dive wind-up: a ring on the target that tightens until it drops.
    this.marker.setEnabled(b.diveTo !== null);
    if (b.diveTo) {
      const left = b.mode === "diving" ? 0 : Math.max(0, 1 - b.t / k.diveWindup);
      this.marker.position.set(b.diveTo.x, b.diveTo.y + 0.05, b.diveTo.z);
      const s = 1 + left * 0.8;
      this.marker.scaling.set(s, 1, s);
    }
  }
}
