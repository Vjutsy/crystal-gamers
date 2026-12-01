import type { Material } from "@babylonjs/core/Materials/material";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { RegisterMaterialPlugin } from "@babylonjs/core/Materials/materialPluginManager";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";

/**
 * Toon light (SPEC-0006): the diffuse light a StandardMaterial gathers (sun, sky, shadows) is
 * folded into three flat patches with soft-ish edges, like paint laid in three tones.
 * It works on every StandardMaterial, so textures, colours and shadows stay as they are.
 */
class ToonPlugin extends MaterialPluginBase {
  constructor(material: Material) {
    super(material, "Toon", 200, { TOON: true });
    this._enable(true);
  }

  override prepareDefines(defines: Record<string, unknown>) {
    defines.TOON = true;
  }

  override getClassName() {
    return "ToonPlugin";
  }

  override getCustomCode(shaderType: string): Record<string, string> | null {
    if (shaderType !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        // Light (by brightness) to one of three tones, edges softened over a narrow band.
        vec3 toonBands(vec3 light) {
          float l = dot(light, vec3(0.299, 0.587, 0.114));
          float t = 0.42 + 0.33 * smoothstep(0.30, 0.36, l) + 0.25 * smoothstep(0.72, 0.78, l);
          return light * (t / max(l, 0.001));
        }
      `,
      // Fold the light just before the material turns it into colour. The cliff shading lives
      // here too: Babylon joins every plugin's code for one injection point, so a second
      // plugin's code would land after "vec3 finalDiffuse=". CliffDepthPlugin only sets the
      // CLIFFDEPTH define.
      "!vec3 finalDiffuse=": `
#ifdef CLIFFDEPTH
        float cliffSide = 1.0 - abs(normalize(vNormalW).y);
        float cliffH = clamp((vPositionW.y - (${cliffShade.seaY.toFixed(3)})) / ${cliffShade.fade.toFixed(3)}, 0.0, 1.0);
        diffuseBase *= mix(1.0, mix(0.12, 1.0, cliffH * cliffH), smoothstep(0.4, 0.6, cliffSide));
#endif
        diffuseBase=toonBands(diffuseBase);
        vec3 finalDiffuse=`,
    };
  }
}

/**
 * Cliff depth: the sides of level blocks darken towards the sea, so a gap in the path reads
 * at a glance as a drop into a dark chasm. Only level surfaces (materials named "lvl-…").
 */
class CliffDepthPlugin extends MaterialPluginBase {
  constructor(material: Material) {
    super(material, "CliffDepth", 210, { CLIFFDEPTH: true });
    this._enable(true);
  }

  override prepareDefines(defines: Record<string, unknown>) {
    defines.CLIFFDEPTH = true;
  }

  override getClassName() {
    return "CliffDepthPlugin";
  }

  // No code of its own: the CLIFFDEPTH define switches on the shading inside ToonPlugin's code.
}

/** Where the cliff shading fades to black (the sea) and over how many metres above it. */
export const cliffShade = { seaY: -2.5, fade: 7 };

let registered = false;

/** Call once, before any material is made. */
export function registerToon() {
  if (registered) return;
  registered = true;
  RegisterMaterialPlugin("Toon", (material) =>
    material instanceof StandardMaterial && !material.disableLighting ? new ToonPlugin(material) : null,
  );
  RegisterMaterialPlugin("CliffDepth", (material) =>
    material instanceof StandardMaterial && material.name.startsWith("lvl-")
      ? new CliffDepthPlugin(material)
      : null,
  );
}
