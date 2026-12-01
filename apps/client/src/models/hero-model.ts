import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { type HeroId, heroes } from "@cg/shared";
import { ornamentCloth } from "./ornament.ts";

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
  legL: TransformNode;
  legR: TransformNode;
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

  // Legs: pivot at the hip, hanging down; a dark boot at the bottom.
  const leg = (side: number) => {
    const pivot = node(side < 0 ? "legL" : "legR", hips, side * b.hipW, 0, 0);
    const thigh = add(cyl("leg", b.legR, b.legR * 0.85, b.leg * 0.75), plain, pivot);
    thigh.position.y = -b.leg * 0.375;
    const boot = add(cyl("boot", b.legR * 0.95, b.legR * 1.15, b.leg * 0.3), dark, pivot);
    boot.position.set(0, -b.leg * 0.85, b.legR * 0.25);
    return pivot;
  };
  const legL = leg(-1);
  const legR = leg(1);

  // Torso: a tapered tunic (with the ornament band) and a belt.
  const torso = node("torso", hips, 0, 0, 0);
  const tunic = add(cyl("tunic", b.chestR, b.waistR * 1.08, b.torso, 8), cloth, torso);
  tunic.position.y = b.torso / 2;
  const belt = add(cyl("belt", b.waistR * 1.1, b.waistR * 1.12, b.torso * 0.1, 8), dark, torso);
  belt.position.y = b.torso * 0.12;

  // Arms: pivot at the shoulder, hanging down, hands at the end.
  const arm = (side: number) => {
    const pivot = node(side < 0 ? "armL" : "armR", torso, side * b.shoulderW, b.torso * 0.92, 0);
    const sleeve = add(cyl("arm", b.armR, b.armR * 0.85, b.arm * 0.8), plain, pivot);
    sleeve.position.y = -b.arm * 0.4;
    const hand = add(CreateSphere("hand", { diameter: b.armR * 2.2, segments: 3 }, scene), skin, pivot);
    hand.position.y = -b.arm * 0.88;
    return pivot;
  };
  const armL = arm(-1);
  const armR = arm(1);

  // Head with dot eyes (naive style).
  const head = node("head", torso, 0, b.torso + b.head * 0.9, 0);
  add(CreateSphere("head", { diameter: b.head * 2, segments: 4 }, scene), skin, head);
  for (const side of [-1, 1]) {
    const eye = add(CreateSphere("eye", { diameter: b.head * 0.28, segments: 2 }, scene), ink, head);
    eye.position.set(side * b.head * 0.38, b.head * 0.1, b.head * 0.88);
  }

  let sway: TransformNode | null = null;
  if (hero === "rubfir") {
    // Shoulder plates, a heavy left gauntlet (the right one is the weapon), a plume.
    for (const side of [-1, 1]) {
      const pad = add(CreateBox("pad", { width: 0.34, height: 0.16, depth: 0.42 }, scene), trim, torso);
      pad.position.set(side * b.shoulderW, b.torso * 0.97, 0);
      pad.rotation.z = side * -0.25;
    }
    const fist = add(CreateBox("fist", { width: 0.42, height: 0.42, depth: 0.5 }, scene), trim, armL);
    fist.position.y = -b.arm * 0.95;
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

  return { root, hips, torso, head, armL, armR, legL, legR, sway, meshes, materials, height };
}

/** What the hero is doing this frame, for the rig's pose. */
export interface RigPose {
  /** Horizontal speed, m/s. */
  speed: number;
  /** Vertical speed, m/s (positive = rising). */
  vy: number;
  grounded: boolean;
  /** Seconds since the last swing (big = none). */
  attackT: number;
  charging: boolean;
  rolling: boolean;
  pounding: boolean;
  dashing: boolean;
  downed: boolean;
}

/** Poses the rig: running, jumping, swinging, curled into a ball, lying down. */
export class RigAnimator {
  private phase = 0;
  private time = 0;

  constructor(private rig: HeroRig) {}

  update(p: RigPose, dt: number) {
    const r = this.rig;
    this.time += dt;
    const run = Math.min(1, p.speed / 6);
    this.phase += dt * (4 + p.speed * 1.4);
    const s = Math.sin(this.phase);
    const swing = run * 0.75;
    let legL = s * swing;
    let legR = -s * swing;
    let armL = -s * swing * 0.8;
    let armR = s * swing * 0.8;
    let lean = run * 0.18;
    let bob = p.grounded ? Math.abs(Math.cos(this.phase)) * run * 0.06 : 0;
    // Idle breathing.
    bob += Math.sin(this.time * 2.2) * 0.012 * (1 - run);

    if (!p.grounded && !p.downed) {
      // In the air: knees up while rising, legs reaching down while falling, arms out.
      const up = Math.max(-1, Math.min(1, p.vy / 8));
      legL = -0.5 * up - 0.2;
      legR = 0.3 * up + 0.2;
      armL = -1.2 - 0.3 * up;
      armR = -1.2 - 0.3 * up;
      lean = 0.1;
    }
    if (p.pounding) {
      legL = legR = -0.9;
      armL = armR = -2.6;
      lean = 0.3;
    }
    if (p.dashing) {
      legL = 0.6;
      legR = -0.3;
      armL = armR = 0.9;
      lean = 0.7;
    }
    if (p.charging || p.rolling) {
      // Curled up into a ball.
      legL = legR = -1.4;
      armL = armR = -1.6;
      lean = 0.9;
      bob = 0;
    }
    // The weapon arm follows the swing.
    if (p.attackT < 0.25 && !p.charging && !p.rolling) {
      const k = Math.sin((p.attackT / 0.25) * Math.PI);
      armR = -1.5 * k + armR * (1 - k);
      lean += 0.15 * k;
    }
    if (p.downed) {
      legL = legR = 0;
      armL = -0.3;
      armR = 0.3;
      lean = 0;
      bob = 0;
    }
    r.legL.rotation.x = legL;
    r.legR.rotation.x = legR;
    r.armL.rotation.x = armL;
    r.armR.rotation.x = armR;
    r.armL.rotation.z = -0.12;
    r.armR.rotation.z = 0.12;
    r.torso.rotation.x = lean;
    r.hips.position.y = this.hipBase() + bob;
    if (r.sway) r.sway.rotation.x = -run * 0.35 + Math.sin(this.time * 3) * 0.05 - Math.max(0, p.vy) * 0.03;
  }

  private base: number | null = null;
  private hipBase(): number {
    if (this.base === null) this.base = this.rig.hips.position.y;
    return this.base;
  }
}
