import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import type { Vec3 } from "@cg/shared";
import { HERO_PARTS_GROUP } from "./hero-view.ts";
import { makeMaterial } from "./level-view.ts";

/** What the client knows about one spirit (from the game or a server snapshot). */
export interface SpiritLook {
  pos: Vec3;
  state: "held" | "free" | "following" | "delivered";
}

/**
 * Spirits (SPEC-0007): small glowing wisps — a bright core in a soft halo — that bob gently
 * while loose and trail their hero while following. Held (in a cage or runner) or delivered,
 * they are not drawn here (the cage and the gate show them).
 */
export class SpiritViews {
  private readonly cores: Mesh[] = [];
  private readonly halos: Mesh[] = [];
  /** Smoothed positions (snapshots come at the network rate). */
  private readonly shown: Vec3[] = [];
  private t = 0;

  constructor(private readonly scene: Scene) {}

  update(spirits: readonly SpiritLook[], dt: number) {
    this.t += dt;
    spirits.forEach((s, i) => {
      if (!this.cores[i]) this.make(i, s.pos);
      const core = this.cores[i] as Mesh;
      const halo = this.halos[i] as Mesh;
      const visible = s.state === "free" || s.state === "following";
      core.setEnabled(visible);
      halo.setEnabled(visible);
      if (!visible) {
        this.shown[i] = { ...s.pos };
        return;
      }
      const p = this.shown[i] ?? { ...s.pos };
      const k = Math.min(1, dt * 14);
      p.x += (s.pos.x - p.x) * k;
      p.y += (s.pos.y - p.y) * k;
      p.z += (s.pos.z - p.z) * k;
      this.shown[i] = p;
      // A slow bob, each spirit out of step with the others.
      const bob = Math.sin(this.t * 2.2 + i * 1.7) * 0.12;
      core.position.set(p.x, p.y + bob, p.z);
      halo.position.copyFrom(core.position);
      const breathe = 1 + Math.sin(this.t * 3 + i) * 0.08;
      halo.scaling.setAll(breathe);
    });
  }

  private make(i: number, at: Vec3) {
    const core = CreateSphere(`spirit${i}`, { diameter: 0.32, segments: 6 }, this.scene);
    const cm = makeMaterial(this.scene, `spirit${i}-core`, "#e8fffb");
    cm.disableLighting = true;
    cm.emissiveColor = Color3.FromHexString("#d6fff8");
    core.material = cm;
    const halo = CreateSphere(`spirit${i}-halo`, { diameter: 0.85, segments: 8 }, this.scene);
    const hm = makeMaterial(this.scene, `spirit${i}-halo`, "#5fe3d3");
    hm.disableLighting = true;
    hm.emissiveColor = Color3.FromHexString("#3fd6c6");
    hm.alpha = 0.28;
    halo.material = hm;
    for (const m of [core, halo]) {
      m.isPickable = false;
      // Over the ground and level like the heroes' own parts.
      m.renderingGroupId = HERO_PARTS_GROUP;
    }
    this.cores[i] = core;
    this.halos[i] = halo;
    this.shown[i] = { ...at };
  }
}
