import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import {
  type Booster,
  CLIFF_FOOT,
  type Level,
  quatFromEulerDeg,
  type SolidStyle,
  type Spikes,
  type Spring,
  tuning,
} from "@cg/shared";
import { Kit } from "./models/kit.ts";

/**
 * Metres one copy of a surface texture covers (ADR-0004). Textures are watercolour swatches made
 * by tools/textures/make_textures.py, one per style, in public/textures/.
 */
const TEXTURE_TILE: Record<SolidStyle, number> = {
  grass: 5,
  dirt: 4,
  block: 3,
  ramp: 3,
  step: 2,
  rock: 4,
  sand: 5,
  wood: 3,
};

/**
 * One material per style and top height: the cliff shading darkens a block's sides by depth
 * below its own top, so it needs that height (render/toon.ts). The texture is shared.
 */
function surfaceMaterial(
  scene: Scene,
  style: SolidStyle,
  top: number | null,
  textures: Map<SolidStyle, Texture>,
) {
  let tex = textures.get(style);
  if (!tex) {
    tex = new Texture(`${import.meta.env.BASE_URL}textures/${style}.png`, scene);
    tex.anisotropicFilteringLevel = 8;
    textures.set(style, tex);
  }
  // No top (walls, ramps): no cliff shading ("plain-" name; the shading needs "lvl-").
  const m = new StandardMaterial(top === null ? `plain-${style}` : `lvl-${style}@${top}`, scene);
  m.metadata = { cliffTop: top ?? 0 };
  m.diffuseColor = Color3.White();
  m.specularColor = new Color3(0.08, 0.08, 0.08);
  m.diffuseTexture = tex;
  return m;
}

/**
 * Per-face UVs so a texture keeps its size in metres on every box, whatever the box's size,
 * and lines up across neighbouring boxes (world-aligned) unless the box is rotated.
 * Babylon's box face order: back, front, right, left, top, bottom.
 */
function boxUVs(
  pos: { x: number; y: number; z: number },
  size: { x: number; y: number; z: number },
  tile: number,
  rotated: boolean,
) {
  const o = rotated
    ? { x: 0, y: 0, z: 0 }
    : { x: pos.x - size.x / 2, y: pos.y - size.y / 2, z: pos.z - size.z / 2 };
  const rect = (u0: number, v0: number, w: number, h: number) =>
    new Vector4(u0 / tile, v0 / tile, (u0 + w) / tile, (v0 + h) / tile);
  const xy = rect(o.x, o.y, size.x, size.y);
  const zy = rect(o.z, o.y, size.z, size.y);
  const xz = rect(o.x, o.z, size.x, size.z);
  return [xy, xy, zy, zy, xz, xz];
}

export function makeMaterial(scene: Scene, name: string, hex: string): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(0.08, 0.08, 0.08);
  return m;
}

/** Builds meshes from the same level data the physics uses, so what you see is what you collide with. */
export function buildLevel(scene: Scene, level: Level, shadows: ShadowGenerator) {
  const mats = new Map<string, StandardMaterial>();
  const textures = new Map<SolidStyle, Texture>();
  const groups = new Map<string, Mesh[]>();
  level.solids.forEach((s, i) => {
    // Cliff shading only for ground: blocks that stand up from the cliff foot, whose sides are
    // drops. Walls standing on a floor keep plain sides (dark, they read as pits), and so do
    // tilted blocks (ramps), which have no single top. Every solid is turned around Y by the
    // level's 45°, so only tilt counts.
    const tilted = s.rot !== undefined && (s.rot[0] !== 0 || s.rot[2] !== 0);
    const fromFoot = s.pos.y - s.size.y / 2 <= CLIFF_FOOT + 0.01;
    const top = tilted || !fromFoot ? null : Math.round((s.pos.y + s.size.y / 2) * 100) / 100;
    const key = `${s.style}@${top}`;
    let mat = mats.get(key);
    if (!mat) {
      mat = surfaceMaterial(scene, s.style, top, textures);
      mats.set(key, mat);
    }
    const box = CreateBox(
      `solid${i}`,
      {
        width: s.size.x,
        height: s.size.y,
        depth: s.size.z,
        faceUV: boxUVs(s.pos, s.size, TEXTURE_TILE[s.style], s.rot !== undefined),
        wrap: true,
      },
      scene,
    );
    box.position.set(s.pos.x, s.pos.y, s.pos.z);
    if (s.rot) {
      const q = quatFromEulerDeg(s.rot[0], s.rot[1], s.rot[2]);
      box.rotationQuaternion = new Quaternion(q.x, q.y, q.z, q.w);
    }
    box.material = mat;
    const key2 = `${key}${s.style === "grass" ? "/flat" : ""}`;
    const list = groups.get(key2) ?? [];
    list.push(box);
    groups.set(key2, list);
  });
  // Performance (SPEC-0006 step 6): one mesh per material instead of one per block — a few
  // dozen draw calls for the whole level instead of hundreds. The blocks never move.
  for (const [key, boxes] of groups) {
    const merged = boxes.length > 1 ? Mesh.MergeMeshes(boxes, true, true) : boxes[0];
    if (!merged) continue;
    merged.name = `level-${key}`;
    merged.receiveShadows = true;
    if (!key.endsWith("/flat")) shadows.addShadowCaster(merged);
    merged.isPickable = false;
    merged.freezeWorldMatrix();
  }
  for (const [i, o] of (level.objects ?? []).entries()) {
    if (o.kind === "spring") buildSpring(scene, o, i, shadows);
    else if (o.kind === "booster") buildBooster(scene, o, i);
    else if (o.kind === "spikes") buildSpikes(scene, o, i);
  }
}

function buildSpring(scene: Scene, s: Spring, i: number, shadows: ShadowGenerator) {
  // A squat carved-wood drum bound with rope, a coiled-rope top and a turquoise rune that
  // says "jump here" (SPEC-0006 step 4).
  const r = tuning.objects.springRadius;
  const k = new Kit(scene, `spring${i}`);
  const root = k.node("root", null, s.pos.x, s.pos.y, s.pos.z);
  // Diagonal springs lean towards where they throw.
  if (s.push) {
    root.rotation.z = -Math.atan2(s.push.x, s.power) * 0.6;
    root.rotation.x = Math.atan2(s.push.z, s.power) * 0.6;
  }
  const wood = k.textured("wood", "#c9ad8a", 0.5);
  k.add(k.cyl(r * 0.92, r, 0.26, 8), wood, root, 0, 0.13, 0);
  k.add(k.cyl(r * 1.0, r * 1.0, 0.05, 8), k.paint("#b59a6a"), root, 0, 0.08, 0);
  k.add(k.cyl(r * 0.8, r * 0.85, 0.08, 8), k.paint("#d9c08f"), root, 0, 0.3, 0);
  k.add(k.cyl(r * 0.35, r * 0.35, 0.02, 3), k.paint("#5fe3d3", "#2fb8a8"), root, 0, 0.345, 0);
  k.mergeStatic(root);
  for (const m of k.meshes) {
    m.receiveShadows = true;
    shadows.addShadowCaster(m);
  }
}

function buildBooster(scene: Scene, b: Booster, i: number) {
  // A flat carved stone with turquoise chevron runes pointing the way it throws you.
  const k = new Kit(scene, `booster${i}`);
  const root = k.node("root", null, b.pos.x, b.pos.y, b.pos.z);
  root.rotation.y = (b.yaw * Math.PI) / 180;
  k.add(k.box(b.width, 0.06, b.length), k.textured("block", "#b9b0a2", 0.5), root, 0, 0.03, 0);
  const rune = k.paint("#5fe3d3", "#2fb8a8");
  for (const z of [-0.3, 0.3]) {
    for (const side of [-1, 1]) {
      const bar = k.add(
        k.box(b.width * 0.4, 0.03, 0.14),
        rune,
        root,
        side * b.width * 0.14,
        0.075,
        z * b.length,
      );
      bar.rotation.y = side * (Math.PI / 4);
    }
  }
  k.mergeStatic(root);
  for (const m of k.meshes) m.receiveShadows = true;
}

function buildSpikes(scene: Scene, s: Spikes, i: number) {
  // A dark, scorched plank studded with rusty iron spikes: danger at a glance.
  const k = new Kit(scene, `spikes${i}`);
  const root = k.node("root", null, s.pos.x, s.pos.y, s.pos.z);
  root.rotation.y = (s.yaw * Math.PI) / 180;
  k.add(k.box(s.width, 0.08, s.length), k.textured("wood", "#5a4a42", 0.5), root, 0, 0.04, 0);
  const iron = k.paint("#6d625c");
  const rust = k.paint("#8a3e2c");
  const step = 0.5;
  for (let a = -s.width / 2 + step / 2; a < s.width / 2; a += step) {
    for (let c = -s.length / 2 + step / 2; c < s.length / 2; c += step) {
      k.add(k.cyl(0, 0.13, 0.42, 4), iron, root, a, 0.29, c);
      k.add(k.cyl(0.1, 0.14, 0.06, 4), rust, root, a, 0.11, c);
    }
  }
  // Low and small: their shadows are a few pixels, not worth a shadow pass of their own.
  k.mergeStatic(root);
  for (const m of k.meshes) m.receiveShadows = true;
}

export interface CheckpointView {
  /** Respawn position this checkpoint sets (same rule as the shared game code). */
  respawn: { x: number; z: number };
  setActive(active: boolean): void;
}

/**
 * Checkpoints are lanterns on a post (SPEC-0006 step 4): cold, dim glass until touched, then a
 * warm flame (the palette's second accent, fire) that breathes gently.
 */
export function buildCheckpoints(scene: Scene, level: Level, shadows: ShadowGenerator): CheckpointView[] {
  const views: CheckpointView[] = [];
  for (const [i, o] of (level.objects ?? []).entries()) {
    if (o.kind !== "checkpoint") continue;
    const k = new Kit(scene, `cp${i}`);
    const root = k.node("root", null, o.pos.x, o.pos.y, o.pos.z);
    const wood = k.textured("wood", "#b9a184", 0.5);
    const iron = k.paint("#3b3532");
    k.add(k.cyl(0.09, 0.12, 1.9, 6), wood, root, 0, 0.95, 0);
    k.add(k.box(0.5, 0.08, 0.08), wood, root, 0.2, 1.85, 0);
    const lamp = k.node("lamp", root, 0.42, 1.55, 0);
    k.add(k.box(0.3, 0.05, 0.3), iron, lamp, 0, -0.2, 0);
    k.add(k.cyl(0.02, 0.18, 0.12, 4), iron, lamp, 0, 0.22, 0);
    for (const [bx, bz] of [
      [-0.13, -0.13],
      [0.13, -0.13],
      [0.13, 0.13],
      [-0.13, 0.13],
    ] as const)
      k.add(k.box(0.03, 0.38, 0.03), iron, lamp, bx, 0, bz);
    const glass = k.paint("#7f9aa3").clone(`cp${i}-glass`);
    glass.alpha = 0.55;
    const pane = k.add(k.box(0.22, 0.32, 0.22), glass, lamp, 0, 0, 0);
    const flame = k.add(k.blob(0.07, 0.12, 0.07), k.paint("#000000", "#ff8c32"), lamp, 0, -0.04, 0);
    k.mergeStatic(root, [pane, flame]);
    flame.setEnabled(false);
    const flameSize = flame.scaling.clone();
    for (const m of k.meshes) {
      m.receiveShadows = true;
      if (m.material !== glass) shadows.addShadowCaster(m);
    }
    views.push({
      respawn: { x: o.pos.x, z: o.pos.z },
      setActive: (active) => {
        flame.setEnabled(active);
        glass.emissiveColor.set(active ? 0.55 : 0, active ? 0.33 : 0, active ? 0.12 : 0);
        if (active) {
          const t = performance.now() / 1000 + i;
          const s = 1 + Math.sin(t * 3.1) * 0.08 + Math.sin(t * 5.3) * 0.04;
          flame.scaling.set(flameSize.x * s, flameSize.y * s * 1.1, flameSize.z * s);
        }
      },
    });
  }
  return views;
}
