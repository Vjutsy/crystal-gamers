import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { type Arena, bossFighting, tuning } from "@cg/shared";
import { makeMaterial } from "./level-view.ts";
import { Kit } from "./models/kit.ts";
import type { BossSnap } from "./net.ts";

/**
 * The Raven Sorcerer: a low-poly raven in a ragged feather robe (built below) whose wings
 * flap. Underneath: its shadow on the arena floor (so you can tell
 * where it is up there) and, while it winds up a dive, a ring that closes in on the spot.
 * The arena gate is drawn here too, while it is shut.
 */
export class RavenView {
  private readonly root: TransformNode;
  private readonly wings: Mesh[] = [];
  private readonly shadow: Mesh;
  private readonly marker: Mesh;
  private readonly gate: Mesh;
  private readonly bodyMat: StandardMaterial;
  private flap = 0;
  private yaw = 0;
  private last: { x: number; z: number } | null = null;

  constructor(
    scene: Scene,
    shadows: ShadowGenerator,
    private readonly arena: Arena,
  ) {
    const k = tuning.boss;
    // Low-poly raven sorcerer (SPEC-0006 step 3): faceted black body with a ragged feather
    // robe, a long pale skull-beak, ember eyes, a crown of twigs, a turquoise crystal amulet,
    // wings and tail fanned from feather plates.
    const kit = new Kit(scene, "raven");
    this.root = kit.node("root", null);
    const black = kit.paint("#2a2630");
    const feather = kit.paint("#3a3442");
    const featherTip = kit.paint("#4b4256");
    const bone = kit.paint("#d8cfb8");
    const ember = kit.paint("#ffb347", "#e0701c");
    const twig = kit.paint("#5a4636");
    const crystal = kit.paint("#3fd6c6", "#167a70");
    this.bodyMat = black;
    kit.add(kit.blob(k.radius * 1.7, k.halfHeight * 2, k.radius * 2.1, 1), black, this.root);
    // Ragged robe: feathers hanging under the body.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const rag = kit.add(
        kit.cyl(0.02, 0.16, 0.7, 3),
        i % 2 ? feather : black,
        this.root,
        Math.sin(a) * k.radius * 0.6,
        -k.halfHeight * 0.85,
        Math.cos(a) * k.radius * 0.7,
      );
      rag.rotation.x = Math.PI;
    }
    const head = kit.node("head", this.root, 0, k.halfHeight * 0.75, k.radius * 0.55);
    kit.add(kit.blob(0.95, 0.85, 0.95, 1), black, head);
    const beak = kit.add(kit.cyl(0.02, 0.2, 1.0, 4), bone, head, 0, -0.05, 0.75);
    beak.rotation.x = Math.PI / 2 + 0.15;
    for (const side of [-1, 1]) kit.add(kit.blob(0.16, 0.1, 0.08), ember, head, side * 0.24, 0.12, 0.38);
    for (let i = 0; i < 5; i++) {
      const t = kit.add(kit.cyl(0.015, 0.035, 0.45, 3), twig, head, (i - 2) * 0.13, 0.5, -0.05);
      t.rotation.z = (i - 2) * 0.25;
    }
    kit.add(
      kit.cyl(0, 0.12, 0.3, 4),
      crystal,
      this.root,
      0,
      k.halfHeight * 0.05,
      k.radius * 0.95,
    ).rotation.x = Math.PI;
    for (const side of [-1, 1]) {
      // A wing: feather plates fanned from a hinge at the shoulder.
      const hinge = kit.node("wing-hinge", this.root, side * k.radius * 0.7, k.halfHeight * 0.3, 0);
      for (let f = 0; f < 4; f++) {
        const len = 2.6 - f * 0.35;
        const plate = kit.add(
          kit.box(len, 0.08, 0.5),
          f === 3 ? featherTip : feather,
          hinge,
          (side * len) / 2,
          -f * 0.02,
          0.45 - f * 0.32,
        );
        plate.rotation.y = side * (f * 0.12 - 0.1);
        if (f === 0) this.wings.push(plate);
      }
    }
    for (let f = 0; f < 3; f++) {
      const tail = kit.add(
        kit.box(0.35, 0.06, 1.2),
        f === 1 ? featherTip : feather,
        this.root,
        (f - 1) * 0.3,
        -k.halfHeight * 0.4,
        -k.radius - 0.4,
      );
      tail.rotation.set(-0.4, (f - 1) * 0.35, 0);
    }
    for (const m of kit.meshes) shadows.addShadowCaster(m);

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
    // Heavy planks, same wood as the level's bridges.
    this.gate.material = kit.textured("wood", "#c9ae8c", 0.5);
    shadows.addShadowCaster(this.gate);
    // Hidden until the first snapshot places it: otherwise the Raven sits at the world's origin
    // (the start of the level) behind the lobby.
    this.root.setEnabled(false);
    this.shadow.setEnabled(false);
    this.marker.setEnabled(false);
    this.gate.setEnabled(false);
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
