import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateScreenshotUsingRenderTargetAsync } from "@babylonjs/core/Misc/screenshotTools";
import { Scene } from "@babylonjs/core/scene";
import { HERO_IDS, type HeroId, heroes } from "@cg/shared";
import { heroFeet } from "./hero-view.ts";
import { makeMaterial } from "./level-view.ts";
import { buildHeroRig } from "./models/hero-model.ts";
import { HeldWeapon } from "./weapon-view.ts";

/** Portrait size in pixels (shown at half size in the hero picker, for crisp edges). */
const W = 144;
const H = 240;
/** Metres of hero the portrait frame is tall: the tallest hero fits, all at the same scale. */
const FRAME_M = 2.7;

/**
 * Pictures of the four hero models for the hero picker, rendered once with the game's own
 * models and toon light, so the picker shows the real heroes (not grey shapes).
 * Resolves to an empty map if anything goes wrong: the picker then keeps its plain shapes.
 */
export async function renderHeroPortraits(engine: AbstractEngine): Promise<Map<HeroId, string>> {
  const out = new Map<HeroId, string>();
  const scene = new Scene(engine);
  try {
    scene.clearColor = new Color4(0, 0, 0, 0);
    const sky = new HemisphericLight("sky", new Vector3(0, 1, 0), scene);
    sky.intensity = 0.65;
    sky.groundColor = Color3.FromHexString("#6a5f58");
    const sun = new DirectionalLight("sun", new Vector3(-0.6, -0.7, 0.5), scene);
    sun.intensity = 1.1;
    sun.diffuse = Color3.FromHexString("#ffe2c2");

    // A three-quarter view from the front, a little above, orthographic like the game.
    const camera = new FreeCamera("portrait", new Vector3(3.2, 2.6, 5.4), scene);
    camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
    camera.setTarget(new Vector3(0, FRAME_M / 2 - 0.05, 0));
    const half = FRAME_M / 2;
    camera.orthoTop = half;
    camera.orthoBottom = -half;
    camera.orthoLeft = -half * (W / H);
    camera.orthoRight = half * (W / H);
    camera.minZ = 0.1;
    camera.maxZ = 30;

    const weaponMat = makeMaterial(scene, "portrait-weapon", "#b8b3a8");
    for (const hero of HERO_IDS) {
      const height = 2 * heroFeet(hero);
      const rig = buildHeroRig(scene, hero, height);
      // Facing the camera a little to the side.
      rig.root.position.set(0, height / 2, 0);
      rig.root.rotation.y = Math.atan2(3.2, 5.4) - 0.35;
      const weapon = new HeldWeapon(
        scene,
        hero,
        weaponMat,
        heroes[hero].lookRadius ?? heroes[hero].capsule.radius,
      );
      weapon.update(
        { x: 0, y: height / 2, z: 0 },
        { x: Math.sin(rig.root.rotation.y), z: Math.cos(rig.root.rotation.y) },
        99,
        true,
      );
      await scene.whenReadyAsync();
      out.set(
        hero,
        await CreateScreenshotUsingRenderTargetAsync(
          engine,
          camera,
          { width: W, height: H },
          "image/png",
          4,
          true,
        ),
      );
      weapon.dispose();
      rig.root.dispose();
      for (const m of rig.materials) {
        m.diffuseTexture?.dispose();
        m.dispose();
      }
    }
  } catch (e) {
    console.warn("hero portraits failed", e);
    out.clear();
  } finally {
    scene.dispose();
  }
  return out;
}
