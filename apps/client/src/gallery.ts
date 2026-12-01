import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { Scene } from "@babylonjs/core/scene";
import { HERO_IDS, type HeroId, heroes } from "@cg/shared";
import { heroFeet } from "./hero-view.ts";
import { makeMaterial } from "./level-view.ts";
import { applyPose, buildHeroRig, placeRoot } from "./models/hero-model.ts";
import { type PoseInput, PoseState, poseFor } from "./models/pose.ts";

/**
 * Pose gallery (SPEC-0009): the four heroes side by side, playing one move over and over, so
 * the author can look at each of them closely without playing the level. `gallery.html`.
 */

const REST: Omit<PoseInput, "hero"> = {
  speed: 0,
  vy: 0,
  grounded: true,
  attackT: 99,
  charging: false,
  rolling: false,
  pounding: false,
  dashing: false,
  downed: false,
  hurtT: 99,
  upT: 99,
  landT: 99,
  landImpact: 0,
  jumpT: 99,
  airJumpT: 99,
  idleT: 0,
  won: false,
};

/** A move: its length (it loops) and what the hero is doing `t` seconds into it. */
interface Move {
  label: string;
  length: number;
  at: (t: number, hero: HeroId) => Partial<PoseInput>;
}

const jumpArc = (t: number): Partial<PoseInput> => {
  const T = 0.9;
  if (t < T) return { grounded: false, vy: 11 - 24 * t, jumpT: t };
  return { landT: t - T, landImpact: 0.7 };
};

const MOVES: Move[] = [
  { label: "Спокій", length: 4, at: () => ({}) },
  { label: "Біг", length: 3, at: () => ({ speed: 8 }) },
  { label: "Ходьба", length: 3, at: () => ({ speed: 3 }) },
  { label: "Стрибок", length: 1.6, at: jumpArc },
  { label: "Удар", length: 1, at: (t) => ({ attackT: t }) },
  { label: "Удар у русі", length: 1, at: (t) => ({ attackT: t, speed: 7 }) },
  {
    label: "Прийом",
    length: 1.4,
    at: (t, hero) =>
      hero === "rubfir"
        ? t < 0.5
          ? { grounded: false, vy: 8 - 20 * t }
          : t < 0.8
            ? { grounded: false, vy: -20, pounding: true }
            : { landT: t - 0.8, landImpact: 1 }
        : hero === "nevetes"
          ? { grounded: false, vy: 6 - 10 * t, airJumpT: t }
          : hero === "erl"
            ? { grounded: false, dashing: t < 0.6, vy: 0 }
            : { rolling: t < 1, speed: 9 },
  },
  { label: "Заряд спін-дешу", length: 2, at: () => ({ charging: true }) },
  { label: "Удар по герою", length: 1.2, at: (t) => ({ hurtT: t }) },
  { label: "Нокаут", length: 3, at: () => ({ downed: true }) },
  { label: "Підйом", length: 2, at: (t) => (t < 0.8 ? { downed: true } : { upT: t - 0.8 }) },
  { label: "Чекає (5 с без руху)", length: 6, at: (t) => ({ idleT: 5 + t }) },
  { label: "Перемога", length: 4, at: () => ({ won: true }) },
];

const canvas = document.getElementById("view") as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: false });
const scene = new Scene(engine);
scene.clearColor = new Color4(0.17, 0.15, 0.13, 1);
const sky = new HemisphericLight("sky", new Vector3(0, 1, 0), scene);
sky.intensity = 0.7;
sky.groundColor = Color3.FromHexString("#6a5f58");
const sun = new DirectionalLight("sun", new Vector3(-0.6, -0.8, 0.5), scene);
sun.intensity = 1.1;
sun.diffuse = Color3.FromHexString("#ffe2c2");
// From the front, a little to the side and above (the heroes face +Z). `?hero=erl`: one hero, close.
const only = new URLSearchParams(location.search).get("hero");
const shown = HERO_IDS.filter((h) => !only || h === only);
const camera = new ArcRotateCamera(
  "cam",
  Math.PI / 2 - 0.45,
  1.15,
  shown.length > 1 ? 9.5 : 4,
  new Vector3(0, shown.length > 1 ? 0.9 : 1, 0),
  scene,
);
camera.lowerRadiusLimit = 4;
camera.upperRadiusLimit = 20;
camera.attachControl(canvas, true);
const ground = CreateGround("ground", { width: 14, height: 6 }, scene);
ground.material = makeMaterial(scene, "gallery-ground", "#8c7b66");

const figures = shown.map((hero, i) => {
  const height = 2 * heroFeet(hero);
  const rig = buildHeroRig(scene, hero, height);
  const x = (i - (shown.length - 1) / 2) * 2.4;
  const def = heroes[hero];
  return { hero, rig, x, height, radius: def.lookRadius ?? def.capsule.radius, state: new PoseState(hero) };
});
for (const f of figures) {
  f.rig.root.position.set(f.x, f.height / 2, 0);
}

let move = MOVES[0] as Move;
let t = 0;
const bar = document.getElementById("moves") as HTMLElement;
for (const m of MOVES) {
  const b = document.createElement("button");
  b.textContent = m.label;
  b.addEventListener("click", () => {
    move = m;
    t = 0;
    for (const x of bar.children) x.classList.toggle("on", x === b);
  });
  if (m === move) b.classList.add("on");
  bar.appendChild(b);
}

engine.runRenderLoop(() => {
  const dt = Math.min(0.05, engine.getDeltaTime() / 1000);
  t = (t + dt) % move.length;
  for (const f of figures) {
    const pose = poseFor(f.state, { hero: f.hero, ...REST, ...move.at(t, f.hero) }, dt);
    applyPose(f.rig, pose, f.state.time);
    placeRoot(f.rig, pose, f.radius, 0);
    // placeRoot sets y relative to the capsule centre; the gallery has no hero mesh above it.
    f.rig.root.position.x = f.x;
    f.rig.root.position.y += f.height / 2;
  }
  scene.render();
});
addEventListener("resize", () => engine.resize());
