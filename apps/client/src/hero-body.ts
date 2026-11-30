import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import type { HeroId } from "@cg/shared";

/** Materials a greybox body is made of. */
export interface BodyMats {
  /** Darker trim of the hero's colour (hood, shoulders, hat). */
  trim: StandardMaterial;
  eyeWhite: StandardMaterial;
  pupil: StandardMaterial;
}

/**
 * Greybox features on top of a hero's capsule, so each hero reads at a glance and you can see
 * which way they face. Plain primitives only: real models come in Phase 6.
 * Parts are parented to `body`; its local +Z is the facing, y = 0 its centre.
 * `h` = capsule height, `r` = its radius.
 */
export function buildBodyParts(
  scene: Scene,
  hero: HeroId,
  body: Mesh,
  h: number,
  r: number,
  mats: BodyMats,
): Mesh[] {
  const parts: Mesh[] = [];
  const add = (m: Mesh, mat: StandardMaterial, x: number, y: number, z: number) => {
    m.material = mat;
    m.parent = body;
    m.position.set(x, y, z);
    parts.push(m);
    return m;
  };
  const top = h / 2;

  // Eyes show the facing. Nevetes, the smallest, gets the biggest ones.
  const eye = hero === "nevetes" ? 0.2 : 0.15;
  const eyeY = top - (hero === "nevetes" ? 0.32 : 0.38);
  const eyeX = hero === "erl" ? 0.09 : 0.13;
  for (const side of [-1, 1]) {
    const white = CreateSphere("eye", { diameter: eye, segments: 8 }, scene);
    add(white, mats.eyeWhite, side * eyeX, eyeY, r * 0.9);
    const pupil = CreateSphere("pupil", { diameter: eye * 0.5, segments: 6 }, scene);
    add(pupil, mats.pupil, side * eyeX, eyeY, r * 0.9 + eye * 0.38);
  }

  if (hero === "rubfir") {
    // Broad armoured shoulders: the biggest, heaviest frame.
    add(
      CreateBox("shoulders", { width: r * 2.7, height: 0.32, depth: r * 1.4 }, scene),
      mats.trim,
      0,
      top - 0.75,
      0,
    );
  } else if (hero === "nevetes") {
    // A small round helmet.
    const helm = CreateSphere("helm", { diameter: r * 2.15, segments: 12, slice: 0.5 }, scene);
    add(helm, mats.trim, 0, top - r * 0.95, 0);
  } else if (hero === "erl") {
    // A tall pointed hood stretches the thinnest silhouette even more.
    add(
      CreateCylinder(
        "hood",
        { diameterTop: 0, diameterBottom: r * 2.2, height: 0.75, tessellation: 12 },
        scene,
      ),
      mats.trim,
      0,
      top + 0.15,
      -0.05,
    );
  } else {
    // Wide and low: a broad flat hat and a thick belt.
    add(
      CreateCylinder("hat", { diameter: r * 2.9, height: 0.07, tessellation: 20 }, scene),
      mats.trim,
      0,
      top - 0.08,
      0,
    );
    add(
      CreateCylinder("crown", { diameter: r * 1.3, height: 0.22, tessellation: 16 }, scene),
      mats.trim,
      0,
      top + 0.05,
      0,
    );
    const belt = CreateTorus("belt", { diameter: r * 2, thickness: 0.12, tessellation: 24 }, scene);
    add(belt, mats.trim, 0, -0.05, 0);
  }
  return parts;
}
