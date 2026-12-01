import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import type { Scene } from "@babylonjs/core/scene";
import type { LevelLook } from "@cg/shared";
import { makeMaterial } from "../level-view.ts";

/** Plain soft daylight, for levels without a look of their own (the playground). */
export const DAYLIGHT: LevelLook = {
  skyTop: "#a7bfd1",
  skyBottom: "#ebe2cd",
  sun: { dir: { x: 0.4, y: -1, z: 0.6 }, color: "#fff1d6", intensity: 0.95 },
  ambient: { sky: "#c9d2dc", ground: "#6a5f58", intensity: 0.6 },
  haze: { color: "#e7ddca", start: 70, end: 110 },
};

/**
 * The sea under a level: a wide watercolour plane drifting slowly. Only a picture: falling
 * in is still falling (back to the last checkpoint).
 */
export function buildSea(scene: Scene, y: number) {
  // Wide enough that its edge never shows, even from the highest ledges at the far end.
  const size = 2400;
  const sea = CreateGround("sea", { width: size, height: size }, scene);
  sea.position.y = y;
  const mat = makeMaterial(scene, "sea", "#ffffff");
  const tex = new Texture(`${import.meta.env.BASE_URL}textures/sea.png`, scene);
  tex.uScale = size / 14;
  tex.vScale = size / 14;
  mat.diffuseTexture = tex;
  mat.specularColor.set(0.15, 0.13, 0.1);
  mat.specularPower = 24;
  sea.material = mat;
  sea.receiveShadows = true;
  sea.isPickable = false;
  scene.onBeforeRenderObservable.add(() => {
    const t = performance.now() / 1000;
    // A slow, steady drift (no sway: a swaying texture shimmers).
    tex.uOffset = t * 0.003;
  });
}
