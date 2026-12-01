import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { type Level, routeHint, type Vec3 } from "@cg/shared";
import { HERO_PARTS_GROUP } from "./hero-view.ts";
import { makeMaterial } from "./level-view.ts";

/** Metres in front of the hero the arrow sits; further when it points up the screen, where it
 * would otherwise hide behind the hero's own body. */
const AHEAD = 1.6;
const AHEAD_UP = 2.6;
/** "Up the screen" on the ground, in world axes (the camera looks along the diagonal). */
const UP_X = Math.SQRT1_2;
const UP_Z = Math.SQRT1_2;
/** Closer than this to the next place, the arrow is not needed. */
const NEAR = 1.6;

/**
 * "Which way?" (balance pass, 2026-12-01): a flat turquoise arrow on the ground in front of
 * the hero, pointing to the next place on the way to the arena (route map, shared/level/hint).
 * Turquoise is the crystals' colour: the game's "this way" colour.
 */
export class WayArrow {
  private readonly root: TransformNode;
  private readonly mesh: Mesh;
  private shown = 0;

  constructor(
    scene: Scene,
    private level: Level,
  ) {
    this.root = new TransformNode("way", scene);
    this.mesh = CreateDisc("way-arrow", { radius: 0.75, tessellation: 3 }, scene);
    this.mesh.parent = this.root;
    // Lying flat, tip along the root's +X; long and narrow.
    this.mesh.rotation.x = Math.PI / 2;
    this.mesh.scaling.set(1.2, 0.7, 1);
    const mat = makeMaterial(scene, "way-arrow", "#3fd6c6");
    mat.disableLighting = true;
    mat.emissiveColor = Color3.FromHexString("#3fd6c6");
    mat.backFaceCulling = false;
    this.mesh.material = mat;
    // Drawn over the ground it lies on, like the hero's own parts.
    this.mesh.renderingGroupId = HERO_PARTS_GROUP;
    this.mesh.isPickable = false;
  }

  /**
   * `active` = the hero can use a hint now (standing, not in the boss fight, level not done).
   * `goal` overrides the route (the nearest spirit while a gate still lacks them, SPEC-0007).
   */
  update(feet: Vec3, active: boolean, dt: number, goal: Vec3 | null = null) {
    const target = active ? (goal ?? routeHint(this.level, feet)) : null;
    const dx = target ? target.x - feet.x : 0;
    const dz = target ? target.z - feet.z : 0;
    const d = Math.hypot(dx, dz);
    const want = target && d > NEAR ? 1 : 0;
    // Fades in and out instead of popping.
    this.shown += (want - this.shown) * Math.min(1, dt * 6);
    this.mesh.isVisible = this.shown > 0.02;
    if (!target || d < 1e-3) return;
    const ux = dx / d;
    const uz = dz / d;
    const ahead = AHEAD + AHEAD_UP * Math.max(0, ux * UP_X + uz * UP_Z);
    this.root.position.set(feet.x + ux * ahead, feet.y + 0.06, feet.z + uz * ahead);
    this.root.rotation.y = Math.atan2(-uz, ux);
    // A gentle breathing, slow enough not to flicker.
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 450);
    this.mesh.visibility = this.shown * (0.7 + 0.2 * pulse);
  }
}
