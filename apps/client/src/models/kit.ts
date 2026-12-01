import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateIcoSphere } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";

/**
 * A tiny low-poly modelling kit (SPEC-0006): faceted shapes, flat shading, matte
 * paint-like materials. Models built with it are TransformNode trees of named parts.
 */
export class Kit {
  readonly meshes: Mesh[] = [];
  readonly materials: StandardMaterial[] = [];
  private readonly cache = new Map<string, StandardMaterial>();

  constructor(
    readonly scene: Scene,
    readonly name: string,
  ) {}

  /** A matte paint colour (shared within this kit). */
  paint(hex: string, glow?: string): StandardMaterial {
    const key = `${hex}/${glow ?? ""}`;
    let m = this.cache.get(key);
    if (!m) {
      m = new StandardMaterial(`${this.name}-${hex}`, this.scene);
      m.diffuseColor = Color3.FromHexString(hex);
      m.specularColor = Color3.Black();
      if (glow) m.emissiveColor = Color3.FromHexString(glow);
      this.cache.set(key, m);
      this.materials.push(m);
    }
    return m;
  }

  /** A matte material with one of the level's watercolour textures (public/textures). */
  textured(file: string, tint = "#ffffff", scale = 1): StandardMaterial {
    const key = `tex:${file}/${tint}/${scale}`;
    let m = this.cache.get(key);
    if (!m) {
      m = new StandardMaterial(`${this.name}-${file}`, this.scene);
      const t = new Texture(`${import.meta.env.BASE_URL}textures/${file}.png`, this.scene);
      t.uScale = scale;
      t.vScale = scale;
      m.diffuseTexture = t;
      m.diffuseColor = Color3.FromHexString(tint);
      m.specularColor = Color3.Black();
      this.cache.set(key, m);
      this.materials.push(m);
    }
    return m;
  }

  node(name: string, parent: TransformNode | null, x = 0, y = 0, z = 0): TransformNode {
    const n = new TransformNode(`${this.name}-${name}`, this.scene);
    if (parent) n.parent = parent;
    n.position.set(x, y, z);
    return n;
  }

  /** Adds a mesh: flat-shaded, painted, under `parent`. */
  add(m: Mesh, mat: StandardMaterial, parent: TransformNode | null, x = 0, y = 0, z = 0): Mesh {
    m.convertToFlatShadedMesh();
    m.material = mat;
    if (parent) m.parent = parent;
    m.position.set(x, y, z);
    this.meshes.push(m);
    return m;
  }

  box(w: number, h: number, d: number): Mesh {
    return CreateBox(`${this.name}-box`, { width: w, height: h, depth: d }, this.scene);
  }

  /** A cylinder or cone (radius top / bottom), few sides for the low-poly look. */
  cyl(top: number, bottom: number, h: number, sides = 6): Mesh {
    return CreateCylinder(
      `${this.name}-cyl`,
      { diameterTop: top * 2, diameterBottom: bottom * 2, height: h, tessellation: sides },
      this.scene,
    );
  }

  /** A faceted blob (icosphere), scaled to w × h × d. */
  blob(w: number, h: number, d: number, detail = 1): Mesh {
    const m = CreateIcoSphere(
      `${this.name}-blob`,
      { radius: 0.5, subdivisions: detail, flat: true },
      this.scene,
    );
    m.scaling.set(w, h, d);
    return m;
  }

  dispose() {
    for (const m of this.meshes) m.dispose();
    for (const m of this.materials) {
      m.diffuseTexture?.dispose();
      m.dispose();
    }
  }
}
