import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { tuning } from "@cg/shared";
import { makeMaterial } from "./level-view.ts";
import type { EnemySnap } from "./net.ts";

/** Shared materials of all runners. */
export interface RunnerMats {
  body: StandardMaterial;
  horn: StandardMaterial;
  eye: StandardMaterial;
}

export function runnerMats(scene: Scene): RunnerMats {
  const eye = makeMaterial(scene, "runner-eye", "#f2c14e");
  eye.emissiveColor.set(0.95, 0.7, 0.2);
  return {
    body: makeMaterial(scene, "runner", "#3b3442"),
    horn: makeMaterial(scene, "runner-horn", "#8c8172"),
    eye,
  };
}

/** How long the death puff lasts, s. */
const DEATH = 0.4;

/**
 * Greybox Runner (real model in Phase 6): a low, flattened body with glowing eyes and two
 * small horns, so it reads as a creature and you can see where it is heading. Bobs while
 * running, squashes flat and fades when it goes down.
 */
export class RunnerView {
  private readonly root: TransformNode;
  private readonly parts: Mesh[] = [];
  private last: { x: number; z: number } | null = null;
  private phase = 0;

  constructor(scene: Scene, shadows: ShadowGenerator, mats: RunnerMats) {
    const k = tuning.enemies.runner;
    this.root = new TransformNode("runner", scene);
    const body = CreateSphere("runner-body", { diameter: 2 * k.radius, segments: 12 }, scene);
    body.scaling.set(1.1, (k.height / (2 * k.radius)) * 0.95, 1.25);
    body.position.y = k.height / 2;
    this.add(body, mats.body, shadows);
    for (const side of [-1, 1]) {
      const eye = CreateSphere("runner-eye", { diameter: 0.14, segments: 6 }, scene);
      eye.position.set(side * 0.15, k.height * 0.62, k.radius * 1.12);
      this.add(eye, mats.eye, null);
      const horn = CreateCylinder(
        "runner-horn",
        { diameterTop: 0, diameterBottom: 0.12, height: 0.3, tessellation: 6 },
        scene,
      );
      horn.position.set(side * 0.22, k.height * 0.95, k.radius * 0.4);
      horn.rotation.set(-0.5, 0, side * 0.5);
      this.add(horn, mats.horn, shadows);
    }
  }

  private add(m: Mesh, mat: StandardMaterial, shadows: ShadowGenerator | null) {
    m.material = mat;
    m.parent = this.root;
    this.parts.push(m);
    shadows?.addShadowCaster(m);
  }

  update(e: EnemySnap, dt: number) {
    const r = this.root;
    if (!e.alive) {
      const k = Math.min(1, e.deadT / DEATH);
      r.setEnabled(k < 1);
      r.scaling.set(1 + k * 0.6, Math.max(0.05, 1 - k), 1 + k * 0.6);
      for (const p of this.parts) p.visibility = 1 - k;
      this.last = null;
      return;
    }
    r.setEnabled(true);
    for (const p of this.parts) p.visibility = 1;
    // Bob with the running speed (seen from how far it moved since the last frame).
    const moved = this.last ? Math.hypot(e.pos.x - this.last.x, e.pos.z - this.last.z) : 0;
    this.last = { x: e.pos.x, z: e.pos.z };
    const speed = dt > 0 ? moved / dt : 0;
    this.phase += dt * Math.min(speed, 10) * 2.2;
    const bob = speed > 0.5 ? Math.abs(Math.sin(this.phase)) * 0.12 : 0;
    r.position.set(e.pos.x, e.pos.y + bob, e.pos.z);
    r.rotation.set(0, e.yaw, 0);
    r.scaling.set(1, 1 - bob * 0.6, 1);
  }

  dispose() {
    this.root.dispose();
  }
}
