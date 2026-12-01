import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { VertexBuffer } from "@babylonjs/core/Meshes/buffer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { type HeroId, heroes } from "@cg/shared";
import { ornamentCloth } from "./ornament.ts";
import type { Pose } from "./pose.ts";

/**
 * Low-poly heroes built from faceted primitives (SPEC-0006 step 2), after the author's
 * sketches: Rubfir tallest, burgundy, huge gauntlets; Nevetes smallest, pink, round helmet
 * and shield; Erl thinnest, pale blue, a long hood; Emi wide and short, a broad hat and whip.
 * Each has an ornament band painted on the tunic. Local +Z is forward; the origin is the
 * centre of the hero's capsule (feet at -height / 2).
 */
export interface HeroRig {
  root: TransformNode;
  hips: TransformNode;
  torso: TransformNode;
  head: TransformNode;
  armL: TransformNode;
  armR: TransformNode;
  elbowL: TransformNode;
  elbowR: TransformNode;
  legL: TransformNode;
  legR: TransformNode;
  kneeL: TransformNode;
  kneeR: TransformNode;
  /** Face (SPEC-0009): eyes (scaled to blink), brows, the "×" eyes of a knocked-out hero. */
  eyes: Mesh[];
  brows: TransformNode[];
  crossEyes: TransformNode;
  /** Stars circling the head while knocked out. */
  stars: TransformNode;
  /** Hood, cloak or plume: sways with movement. */
  sway: TransformNode | null;
  meshes: Mesh[];
  materials: StandardMaterial[];
  height: number;
}

/** Body measurements, metres. */
interface Build {
  leg: number;
  legR: number;
  hipW: number;
  torso: number;
  waistR: number;
  chestR: number;
  shoulderW: number;
  arm: number;
  armR: number;
  head: number;
}

const BUILDS: Record<HeroId, Build> = {
  rubfir: {
    leg: 0.92,
    legR: 0.14,
    hipW: 0.17,
    torso: 0.86,
    waistR: 0.3,
    chestR: 0.44,
    shoulderW: 0.52,
    arm: 0.86,
    armR: 0.12,
    head: 0.21,
  },
  nevetes: {
    leg: 0.3,
    legR: 0.1,
    hipW: 0.12,
    torso: 0.38,
    waistR: 0.27,
    chestR: 0.3,
    shoulderW: 0.3,
    arm: 0.32,
    armR: 0.08,
    head: 0.24,
  },
  erl: {
    leg: 0.8,
    legR: 0.075,
    hipW: 0.09,
    torso: 0.62,
    waistR: 0.16,
    chestR: 0.2,
    shoulderW: 0.25,
    arm: 0.66,
    armR: 0.06,
    head: 0.14,
  },
  emi: {
    leg: 0.5,
    legR: 0.15,
    hipW: 0.2,
    torso: 0.6,
    waistR: 0.48,
    chestR: 0.44,
    shoulderW: 0.5,
    arm: 0.5,
    armR: 0.12,
    head: 0.19,
  },
};

/** Muted, "dusty" version of a colour (CLAUDE.md palette). */
function dusty(hex: string, k = 0.82): Color3 {
  const c = Color3.FromHexString(hex);
  const grey = (c.r + c.g + c.b) / 3;
  return new Color3(c.r * k + grey * (1 - k), c.g * k + grey * (1 - k), c.b * k + grey * (1 - k)).scale(0.95);
}

export function buildHeroRig(scene: Scene, hero: HeroId, height: number): HeroRig {
  const def = heroes[hero];
  const b = BUILDS[hero];
  const meshes: Mesh[] = [];
  const materials: StandardMaterial[] = [];
  const mat = (name: string, color: Color3) => {
    const m = new StandardMaterial(`${hero}-${name}`, scene);
    m.diffuseColor = color;
    m.specularColor = Color3.Black();
    materials.push(m);
    return m;
  };
  const body = dusty(def.color);
  const trimColor = body.scale(0.55);
  const lightTrim = Color3.Lerp(body, new Color3(0.95, 0.9, 0.78), 0.55);
  const cloth = mat("cloth", Color3.White());
  cloth.diffuseTexture = ornamentCloth(
    scene,
    `${hero}-ornament`,
    body.toHexString(),
    lightTrim.toHexString(),
    hero.length * 977,
  );
  const plain = mat("plain", body);
  const trim = mat("trim", trimColor);
  const skin = mat("skin", Color3.FromHexString("#dcbf9f"));
  const dark = mat("dark", Color3.FromHexString("#3a2f2b"));
  const ink = mat("ink", Color3.FromHexString("#1f1915"));

  const node = (name: string, parent: TransformNode, x = 0, y = 0, z = 0) => {
    const n = new TransformNode(`${hero}-${name}`, scene);
    n.parent = parent;
    n.position.set(x, y, z);
    return n;
  };
  const add = (m: Mesh, material: StandardMaterial, parent: TransformNode) => {
    m.parent = parent;
    m.material = material;
    m.convertToFlatShadedMesh();
    meshes.push(m);
    return m;
  };
  const cyl = (name: string, top: number, bottom: number, h: number, sides = 6) =>
    CreateCylinder(
      name,
      { diameterTop: top * 2, diameterBottom: bottom * 2, height: h, tessellation: sides },
      scene,
    );

  const root = new TransformNode(`${hero}-rig`, scene);
  const feetY = -height / 2;
  const hips = node("hips", root, 0, feetY + b.leg, 0);

  // Legs: pivot at the hip, a knee halfway (SPEC-0009), a dark boot at the bottom.
  const leg = (side: number) => {
    const pivot = node(side < 0 ? "legL" : "legR", hips, side * b.hipW, 0, 0);
    const thigh = add(cyl("thigh", b.legR, b.legR * 0.9, b.leg * 0.5), plain, pivot);
    thigh.position.y = -b.leg * 0.25;
    const knee = node(side < 0 ? "kneeL" : "kneeR", pivot, 0, -b.leg * 0.5, 0);
    const shin = add(cyl("shin", b.legR * 0.9, b.legR * 0.8, b.leg * 0.32), plain, knee);
    shin.position.y = -b.leg * 0.16;
    const boot = add(cyl("boot", b.legR * 0.95, b.legR * 1.15, b.leg * 0.3), dark, knee);
    boot.position.set(0, -b.leg * 0.35, b.legR * 0.25);
    return { pivot, knee };
  };
  const { pivot: legL, knee: kneeL } = leg(-1);
  const { pivot: legR, knee: kneeR } = leg(1);

  // Torso: a tapered tunic (with the ornament band) and a belt.
  const torso = node("torso", hips, 0, 0, 0);
  const tunic = add(cyl("tunic", b.chestR, b.waistR * 1.08, b.torso, 8), cloth, torso);
  tunic.position.y = b.torso / 2;
  const belt = add(cyl("belt", b.waistR * 1.1, b.waistR * 1.12, b.torso * 0.1, 8), dark, torso);
  belt.position.y = b.torso * 0.12;

  // Arms: pivot at the shoulder, an elbow halfway (SPEC-0009), hands at the end.
  const arm = (side: number) => {
    const pivot = node(side < 0 ? "armL" : "armR", torso, side * b.shoulderW, b.torso * 0.92, 0);
    const upper = add(cyl("upperArm", b.armR, b.armR * 0.9, b.arm * 0.46), plain, pivot);
    upper.position.y = -b.arm * 0.23;
    const elbow = node(side < 0 ? "elbowL" : "elbowR", pivot, 0, -b.arm * 0.46, 0);
    const fore = add(cyl("foreArm", b.armR * 0.9, b.armR * 0.8, b.arm * 0.36), plain, elbow);
    fore.position.y = -b.arm * 0.18;
    const hand = add(CreateSphere("hand", { diameter: b.armR * 2.2, segments: 3 }, scene), skin, elbow);
    hand.position.y = -b.arm * 0.42;
    return { pivot, elbow };
  };
  const { pivot: armL, elbow: elbowL } = arm(-1);
  const { pivot: armR, elbow: elbowR } = arm(1);

  // Head with dot eyes (naive style), brows above them; crosses and stars for a knock-out.
  const head = node("head", torso, 0, b.torso + b.head * 0.9, 0);
  add(CreateSphere("head", { diameter: b.head * 2, segments: 4 }, scene), skin, head);
  const eyes: Mesh[] = [];
  const brows: TransformNode[] = [];
  const crossEyes = node("crossEyes", head);
  for (const side of [-1, 1]) {
    const eye = add(CreateSphere("eye", { diameter: b.head * 0.28, segments: 2 }, scene), ink, head);
    eye.position.set(side * b.head * 0.38, b.head * 0.1, b.head * 0.88);
    eyes.push(eye);
    // Pivot at the brow's outer end: turning it lowers or raises the inner end.
    const brow = node(side < 0 ? "browL" : "browR", head, side * b.head * 0.58, b.head * 0.4, b.head * 0.82);
    const bar = add(
      CreateBox("brow", { width: b.head * 0.34, height: b.head * 0.07, depth: b.head * 0.06 }, scene),
      ink,
      brow,
    );
    bar.position.x = -side * b.head * 0.17;
    brows.push(brow);
    for (const turn of [-1, 1]) {
      const stroke = add(
        CreateBox("cross", { width: b.head * 0.34, height: b.head * 0.07, depth: b.head * 0.05 }, scene),
        ink,
        crossEyes,
      );
      stroke.position.set(side * b.head * 0.38, b.head * 0.1, b.head * 0.95);
      stroke.rotation.z = (turn * Math.PI) / 4;
    }
  }
  crossEyes.setEnabled(false);
  const stars = node("stars", head, 0, b.head * 1.6, 0);
  const starMat = mat("star", Color3.FromHexString("#e8c35a"));
  starMat.emissiveColor = Color3.FromHexString("#5a4310");
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const star = add(CreateSphere("star", { diameter: 0.11, segments: 1 }, scene), starMat, stars);
    star.position.set(Math.cos(a) * b.head * 1.1, 0, Math.sin(a) * b.head * 1.1);
    star.scaling.set(1, 0.45, 1);
  }
  stars.setEnabled(false);

  let sway: TransformNode | null = null;
  if (hero === "rubfir") {
    // Shoulder plates, a heavy left gauntlet (the right one is the weapon), a plume.
    for (const side of [-1, 1]) {
      const pad = add(CreateBox("pad", { width: 0.34, height: 0.16, depth: 0.42 }, scene), trim, torso);
      pad.position.set(side * b.shoulderW, b.torso * 0.97, 0);
      pad.rotation.z = side * -0.25;
    }
    const fist = add(CreateBox("fist", { width: 0.42, height: 0.42, depth: 0.5 }, scene), trim, elbowL);
    fist.position.y = -b.arm * 0.49;
    const hair = add(cyl("hair", b.head * 0.95, b.head * 1.05, b.head * 0.7), dark, head);
    hair.position.set(0, b.head * 0.35, -b.head * 0.25);
    sway = node("plume", head, 0, b.head * 0.9, -b.head * 0.2);
    const plume = add(cyl("plume", 0.02, 0.09, 0.5, 4), trim, sway);
    plume.position.y = 0.2;
    plume.rotation.x = -0.6;
  } else if (hero === "nevetes") {
    // A round helmet with a little knob, and a big head under it.
    const helm = add(
      CreateSphere("helm", { diameter: b.head * 2.25, segments: 4, slice: 0.55 }, scene),
      trim,
      head,
    );
    helm.position.y = b.head * 0.05;
    const knob = add(CreateSphere("knob", { diameter: 0.1, segments: 2 }, scene), dark, head);
    knob.position.y = b.head * 1.2;
  } else if (hero === "erl") {
    // A long pointed hood and a cloak down the back.
    const hood = add(cyl("hood", 0, b.head * 1.25, b.head * 3.2, 6), trim, head);
    hood.position.set(0, b.head * 1.1, -b.head * 0.35);
    hood.rotation.x = -0.35;
    sway = node("cloak", torso, 0, b.torso * 0.95, -b.chestR * 0.9);
    const cape = add(
      CreateBox("cloak", { width: b.shoulderW * 2.2, height: b.torso + b.leg * 0.6, depth: 0.04 }, scene),
      trim,
      sway,
    );
    cape.position.y = -(b.torso + b.leg * 0.6) / 2;
  } else {
    // A broad flat hat with a crown, and the whip coiled at the belt.
    const brim = add(cyl("brim", b.head * 2.6, b.head * 2.6, 0.05, 10), trim, head);
    brim.position.y = b.head * 0.7;
    const crown = add(cyl("crown", b.head * 0.85, b.head * 1.0, b.head * 0.8, 8), trim, head);
    crown.position.y = b.head * 1.1;
    const coil = add(
      CreateTorus("coil", { diameter: 0.32, thickness: 0.06, tessellation: 10 }, scene),
      dark,
      torso,
    );
    coil.position.set(b.waistR * 1.05, b.torso * 0.15, 0.05);
    coil.rotation.z = Math.PI / 2;
  }

  // Fewer draw calls (SPEC-0009): on each joint, the plain-coloured parts become one mesh that
  // carries its colours per vertex. The ornament cloth, the eyes, brows, crosses and stars keep
  // their own meshes (they have a texture, blink, turn or show and hide on their own).
  const keep = new Set<unknown>([...eyes, ...stars.getChildMeshes(), ...crossEyes.getChildMeshes()]);
  for (const b of brows) for (const m of b.getChildMeshes()) keep.add(m);
  const flat = mat("flat", Color3.White());
  const groups = new Map<TransformNode, Mesh[]>();
  for (const m of meshes) {
    if (keep.has(m) || m.material === cloth || !m.parent) continue;
    const parent = m.parent as TransformNode;
    groups.set(parent, [...(groups.get(parent) ?? []), m]);
  }
  root.computeWorldMatrix(true);
  for (const n of root.getChildTransformNodes(false)) n.computeWorldMatrix(true);
  for (const [parent, list] of groups) {
    for (const m of list) {
      const c = (m.material as StandardMaterial).diffuseColor;
      const colors = new Float32Array(m.getTotalVertices() * 4);
      for (let i = 0; i < colors.length; i += 4) colors.set([c.r, c.g, c.b, 1], i);
      m.setVerticesData(VertexBuffer.ColorKind, colors);
      m.computeWorldMatrix(true);
    }
    const merged = Mesh.MergeMeshes(list, true, true);
    if (!merged) continue;
    merged.name = `${hero}-${parent.name}-parts`;
    merged.material = flat;
    merged.setParent(parent);
    for (const m of list) meshes.splice(meshes.indexOf(m), 1);
    meshes.push(merged);
  }
  // Materials only the merged parts used are no longer needed on the GPU.
  for (const m of [plain, trim, dark, skin]) {
    if (!meshes.some((x) => x.material === m)) {
      materials.splice(materials.indexOf(m), 1);
      m.dispose();
    }
  }

  return {
    root,
    hips,
    torso,
    head,
    armL,
    armR,
    elbowL,
    elbowR,
    legL,
    legR,
    kneeL,
    kneeR,
    eyes,
    brows,
    crossEyes,
    stars,
    sway,
    meshes,
    materials,
    height,
  };
}

/**
 * Puts a pose (SPEC-0009, see pose.ts) on the rig's joints. `t` (seconds) spins the stars.
 * Squash, flip and lying are left to the caller, who owns the hero's root transform.
 */
export function applyPose(r: HeroRig, p: Pose, t: number) {
  r.legL.rotation.x = p.hipL;
  r.legR.rotation.x = p.hipR;
  r.kneeL.rotation.x = p.kneeL;
  r.kneeR.rotation.x = p.kneeR;
  r.armL.rotation.set(p.shoulderL, 0, -p.armOutL);
  r.armR.rotation.set(p.shoulderR, 0, p.armOutR);
  r.elbowL.rotation.x = p.elbowL;
  r.elbowR.rotation.x = p.elbowR;
  r.torso.rotation.x = p.lean;
  r.head.rotation.y = p.headYaw;
  r.hips.position.y = hipRest(r) + p.bob;
  if (r.sway) r.sway.rotation.x = p.sway;
  const x = p.face === "x";
  for (const e of r.eyes) {
    e.setEnabled(!x);
    e.scaling.y = Math.max(0.1, p.eyes);
  }
  r.crossEyes.setEnabled(x);
  // Brows: inner ends down for a frown, up when scared.
  r.brows.forEach((b, i) => {
    const side = i === 0 ? -1 : 1;
    b.rotation.z = side * 0.45 * p.brow;
  });
  r.stars.setEnabled(p.stars);
  r.stars.rotation.y = t * 4;
}

/**
 * The whole figure's transform for a pose: squash and stretch keeping the volume, lying on
 * the back down to the ground, a somersault (`flip`) and the rolling tumble (`roll`).
 * `radius`: the capsule's, so a lying hero rests on the ground.
 */
export function placeRoot(r: HeroRig, p: Pose, radius: number, roll: number) {
  const wide = 1 / Math.sqrt(p.squash);
  r.root.scaling.set(wide, p.squash, wide);
  const lie = p.lying / (Math.PI / 2);
  r.root.position.y = -(r.height / 2) * (1 - p.squash) - lie * (r.height / 2 - radius);
  r.root.rotation.x = roll + p.flip - p.lying;
}

const restHips = new WeakMap<HeroRig, number>();
function hipRest(r: HeroRig): number {
  let y = restHips.get(r);
  if (y === undefined) {
    y = r.hips.position.y;
    restHips.set(r, y);
  }
  return y;
}
