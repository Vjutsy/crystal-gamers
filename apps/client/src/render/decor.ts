import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
// Side effect: thin instances (Babylon splits them out of Mesh).
import "@babylonjs/core/Meshes/thinInstanceMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { CLIFF_FOOT, createRng, type Level, type Solid, type Vec3 } from "@cg/shared";
import { makeMaterial } from "../level-view.ts";
import { Kit } from "../models/kit.ts";
import { ornamentCloth } from "../models/ornament.ts";

/**
 * Surroundings (SPEC-0006 step 4), all for the eye only (nothing here collides):
 * - grass tufts: crossed 2D cards along the edges of the cliff tops;
 * - the far view: sea stacks standing in the water around the level, gulls wheeling;
 * - decor: lanterns with a warm flame and Celtic standing stones on the corners of the
 *   bigger ledges (they also mark the edges).
 * Placed from the level's own geometry with a fixed seed: the same every time.
 */
export class Decor {
  private readonly gulls: {
    node: TransformNode;
    wings: TransformNode[];
    phase: number;
    radius: number;
    speed: number;
  }[] = [];
  private readonly flames: { mesh: Mesh; base: Vector3 }[] = [];
  private grassMesh: Mesh | null = null;
  private t = 0;

  constructor(
    private readonly scene: Scene,
    level: Level,
    seaY: number | null,
  ) {
    const rng = createRng(1279);
    const grounds = level.solids.filter(isGround);
    const walls = level.solids.filter((s) => !isGround(s) && !isTilted(s));
    const nodes = level.route?.nodes.map((n) => n.pos) ?? [];
    this.grass(grounds, walls, rng);
    this.corners(grounds, walls, nodes, rng);
    if (seaY !== null) {
      this.stacks(level.solids, seaY, rng);
      this.makeGulls(rng);
    }
  }

  /** Quality (SPEC-0006 step 6): the grass cards go on "low". */
  setGrass(on: boolean) {
    this.grassMesh?.setEnabled(on);
  }

  /** Per frame: gulls wheel round the camera's target; flames flicker gently. */
  update(target: Vec3, dt: number) {
    this.t += dt;
    for (const g of this.gulls) {
      const a = g.phase + this.t * g.speed;
      g.node.position.set(
        target.x + Math.cos(a) * g.radius,
        target.y + 9 + Math.sin(a * 1.7) * 0.8,
        target.z + Math.sin(a) * g.radius,
      );
      g.node.rotation.y = -a;
      const flap = Math.sin(this.t * 5 + g.phase * 3) * 0.35;
      const [l, r] = g.wings;
      if (l) l.rotation.z = 0.25 + flap;
      if (r) r.rotation.z = -0.25 - flap;
    }
    this.flames.forEach(({ mesh, base }, i) => {
      // Slow and soft: a breathing flame, not a strobe. (Scales the blob's own size.)
      const s = 1 + Math.sin(this.t * 3.1 + i * 1.3) * 0.08 + Math.sin(this.t * 5.3 + i) * 0.04;
      mesh.scaling.set(base.x * s, base.y * s * 1.1, base.z * s);
    });
  }

  // --- Grass ------------------------------------------------------------------------------

  private grass(grounds: Solid[], walls: Solid[], rng: () => number) {
    const card = this.tuftCard();
    const mats: Matrix[] = [];
    for (const s of grounds) {
      if (s.style === "block" || s.style === "wood" || s.style === "step") continue;
      if (s.size.x * s.size.z < 12) continue;
      const top = s.pos.y + s.size.y / 2;
      const yaw = ((s.rot?.[1] ?? 0) * Math.PI) / 180;
      const hx = s.size.x / 2;
      const hz = s.size.z / 2;
      // Along each edge, a little inside it.
      const edges: [number, number, number, number][] = [
        [-hx, -hz, hx, -hz],
        [hx, -hz, hx, hz],
        [hx, hz, -hx, hz],
        [-hx, hz, -hx, -hz],
      ];
      for (const [x0, z0, x1, z1] of edges) {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.floor(len / 1.1);
        // Inward normal of this edge.
        const nx = -(z1 - z0) / len;
        const nz = (x1 - x0) / len;
        for (let i = 0; i < n; i++) {
          if (rng() < 0.45) continue;
          const t = (i + 0.5 + (rng() - 0.5) * 0.6) / n;
          const inset = 0.25 + rng() * 0.45;
          const lx = x0 + (x1 - x0) * t - nx * -inset;
          const lz = z0 + (z1 - z0) * t - nz * -inset;
          const w = toWorld(s, lx, lz, yaw);
          if (walls.some((wall) => inside(wall, w.x, w.z, 0.2))) continue;
          const sc = 0.7 + rng() * 0.6;
          mats.push(
            Matrix.Compose(
              new Vector3(sc, sc * (0.8 + rng() * 0.5), sc),
              Quaternion.FromEulerAngles(0, rng() * Math.PI, 0),
              new Vector3(w.x, top, w.z),
            ),
          );
        }
      }
    }
    if (mats.length === 0) {
      card.dispose();
      return;
    }
    const buf = new Float32Array(mats.length * 16);
    mats.forEach((m, i) => {
      m.copyToArray(buf, i * 16);
    });
    card.thinInstanceSetBuffer("matrix", buf, 16, true);
    card.receiveShadows = true;
    this.grassMesh = card;
  }

  /** Two crossed cards with painted blades (alpha-tested), 0.6 m wide, 0.45 m tall. */
  private tuftCard(): Mesh {
    const tex = new DynamicTexture("grass-tuft", { width: 128, height: 128 }, this.scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 128, 128);
    const greens = ["#6f7a4a", "#5d6a40", "#8a8a5a", "#7b8455", "#9a9062"];
    const r = createRng(77);
    for (let b = 0; b < 14; b++) {
      const x = 16 + r() * 96;
      const h = 60 + r() * 60;
      const lean = (r() - 0.5) * 40;
      ctx.strokeStyle = greens[b % greens.length] as string;
      ctx.lineWidth = 3 + r() * 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, 128);
      ctx.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h);
      ctx.stroke();
    }
    tex.update();
    tex.hasAlpha = true;
    const mat = makeMaterial(this.scene, "grass-card", "#ffffff");
    mat.diffuseTexture = tex;
    mat.useAlphaFromDiffuseTexture = false;
    mat.backFaceCulling = false;
    mat.alphaCutOff = 0.4;
    mat.specularColor = Color3.Black();
    const a = CreatePlane("tuftA", { width: 0.6, height: 0.45 }, this.scene);
    const b = CreatePlane("tuftB", { width: 0.6, height: 0.45 }, this.scene);
    b.rotation.y = Math.PI / 2;
    for (const p of [a, b]) p.position.y = 0.22;
    const card = Mesh.MergeMeshes([a, b], true, true) as Mesh;
    card.name = "grass";
    card.material = mat;
    card.isPickable = false;
    return card;
  }

  // --- Lanterns and standing stones on ledge corners ---------------------------------------

  private corners(grounds: Solid[], walls: Solid[], nodes: Vec3[], rng: () => number) {
    const kit = new Kit(this.scene, "decor");
    const wood = kit.textured("wood", "#b9a184", 0.5);
    const iron = kit.paint("#3b3532");
    // Fire glows by itself (emissive only): warm orange, not a white blob under the toon light.
    const fire = kit.paint("#000000", "#ff8c32");
    const stoneMat = kit.textured("rock", "#b3aca2", 0.7);
    // A stone band carved with the same knotwork the heroes' clothes wear.
    const knot = kit.paint("#ffffff").clone("decor-knot");
    knot.diffuseTexture = ornamentCloth(this.scene, "decor-knot", "#8f877c", "#d8cdb6", 31);
    let n = 0;
    for (const s of grounds) {
      if (s.size.x * s.size.z < 60) continue;
      const top = s.pos.y + s.size.y / 2;
      const yaw = ((s.rot?.[1] ?? 0) * Math.PI) / 180;
      const hx = s.size.x / 2 - 0.7;
      const hz = s.size.z / 2 - 0.7;
      for (const [cx, cz] of [
        [-hx, -hz],
        [hx, -hz],
        [hx, hz],
        [-hx, hz],
      ] as const) {
        if (rng() < 0.5) continue;
        const w = toWorld(s, cx, cz, yaw);
        // Keep off the paths and out of walls.
        if (nodes.some((p) => Math.hypot(p.x - w.x, p.z - w.z) < 2.5)) continue;
        if (walls.some((wall) => inside(wall, w.x, w.z, 0.5))) continue;
        const root = kit.node(`corner${n++}`, null, w.x, top, w.z);
        if (n % 2 === 0) {
          // Lantern on a post: warm flame in an iron cage.
          kit.add(kit.cyl(0.07, 0.09, 1.5, 5), wood, root, 0, 0.75, 0);
          kit.add(kit.box(0.34, 0.06, 0.34), iron, root, 0, 1.52, 0);
          for (const [bx, bz] of [
            [-0.14, -0.14],
            [0.14, -0.14],
            [0.14, 0.14],
            [-0.14, 0.14],
          ] as const)
            kit.add(kit.box(0.03, 0.36, 0.03), iron, root, bx, 1.72, bz);
          kit.add(kit.cyl(0.02, 0.2, 0.14, 4), iron, root, 0, 1.97, 0);
          const flame = kit.add(kit.blob(0.07, 0.12, 0.07), fire, root, 0, 1.7, 0);
          this.flames.push({ mesh: flame, base: flame.scaling.clone() });
        } else {
          // A standing stone with a carved knot band.
          const h = 1.2 + rng() * 0.7;
          const stone = kit.add(kit.box(0.55, h, 0.4), stoneMat, root, 0, h / 2, 0);
          stone.rotation.y = rng() * Math.PI;
          stone.rotation.z = (rng() - 0.5) * 0.12;
          const band = kit.add(kit.box(0.57, 0.22, 0.42), knot, stone, 0, h * 0.18, 0);
          band.rotation.y = 0;
        }
      }
    }
    const flames = new Set(this.flames.map((f) => f.mesh));
    mergeByMaterial(
      kit.meshes.filter((m) => !flames.has(m)),
      "decor",
    );
    for (const f of flames) f.isPickable = false;
  }

  // --- Far view ------------------------------------------------------------------------------

  /** Tall weathered stacks in the sea, clear of the level, all round it. */
  private stacks(solids: Solid[], seaY: number, rng: () => number) {
    const kit = new Kit(this.scene, "stack");
    const rock = kit.textured("rock", "#9c958c", 0.35);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const s of solids) {
      minX = Math.min(minX, s.pos.x);
      maxX = Math.max(maxX, s.pos.x);
      minZ = Math.min(minZ, s.pos.z);
      maxZ = Math.max(maxZ, s.pos.z);
    }
    const pad = 35;
    let placed = 0;
    for (let tries = 0; tries < 4000 && placed < 90; tries++) {
      const x = minX - pad + rng() * (maxX - minX + 2 * pad);
      const z = minZ - pad + rng() * (maxZ - minZ + 2 * pad);
      // Some water between a stack and the level, but near enough to be seen from the path.
      if (solids.some((s) => inside(s, x, z, 5))) continue;
      if (!solids.some((s) => inside(s, x, z, 22))) continue;
      const r = 1.2 + rng() * 2.6;
      // A stack between the camera and the level must not hide the path: the iso camera looks
      // along +X+Z, down at 35°, so a stack h tall covers about 1.4 h of ground behind it.
      // Keep it short enough to clear the first piece of level in that direction.
      let h = 5 + rng() * 14;
      for (let t = r; t < h * VIEW_REACH; t += 1) {
        if (solids.some((s) => inside(s, x + VIEW.x * t, z + VIEW.z * t, 1))) {
          h = Math.min(h, (t - r) / VIEW_REACH);
          break;
        }
      }
      if (h < 3) continue;
      const root = kit.node(`stack${placed++}`, null, x, seaY - 1, z);
      const segs = 2 + Math.floor(rng() * 2);
      let y = 0;
      let rr = r;
      for (let i = 0; i < segs; i++) {
        const sh = h / segs;
        const top = rr * (0.7 + rng() * 0.2);
        const m = kit.add(
          kit.cyl(top, rr, sh, 6),
          rock,
          root,
          (rng() - 0.5) * 0.4,
          y + sh / 2,
          (rng() - 0.5) * 0.4,
        );
        m.rotation.y = rng() * Math.PI;
        y += sh;
        rr = top;
      }
      // A tuft of green on top.
      kit.add(kit.blob(rr * 1.6, 0.4, rr * 1.6), kit.paint("#6a7348"), root, 0, y, 0);
    }
    mergeByMaterial(kit.meshes, "stacks");
  }

  private makeGulls(rng: () => number) {
    const kit = new Kit(this.scene, "gull");
    const white = kit.paint("#ece6da");
    const tip = kit.paint("#4a4846");
    for (let i = 0; i < 5; i++) {
      const node = kit.node(`gull${i}`, null);
      const wings: TransformNode[] = [];
      for (const side of [-1, 1]) {
        const pivot = kit.node(`gull${i}-w${side}`, node);
        const w = kit.add(kit.box(0.7, 0.03, 0.18), white, pivot, side * 0.35, 0, 0);
        kit.add(kit.box(0.18, 0.031, 0.17), tip, w, side * 0.3, 0, 0);
        wings.push(pivot);
      }
      kit.add(kit.box(0.12, 0.08, 0.32), white, node, 0, 0, 0);
      this.gulls.push({
        node,
        wings,
        phase: rng() * Math.PI * 2,
        radius: 6 + rng() * 9,
        speed: 0.12 + rng() * 0.1,
      });
    }
    for (const m of kit.meshes) m.isPickable = false;
  }
}

/** Static meshes sharing a material become one mesh (fewer draw calls). */
function mergeByMaterial(meshes: Mesh[], name: string) {
  // Free every mesh from its parent first (keeping where it is): merging a group disposes its
  // meshes, and a disposed parent would take a child of another group with it.
  for (const m of meshes) m.setParent(null);
  const groups = new Map<unknown, Mesh[]>();
  for (const m of meshes) {
    const list = groups.get(m.material) ?? [];
    list.push(m);
    groups.set(m.material, list);
  }
  let i = 0;
  for (const list of groups.values()) {
    const merged = list.length > 1 ? Mesh.MergeMeshes(list, true, true) : list[0];
    if (!merged) continue;
    merged.name = `${name}-${i++}`;
    merged.isPickable = false;
    merged.receiveShadows = true;
    merged.freezeWorldMatrix();
  }
}

function isTilted(s: Solid) {
  return s.rot !== undefined && (s.rot[0] !== 0 || s.rot[2] !== 0);
}

/** Ground: a block standing up from the cliff foot (its sides are drops). */
function isGround(s: Solid) {
  return !isTilted(s) && s.pos.y - s.size.y / 2 <= CLIFF_FOOT + 0.01;
}

/** A point in a solid's own top frame → world (x, z). */
function toWorld(s: Solid, lx: number, lz: number, yaw: number) {
  const c = Math.cos(yaw);
  const sn = Math.sin(yaw);
  return { x: s.pos.x + lx * c + lz * sn, z: s.pos.z - lx * sn + lz * c };
}

/** Is world (x, z) within `pad` m of a solid's footprint? */
/** Where the iso camera looks, on the ground plane. */
const VIEW = { x: Math.SQRT1_2, z: Math.SQRT1_2 };
/** Ground covered behind something, per metre of its height (1 / tan 35.26°). */
const VIEW_REACH = Math.SQRT2;

function inside(s: Solid, x: number, z: number, pad: number) {
  const yaw = ((s.rot?.[1] ?? 0) * Math.PI) / 180;
  const dx = x - s.pos.x;
  const dz = z - s.pos.z;
  const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  return Math.abs(lx) <= s.size.x / 2 + pad && Math.abs(lz) <= s.size.z / 2 + pad;
}
