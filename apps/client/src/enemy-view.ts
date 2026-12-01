import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { tuning } from "@cg/shared";
import { Kit } from "./models/kit.ts";
import type { EnemySnap } from "./net.ts";

/** How long the death puff lasts, s. */
const DEATH = 0.4;

/**
 * Runner (SPEC-0006 step 3): a hunched, shaggy shadow-hare from a fairy tale — dark plum
 * fur in faceted tufts, long ears laid back, a pale snout and two ember eyes (the warm
 * accent). Scurries on four stubby legs, squashes flat and fades when it goes down.
 */
export class RunnerView {
  private readonly kit: Kit;
  private readonly root: TransformNode;
  private readonly body: TransformNode;
  private readonly legs: TransformNode[] = [];
  private readonly ears: TransformNode[] = [];
  private last: { x: number; z: number } | null = null;
  private phase = 0;

  constructor(scene: Scene, shadows: ShadowGenerator) {
    const t = tuning.enemies.runner;
    const k = new Kit(scene, "runner");
    this.kit = k;
    this.root = k.node("root", null);
    const fur = k.paint("#3b2f42");
    const furLight = k.paint("#54435c");
    const bone = k.paint("#d8cdb4");
    const ember = k.paint("#ffb347", "#e0701c");
    this.body = k.node("body", this.root, 0, t.height * 0.55, 0);
    k.add(k.blob(t.radius * 2.1, t.height * 0.75, t.radius * 2.5), fur, this.body);
    // Shaggy tufts along the back.
    for (let i = 0; i < 4; i++) {
      const tuft = k.add(
        k.cyl(0, 0.09, 0.3, 4),
        i % 2 ? furLight : fur,
        this.body,
        0,
        t.height * 0.32,
        0.25 - i * 0.18,
      );
      tuft.rotation.x = -0.9;
    }
    // Head: a snout with eyes, ears laid back.
    const head = k.node("head", this.body, 0, t.height * 0.08, t.radius * 1.05);
    k.add(k.blob(0.42, 0.36, 0.42), fur, head);
    k.add(k.cyl(0.05, 0.11, 0.22, 5), bone, head, 0, -0.04, 0.24).rotation.x = Math.PI / 2;
    for (const side of [-1, 1]) {
      k.add(k.blob(0.09, 0.07, 0.05), ember, head, side * 0.11, 0.06, 0.19);
      const ear = k.node("ear", head, side * 0.1, 0.15, -0.05);
      const e = k.add(k.cyl(0.015, 0.06, 0.45, 4), furLight, ear, 0, 0.22, 0);
      e.rotation.z = side * 0.15;
      ear.rotation.x = -1.0;
      this.ears.push(ear);
    }
    // Four stubby legs and a tuft of a tail.
    for (const [x, z] of [
      [-0.2, 0.22],
      [0.2, 0.22],
      [-0.2, -0.22],
      [0.2, -0.22],
    ] as const) {
      const hip = k.node("leg", this.root, x, t.height * 0.35, z);
      k.add(k.cyl(0.05, 0.07, t.height * 0.35, 4), fur, hip, 0, -t.height * 0.17, 0);
      this.legs.push(hip);
    }
    k.add(k.cyl(0, 0.08, 0.25, 4), furLight, this.body, 0, 0.05, -t.radius * 1.2).rotation.x = -2.2;
    for (const m of k.meshes) shadows.addShadowCaster(m);
  }

  update(e: EnemySnap, dt: number) {
    const r = this.root;
    if (!e.alive) {
      const k = Math.min(1, e.deadT / DEATH);
      r.setEnabled(k < 1);
      r.scaling.set(1 + k * 0.6, Math.max(0.05, 1 - k), 1 + k * 0.6);
      for (const p of this.kit.meshes) p.visibility = 1 - k;
      this.last = null;
      return;
    }
    r.setEnabled(true);
    for (const p of this.kit.meshes) p.visibility = 1;
    // Bob with the running speed (seen from how far it moved since the last frame).
    const moved = this.last ? Math.hypot(e.pos.x - this.last.x, e.pos.z - this.last.z) : 0;
    this.last = { x: e.pos.x, z: e.pos.z };
    const speed = dt > 0 ? moved / dt : 0;
    this.phase += dt * Math.min(speed, 10) * 2.2;
    const bob = speed > 0.5 ? Math.abs(Math.sin(this.phase)) * 0.12 : 0;
    r.position.set(e.pos.x, e.pos.y + bob, e.pos.z);
    r.rotation.set(0, e.yaw, 0);
    r.scaling.set(1, 1 - bob * 0.6, 1);
    // Scurrying legs (diagonal pairs), ears flattening with speed.
    const run = Math.min(1, speed / 5);
    this.legs.forEach((leg, i) => {
      leg.rotation.x = Math.sin(this.phase * 2 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.8 * run;
    });
    for (const ear of this.ears) ear.rotation.x = -1.0 - run * 0.5;
    this.body.rotation.x = 0.15 * run;
  }

  dispose() {
    this.kit.dispose();
    this.root.dispose();
  }
}
