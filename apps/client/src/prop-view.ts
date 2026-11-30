import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { PROP_SIZE, type Prop } from "@cg/shared";
import { makeMaterial } from "./level-view.ts";

/** Greybox colours per prop kind (Phase 6 replaces them). */
const COLORS: Record<Prop["kind"], string> = {
  crate: "#8a5a2b",
  dummy: "#c9b27a",
  cracked: "#9a958c",
  gate: "#3d4452",
  plate: "#b0662e",
  lever: "#d9b13b",
  totem: "#5b3f6e",
};

export interface PropLook {
  broken: boolean;
  flash: number;
  on: boolean;
}

/** One dummy, crate, wall, gate, plate, lever or totem, and how it reacts. */
export class PropView {
  private readonly mesh: Mesh;
  private readonly mat: StandardMaterial;
  /** Lever handle / plate top: the part that moves when used. */
  private readonly moving: Mesh | null = null;

  constructor(
    scene: Scene,
    shadows: ShadowGenerator,
    private readonly prop: Prop,
    i: number,
  ) {
    const s = PROP_SIZE[prop.kind];
    this.mat = makeMaterial(scene, `prop${i}`, COLORS[prop.kind]);
    let m: Mesh;
    if (prop.kind === "dummy") {
      m = CreateCylinder(`dummy${i}`, { diameter: s.x, height: s.y, tessellation: 12 }, scene);
      const head = CreateSphere(`head${i}`, { diameter: 0.55, segments: 8 }, scene);
      head.parent = m;
      head.position.y = s.y / 2 + 0.2;
      head.material = this.mat;
    } else if (prop.kind === "totem") {
      m = CreateCylinder(
        `totem${i}`,
        { diameterTop: s.x * 0.7, diameterBottom: s.x, height: s.y, tessellation: 6 },
        scene,
      );
      // A glowing "mouth" on the side it shoots from.
      const mouth = CreateBox(`mouth${i}`, { width: 0.35, height: 0.25, depth: 0.2 }, scene);
      mouth.parent = m;
      mouth.position.set(0, 1 - s.y / 2, s.x / 2 - 0.05);
      const glow = makeMaterial(scene, `mouth${i}`, "#ffb347");
      glow.emissiveColor.set(0.9, 0.45, 0.1);
      mouth.material = glow;
    } else if (prop.kind === "lever") {
      m = CreateCylinder(`lever${i}`, { diameter: s.x, height: s.y, tessellation: 8 }, scene);
      const handle = CreateBox(`handle${i}`, { width: 0.12, height: 0.9, depth: 0.12 }, scene);
      handle.parent = m;
      handle.position.y = s.y / 2 + 0.3;
      handle.rotation.z = 0.6;
      handle.material = this.mat;
      this.moving = handle;
    } else {
      m = CreateBox(`${prop.kind}${i}`, { width: s.x, height: s.y, depth: s.z }, scene);
    }
    m.material = this.mat;
    m.position.set(prop.pos.x, prop.pos.y + s.y / 2, prop.pos.z);
    m.rotation.y = ((prop.yaw ?? 0) * Math.PI) / 180;
    if (prop.kind !== "plate") shadows.addShadowCaster(m, true);
    m.receiveShadows = true;
    this.mesh = m;
  }

  update(look: PropLook) {
    const m = this.mesh;
    m.setEnabled(!look.broken);
    const k = Math.min(1, look.flash / 0.25);
    this.mat.emissiveColor.set(k * 0.9, k * 0.9, k * 0.8);
    const s = PROP_SIZE[this.prop.kind];
    if (this.prop.kind === "plate") {
      // Pressed down and lit once Rubfir has slammed it.
      m.scaling.y = look.on ? 0.3 : 1;
      m.position.y = this.prop.pos.y + (s.y * m.scaling.y) / 2;
      if (look.on) this.mat.emissiveColor.set(0.5, 0.25, 0.05);
    } else if (this.prop.kind === "lever") {
      if (this.moving) this.moving.rotation.z = look.on ? -0.6 : 0.6;
      if (look.on) this.mat.emissiveColor.set(0.4, 0.3, 0);
    } else if (this.prop.kind === "crate" || this.prop.kind === "dummy" || this.prop.kind === "cracked") {
      m.scaling.set(1 + k * 0.08, 1 - k * 0.06, 1 + k * 0.08);
    }
  }
}
