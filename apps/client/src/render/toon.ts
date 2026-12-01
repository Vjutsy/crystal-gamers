import type { Material } from "@babylonjs/core/Materials/material";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { RegisterMaterialPlugin } from "@babylonjs/core/Materials/materialPluginManager";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";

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
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
#ifdef CLIFFDEPTH
        color.rgb = mix(color.rgb, vec3(${cliffShade.seaColor.map((c) => c.toFixed(3)).join(", ")}), cliffSea);
#endif
      `,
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
        diffuseBase=toonBands(diffuseBase);
#ifdef CLIFFDEPTH
        float cliffSea = 0.0;
#endif
#ifdef CLIFFDEPTH
        // Volume (playtest: "no sense of volume", "can't tell it's a hole"). On the sides of
        // level blocks: a light lip right under the top edge, then the face darkens with depth
        // below the block's own top, so a gap reads as a drop and a step as a wall. After the
        // toon fold, so the fall stays a smooth gradient. On the tops: lower ground a touch
        // darker (air between it and the camera).
        float cliffSide = smoothstep(0.4, 0.6, 1.0 - abs(normalize(vNormalW).y));
        float cliffBelow = max(cliffTop - vPositionW.y, 0.0);
        // About as deep as a gap shows of its far wall from this camera (~1.5 m).
        float cliffLip = 1.0 - smoothstep(0.08, 0.26, cliffBelow);
        float cliffFall = mix(1.0, 0.45, smoothstep(0.2, 1.2, cliffBelow));
        // Below the edge the rock gives way to the sea's colour (see BEFORE_FRAGCOLOR): through
        // a narrow gap the camera never sees the real water, 5 m down, so the wall shows it.
        cliffSea = smoothstep(0.35, 1.7, cliffBelow) * cliffSide * ${cliffShade.hasSea ? "1.0" : "0.0"};
        float cliffHigh = clamp((cliffTop - (${cliffShade.seaY.toFixed(3)})) / 16.0, 0.0, 1.0);
        diffuseBase *= mix(mix(0.84, 1.0, cliffHigh), cliffFall + cliffLip * 0.8, cliffSide);
#endif
        vec3 finalDiffuse=`,
    };
  }
}

/**
 * Cliff depth: level block sides darken with depth below the block's top (material
 * `metadata.cliffTop`), under a light lip. Only level surfaces (materials named "lvl-…").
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

  // Its shading code lives inside ToonPlugin's (see there); this plugin brings the define
  // and the block's top height.
  override getUniforms() {
    return {
      ubo: [{ name: "cliffTop", size: 1, type: "float" }],
      fragment: "#ifdef CLIFFDEPTH\nuniform float cliffTop;\n#endif",
    };
  }

  override bindForSubMesh(uniformBuffer: UniformBuffer) {
    const top = (this._material.metadata as { cliffTop?: number } | null)?.cliffTop ?? 0;
    uniformBuffer.updateFloat("cliffTop", top);
  }
}

/** The sea's height (tops near it are shaded as farther away); far below for a level with no sea. */
export const cliffShade = {
  seaY: -2.5,
  hasSea: true,
  /** The sea as it looks lit (linear-ish RGB 0..1): what a gap's far wall fades into. */
  seaColor: [0.15, 0.27, 0.3] as [number, number, number],
};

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
