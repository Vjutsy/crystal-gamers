import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { PROP_SIZE, type Prop, propSize, tuning } from "@cg/shared";
import { Kit } from "./models/kit.ts";

export interface PropLook {
  broken: boolean;
  flash: number;
  on: boolean;
  /** Spirit gate: spirits brought so far. */
  count?: number;
}

/**
 * Low-poly props (SPEC-0006 step 3), built to the same sizes as their colliders (PROP_SIZE):
 * a straw training dummy, a rope-bound crate, a cracked rock slab, a plank gate with iron
 * bands, a carved pressure stone, a wooden lever, a carved totem with an ember mouth.
 */
export class PropView {
  private readonly kit: Kit;
  private readonly root: TransformNode;
  /** The part that moves when used (lever handle, plate top). */
  private moving: TransformNode | Mesh | null = null;
  /** Glows when the plate or lever is used. */
  private rune: Mesh | null = null;
  private readonly base = new Map<string, Color3>();
  /** Spirit gate: one light per spirit it needs; lit as they are brought. */
  private lights: Mesh[] = [];
  /** Spirit gate's glowing sheet, and the cage's spirit inside (they shimmer). */
  private glow: Mesh | null = null;
  private t = 0;

  constructor(
    scene: Scene,
    shadows: ShadowGenerator,
    private readonly prop: Prop,
    i: number,
  ) {
    const k = new Kit(scene, `prop${i}`);
    this.kit = k;
    const s = propSize(prop);
    const root = k.node("root", null, prop.pos.x, prop.pos.y, prop.pos.z);
    root.rotation.y = ((prop.yaw ?? 0) * Math.PI) / 180;
    this.root = root;
    const wood = k.textured("wood", "#d9c3a5", 0.5);
    const iron = k.paint("#4a4543");
    const rope = k.paint("#b59a6a");

    if (prop.kind === "dummy") {
      // A straw sack on a post, a crossbar for arms, a sack head with a stitched face.
      k.add(k.cyl(0.07, 0.08, s.y, 5), wood, root, 0, s.y / 2, 0);
      const sack = k.add(
        k.cyl(s.x * 0.42, s.x * 0.5, s.y * 0.55, 7),
        k.paint("#c4a86e"),
        root,
        0,
        s.y * 0.55,
        0,
      );
      sack.rotation.y = 0.3;
      for (const y of [0.35, 0.7]) k.add(k.cyl(s.x * 0.47, s.x * 0.47, 0.05, 7), rope, root, 0, s.y * y, 0);
      const bar = k.add(k.box(s.x * 1.9, 0.08, 0.08), wood, root, 0, s.y * 0.78, 0);
      bar.rotation.z = 0.08;
      k.add(k.blob(0.5, 0.48, 0.46), k.paint("#d2bd88"), root, 0, s.y + 0.15, 0);
      k.add(k.box(0.06, 0.06, 0.02), k.paint("#2b211b"), root, -0.09, s.y + 0.2, 0.23);
      k.add(k.box(0.06, 0.06, 0.02), k.paint("#2b211b"), root, 0.09, s.y + 0.2, 0.23);
    } else if (prop.kind === "crate") {
      k.add(k.box(s.x, s.y, s.z), wood, root, 0, s.y / 2, 0);
      for (const y of [0.25, 0.75]) k.add(k.box(s.x * 1.02, 0.06, s.z * 1.02), rope, root, 0, s.y * y, 0);
      const x = k.add(
        k.box(0.08, s.y * 1.25, 0.04),
        k.textured("wood", "#b89a7c", 0.5),
        root,
        0,
        s.y / 2,
        s.z / 2 + 0.01,
      );
      x.rotation.z = 0.78;
    } else if (prop.kind === "cracked") {
      // A slab of cliff rock with dark cracks running through it.
      k.add(k.box(s.x, s.y, s.z), k.textured("rock", "#c9bfb2", 0.8), root, 0, s.y / 2, 0);
      const crack = k.paint("#241c17");
      const lines: [number, number, number, number][] = [
        [0.1, 0.9, 0.35, 0.45],
        [-0.3, 0.5, 0.15, -0.6],
        [0.4, 0.3, 0.5, 0.7],
      ];
      for (const [x, y, len, ang] of lines) {
        for (const side of [-1, 1]) {
          const c = k.add(
            k.box(0.07, s.y * len, 0.03),
            crack,
            root,
            x * s.x * 0.4,
            s.y * y,
            side * (s.z / 2 + 0.01),
          );
          c.rotation.z = ang;
        }
      }
    } else if (prop.kind === "gate") {
      // Vertical planks, two iron bands with rivets, a ring handle.
      const planks = 5;
      const pw = s.x / planks;
      for (let p = 0; p < planks; p++) {
        const h = s.y * (0.96 + ((p * 37) % 7) * 0.008);
        k.add(k.box(pw * 0.96, h, s.z), wood, root, -s.x / 2 + pw * (p + 0.5), h / 2, 0);
      }
      for (const y of [0.22, 0.78]) {
        k.add(k.box(s.x * 1.02, 0.18, s.z * 1.3), iron, root, 0, s.y * y, 0);
      }
      k.add(k.cyl(0.13, 0.13, 0.05, 8), iron, root, s.x * 0.3, s.y * 0.5, s.z / 2 + 0.05).rotation.x =
        Math.PI / 2;
    } else if (prop.kind === "plate") {
      // A round carved stone set in the ground; its rune glows once Rubfir slams it down.
      const top = k.node("top", root);
      k.add(k.cyl(s.x * 0.5, s.x * 0.55, s.y, 8), k.textured("block", "#b7ab98", 0.6), top, 0, s.y / 2, 0);
      this.rune = k.add(k.cyl(s.x * 0.25, s.x * 0.25, 0.02, 3), k.paint("#6a5f52"), top, 0, s.y + 0.01, 0);
      this.moving = top;
    } else if (prop.kind === "lever") {
      // A wooden post with an iron lever arm and a knob; it flips when pulled.
      k.add(k.cyl(s.x * 0.45, s.x * 0.55, s.y, 6), wood, root, 0, s.y / 2, 0);
      k.add(k.box(s.x * 1.2, 0.12, s.x * 1.2), iron, root, 0, s.y, 0);
      const pivot = k.node("handle", root, 0, s.y, 0);
      k.add(k.box(0.1, 0.9, 0.1), iron, pivot, 0, 0.45, 0);
      k.add(k.blob(0.2, 0.2, 0.2), k.paint("#a0342c"), pivot, 0, 0.92, 0);
      this.moving = pivot;
    } else if (prop.kind === "cage") {
      // A small wooden cage on a plank base, lashed with rope, a spirit glowing inside.
      k.add(k.box(s.x, 0.12, s.z), wood, root, 0, 0.06, 0);
      k.add(k.box(s.x, 0.12, s.z), wood, root, 0, s.y - 0.06, 0);
      for (let b = 0; b < 8; b++) {
        const a = (b / 8) * Math.PI * 2;
        k.add(
          k.cyl(0.04, 0.04, s.y, 4),
          wood,
          root,
          Math.cos(a) * s.x * 0.42,
          s.y / 2,
          Math.sin(a) * s.z * 0.42,
        );
      }
      k.add(k.box(s.x * 1.04, 0.06, s.z * 1.04), rope, root, 0, s.y * 0.5, 0);
      this.glow = k.add(k.blob(0.32, 0.32, 0.32), k.paint("#bff5ec", "#5fe3d3"), root, 0, s.y * 0.5, 0);
    } else if (prop.kind === "spiritGate") {
      // Two carved stone posts and a glowing turquoise veil between them; above it, one small
      // light per spirit the gate needs, lit as they come in.
      const stone = k.textured("block", "#a9a1ad", 0.5);
      for (const side of [-1, 1]) {
        k.add(k.box(0.5, s.y + 0.4, 0.6), stone, root, side * (s.x / 2 + 0.05), (s.y + 0.4) / 2, 0);
        k.add(k.box(0.62, 0.14, 0.72), k.paint("#6d5a72"), root, side * (s.x / 2 + 0.05), s.y + 0.4, 0);
      }
      const veil = k.paint("#5fe3d3", "#2fb8a8");
      veil.alpha = 0.32;
      veil.backFaceCulling = false;
      this.glow = k.add(k.box(s.x, s.y, 0.06), veil, root, 0, s.y / 2, 0);
      const n = tuning.spirits.perGate;
      for (let i = 0; i < n; i++) {
        // Each light its own material (kit paints are shared), so they light one by one.
        const dark = k.paint("#3a4a4c").clone(`prop${i}-spirit-light${i}`);
        this.lights.push(
          k.add(k.blob(0.22, 0.22, 0.22), dark, root, (i - (n - 1) / 2) * 0.45, s.y + 0.35, 0),
        );
      }
    } else {
      // Totem: a carved stone pillar, stacked faces, Celtic bands, an ember mouth that shoots.
      const stone = k.textured("block", "#9a8f9e", 0.5);
      k.add(k.cyl(s.x * 0.42, s.x * 0.5, s.y * 0.55, 6), stone, root, 0, s.y * 0.275, 0);
      k.add(k.cyl(s.x * 0.36, s.x * 0.42, s.y * 0.45, 6), stone, root, 0, s.y * 0.775, 0);
      k.add(k.cyl(s.x * 0.15, s.x * 0.4, 0.25, 6), k.paint("#5b4a5e"), root, 0, s.y + 0.12, 0);
      for (const y of [0.55, 0.98])
        k.add(k.cyl(s.x * 0.47, s.x * 0.47, 0.06, 6), k.paint("#6d5a72"), root, 0, s.y * y, 0);
      const ember = k.paint("#ffb347", "#e0701c");
      k.add(k.box(0.36, 0.2, 0.12), ember, root, 0, 1, s.x * 0.42);
      for (const side of [-1, 1])
        k.add(k.box(0.1, 0.08, 0.06), ember, root, side * 0.14, s.y * 0.8, s.x * 0.37);
    }
    // Everything that never moves on its own: one mesh per material (fewer draw calls).
    const own: (Mesh | TransformNode)[] = [...this.lights];
    if (this.moving) own.push(this.moving);
    if (this.glow) own.push(this.glow);
    k.mergeStatic(root, own);
    for (const m of k.meshes) {
      m.receiveShadows = true;
      if (prop.kind !== "plate" && m !== this.glow && !this.lights.includes(m)) shadows.addShadowCaster(m);
    }
    for (const m of k.materials) this.base.set(m.name, m.emissiveColor.clone());
  }

  update(look: PropLook) {
    this.root.setEnabled(!look.broken);
    const f = Math.min(1, look.flash / 0.25);
    for (const m of this.kit.materials) {
      const b = this.base.get(m.name) ?? Color3.Black();
      m.emissiveColor.set(b.r + f * 0.8, b.g + f * 0.8, b.b + f * 0.7);
    }
    const kind = this.prop.kind;
    if (kind === "plate" && this.moving) {
      // Pressed into the ground, rune lit in turquoise.
      this.moving.position.y = look.on ? -PROP_SIZE.plate.y * 0.7 : 0;
      const rune = this.rune?.material as StandardMaterial | undefined;
      rune?.emissiveColor.set(0, look.on ? 0.6 : 0, look.on ? 0.55 : 0);
    } else if (kind === "lever" && this.moving) {
      this.moving.rotation.z = look.on ? -0.7 : 0.7;
    } else if (kind === "crate" || kind === "dummy" || kind === "cracked" || kind === "cage") {
      this.root.scaling.set(1 + f * 0.08, 1 - f * 0.06, 1 + f * 0.08);
    }
    if (kind === "spiritGate") {
      const lit = look.count ?? 0;
      this.lights.forEach((m, i) => {
        const mat = m.material as StandardMaterial;
        mat.emissiveColor.set(i < lit ? 0.4 : 0, i < lit ? 0.9 : 0, i < lit ? 0.85 : 0);
      });
    }
    if (this.glow) {
      // A slow shimmer (no flicker).
      this.t += 1 / 60;
      this.glow.visibility = 0.85 + 0.15 * Math.sin(this.t * 2);
    }
  }
}
