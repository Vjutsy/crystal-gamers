import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Engine } from "@babylonjs/core/Engines/engine";
import { SceneInstrumentation } from "@babylonjs/core/Instrumentation/sceneInstrumentation";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreatePolyhedron } from "@babylonjs/core/Meshes/Builders/polyhedronBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import "@babylonjs/core/Meshes/instancedMesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import {
  BossTips,
  type HeroId,
  heroes,
  initPhysics,
  isHeroId,
  levelById,
  NO_INPUT,
  PhysicsWorld,
  SIM_DT,
  spiritTarget,
  tuning,
} from "@cg/shared";
import { type AudioSettings, loadAudioSettings, SoundDirector, saveAudioSettings } from "./audio/director.ts";
import { RavenView } from "./boss-view.ts";
import { maybeShowDebugPanel } from "./debug-panel.ts";
import { RunnerView } from "./enemy-view.ts";
import { setHeroPortraits } from "./hero-picker.ts";
import { HERO_PARTS_GROUP, HeroView, heroFeet } from "./hero-view.ts";
import { tr } from "./i18n.ts";
import { bindKeyboard, bindMouse, readInput, setAim } from "./input.ts";
import { buildCheckpoints, buildLevel, makeMaterial } from "./level-view.ts";
import { inviteLink, runLobby } from "./lobby.ts";
import { currentLevelId } from "./net.ts";
import { PauseMenu } from "./pause-menu.ts";
import { renderHeroPortraits } from "./portraits.ts";
import { PropView } from "./prop-view.ts";
import { Decor } from "./render/decor.ts";
import { Dust } from "./render/dust.ts";
import { InkPage } from "./render/ink.ts";
import { buildSea, DAYLIGHT } from "./render/look.ts";
import { applyQuality, FpsWatch, loadQuality, type Quality, saveQuality } from "./render/quality.ts";
import { cliffShade, registerToon } from "./render/toon.ts";
import { type Frame, NetSession, type Session, SoloSession } from "./session.ts";
import { SpiritViews } from "./spirit-view.ts";
import { ControlsHint, resetLessons, Tutorial } from "./tutorial.ts";
import { WayArrow } from "./way-arrow.ts";
import { ThrownWeapon } from "./weapon-view.ts";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const $ = (id: string) => document.getElementById(id) as HTMLElement;

// Every material made from here on gets the toon light (SPEC-0006).
registerToon();

const engine = new Engine(canvas, true, { stencil: true }, true);
const scene = new Scene(engine);
const level = levelById(currentLevelId());
const look = level.look ?? DAYLIGHT;
scene.clearColor = Color4.FromHexString(`${look.skyBottom}ff`);

// --- Isometric camera: orthographic, fixed angle, follows a target ----------
const ISO_DIST = 30;
const ISO_HEIGHT = ISO_DIST * Math.tan((35.264 * Math.PI) / 180) * Math.SQRT2; // true isometric tilt
const VIEW_SIZE = 9; // half-height of the visible area in metres
const camOffset = new Vector3(-ISO_DIST, ISO_HEIGHT, -ISO_DIST);
const camera = new FreeCamera("iso", camOffset.clone(), scene);
camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
camera.setTarget(Vector3.Zero());
camera.inputs.clear();
// A tight depth range keeps the depth map precise enough for the ink outlines.
camera.minZ = 1;
camera.maxZ = 160;
const camTarget = Vector3.Zero();

function fitOrtho() {
  const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
  camera.orthoTop = VIEW_SIZE;
  camera.orthoBottom = -VIEW_SIZE;
  camera.orthoLeft = -VIEW_SIZE * aspect;
  camera.orthoRight = VIEW_SIZE * aspect;
}
fitOrtho();

// --- Lights -------------------------------------------------------------------
// From the level's look (time of day): sky fill and one low sun.
const hemi = new HemisphericLight("sky", new Vector3(0, 1, 0), scene);
hemi.intensity = look.ambient.intensity;
hemi.diffuse = Color3.FromHexString(look.ambient.sky);
hemi.groundColor = Color3.FromHexString(look.ambient.ground);
const sunDir = new Vector3(look.sun.dir.x, look.sun.dir.y, look.sun.dir.z).normalize();
const sun = new DirectionalLight("sun", sunDir, scene);
sun.position = sunDir.scale(-70);
sun.intensity = look.sun.intensity;
sun.diffuse = Color3.FromHexString(look.sun.color);
// The shadow map covers only the area around the camera (not the whole level), so its
// texels stay small (~5 cm): across a 250 m level they were ~0.3 m and the toon light turned their
// steps into jagged blocks (on the sea most of all). The sun follows the camera each frame.
const SHADOW_REACH = 36;
const SUN_BACK = 70;
sun.autoUpdateExtends = false;
sun.orthoLeft = -SHADOW_REACH;
sun.orthoRight = SHADOW_REACH;
sun.orthoTop = SHADOW_REACH;
sun.orthoBottom = -SHADOW_REACH;
sun.shadowMinZ = 1;
sun.shadowMaxZ = SUN_BACK * 2;
const SHADOW_MAP = 2048;
const SHADOW_TEXEL = (2 * SHADOW_REACH) / SHADOW_MAP;
// The light's view axes, as Babylon builds them (LookAt with +Y up).
const sunRight = Vector3.Cross(Vector3.Up(), sunDir).normalize();
const sunUp = Vector3.Cross(sunDir, sunRight).normalize();
const shadows = new ShadowGenerator(SHADOW_MAP, sun);
// Soft-edged PCF; ESM lost every shadow once the map got this tight.
shadows.usePercentageCloserFiltering = true;
shadows.bias = 0.005;
shadows.normalBias = 0.02;
// Only casters near the camera go into the shadow map (SPEC-0006 step 6): the sun's box would
// still clip the rest, but each of them was a draw call anyway. Refreshed a few times a second.
const shadowFocus = new Vector3();
let nearCasters: AbstractMesh[] = [];
let nearCastersAge = Number.POSITIVE_INFINITY;
const shadowMap = shadows.getShadowMap();
if (shadowMap)
  shadowMap.getCustomRenderList = (_layer, list) => {
    if (!list) return null;
    if (nearCastersAge++ < 10) return nearCasters;
    nearCastersAge = 0;
    const reach = SHADOW_REACH * 1.5;
    nearCasters = list.filter((m) => {
      const sphere = m.getBoundingInfo().boundingSphere;
      const dx = sphere.centerWorld.x - shadowFocus.x;
      const dz = sphere.centerWorld.z - shadowFocus.z;
      return Math.hypot(dx, dz) - sphere.radiusWorld < reach;
    });
    return nearCasters;
  };

// --- Level: one data source for visuals and physics ------------------------------
// Cliff sides darken down to the sea; a level with no sea keeps its blocks as they are.
cliffShade.seaY = look.sea ? look.sea.y : -1000;
cliffShade.hasSea = Boolean(look.sea);
buildLevel(scene, level, shadows);
if (look.sea) buildSea(scene, look.sea.y);
const wayArrow = new WayArrow(scene, level);
const decor = new Decor(scene, level, look.sea ? look.sea.y : null);
const spiritViews = new SpiritViews(scene);
/** Static facts about the level's props, joined with their live state for the spirit hint. */
const levelProps = level.props ?? [];
const ink = new InkPage(scene, camera, look);
// Quality (SPEC-0006 step 6): the player's choice, else "high" until the game proves too slow.
const chosenQuality = loadQuality();
let quality: Quality = chosenQuality ?? "high";
const qualityParts = { engine, scene, shadows, ink, decor };
applyQuality(quality, qualityParts);
const fpsWatch = chosenQuality === null ? new FpsWatch() : null;
const perf = new SceneInstrumentation(scene);
perf.captureFrameTime = true;
let showFps = new URLSearchParams(location.search).has("fps");
// Draw calls are only counted once the frame is drawn.
let lastDraws = 0;
scene.onAfterRenderObservable.add(() => {
  lastDraws = perf.drawCallsCounter.current;
});
let fpsT = 0;

// --- Crystals ---------------------------------------------------------------------
// Turquoise: one of the palette's two bright accents (the other is warm fire).
const crystalMat = makeMaterial(scene, "crystal", "#3fd6c6");
crystalMat.emissiveColor = Color3.FromHexString("#13544e");
// Crystals are instances of one template (SPEC-0006 step 6): all of them in one draw call. The
// template itself waits far below the world (instances of a hidden source would hide too).
const crystalTemplate = CreatePolyhedron("crystal", { type: 1, size: 0.35 }, scene);
crystalTemplate.material = crystalMat;
crystalTemplate.position.y = -1000;
function crystalInstance(name: string): InstancedMesh {
  const m = crystalTemplate.createInstance(name);
  m.scaling.y = 1.6;
  // A shadow map draws the instances it is given, not those of a source it is given.
  shadows.addShadowCaster(m);
  return m;
}
const crystalMeshes = new Map<number, InstancedMesh>();
(level.crystals ?? []).forEach((pos, id) => {
  const m = crystalInstance(`crystal${id}`);
  m.position.set(pos.x, pos.y, pos.z);
  crystalMeshes.set(id, m);
});
/** Meshes for crystals thrown out by hits, keyed by scattered id. */
const scatteredMeshes = new Map<number, InstancedMesh>();

// --- Training props (SPEC-0003): dummies and crates ------------------------------------
const propViews = (level.props ?? []).map((p, i) => new PropView(scene, shadows, p, i));
/** Totem bolts, by id. */
const boltMeshes = new Map<number, Mesh>();
const boltMat = makeMaterial(scene, "bolt", "#ffb347");
boltMat.emissiveColor.set(0.9, 0.5, 0.1);
const reflectedMat = makeMaterial(scene, "boltBack", "#7fe0ff");
reflectedMat.emissiveColor.set(0.3, 0.8, 1);
/** The Raven Sorcerer and its arena gate (SPEC-0004). */
const ravenView = level.arena ? new RavenView(scene, shadows, level.arena) : null;
/** Seconds the "defeated" banner stays up. */
let bossBannerT = 0;
let lastBossMode = "";
const bossTips = new BossTips();

/** Boss health (and balance, while it flies) at the top of the screen during the fight. */
/** Quality radio buttons in the settings panel. */
function setupQualityPanel(q: Quality, onChange: (q: Quality) => void) {
  for (const el of document.querySelectorAll<HTMLInputElement>('input[name="quality"]')) {
    el.addEventListener("change", () => {
      if (el.checked) onChange(el.value === "low" ? "low" : "high");
    });
  }
  syncQualityPanel(q);
}

function syncQualityPanel(q: Quality) {
  for (const el of document.querySelectorAll<HTMLInputElement>('input[name="quality"]')) {
    el.checked = el.value === q;
  }
}

/** The ⚙ button and its panel: effects and music volume, and mute (also the M key). */
function setupAudioPanel(s: AudioSettings, onChange: (s: AudioSettings) => void) {
  const panel = $("audio-panel");
  $("audio-toggle").addEventListener("click", () => {
    panel.hidden = !panel.hidden;
  });
  const sfx = $("vol-sfx") as HTMLInputElement;
  const music = $("vol-music") as HTMLInputElement;
  const mute = $("vol-mute") as HTMLInputElement;
  const read = () => ({
    sfx: Number(sfx.value) / 100,
    music: Number(music.value) / 100,
    muted: mute.checked,
  });
  for (const el of [sfx, music, mute]) el.addEventListener("input", () => onChange(read()));
  syncAudioPanel(s);
  $("audio-ui").hidden = false;
}

function syncAudioPanel(s: AudioSettings) {
  ($("vol-sfx") as HTMLInputElement).value = String(Math.round(s.sfx * 100));
  ($("vol-music") as HTMLInputElement).value = String(Math.round(s.music * 100));
  ($("vol-mute") as HTMLInputElement).checked = s.muted;
  $("audio-toggle").textContent = s.muted ? "🔇" : "⚙";
}

/** "Spirits: 2 / 5 brought · 1 with you" for the first gate still shut (SPEC-0007). */
function updateSpiritHud(f: Frame, props: { kind: string; part?: number; broken: boolean; count: number }[]) {
  const el = $("spirits");
  let gate: (typeof props)[number] | null = null;
  for (const p of props) {
    if (p.kind !== "spiritGate" || p.broken) continue;
    if (!gate || (p.part ?? 0) < (gate.part ?? 0)) gate = p;
  }
  if (!gate) {
    el.textContent = "";
    return;
  }
  const part = gate.part ?? 0;
  const mine = f.spirits.filter(
    (s) => s.part === part && s.state === "following" && s.carrier === f.myId,
  ).length;
  el.textContent = tr.spirits(gate.count, tuning.spirits.perGate, mine);
}

function updateBossHud(b: Frame["boss"], dt: number) {
  const box = $("boss");
  // Fed every frame (also while waiting), so a wipe starts the tips over.
  const tip = b ? bossTips.update({ mode: b.mode, phase: b.phase, diving: b.diveTo !== null }, dt) : null;
  if (b && b.mode === "dead" && lastBossMode !== "dead" && lastBossMode !== "") bossBannerT = 3;
  lastBossMode = b?.mode ?? "";
  bossBannerT = Math.max(0, bossBannerT - dt);
  const fighting = b !== null && b.mode !== "waiting" && b.mode !== "dead";
  box.hidden = !fighting && bossBannerT <= 0;
  if (box.hidden || !b) return;
  $("boss-name").textContent = fighting ? tr.boss : tr.bossDown;
  $("boss-tip").textContent = tip ? tr.bossTips[tip] : "";
  // The name is big while the fight's opening tip is up: this is the boss.
  $("boss-name").classList.toggle("big", tip === "start");
  $("boss-hp").style.width = `${(100 * b.hp) / Math.max(1, b.maxHp)}%`;
  const bal = $("boss-balance");
  (bal.parentElement as HTMLElement).hidden = !fighting;
  bal.style.width = `${(100 * b.balance) / Math.max(1, b.maxBalance)}%`;
}

/** "Level complete" card (SPEC-0005): shown once the boss is beaten. */
let firstRound: number | null = null;
function updateDone(f: Frame, session: Session) {
  // Online "play again": the server started the level over; reload into it (same seat).
  if (firstRound === null) firstRound = f.round;
  else if (f.round !== firstRound) {
    location.reload();
    return;
  }
  const box = $("done");
  const done = f.finished !== null;
  if (box.hidden !== done) return;
  box.hidden = !done;
  if (!done || f.finished === null) return;
  const secs = Math.floor(f.finished);
  const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const total = level.crystals?.length ?? 0;
  let picked = 0;
  for (let i = 0; i < total; i++) if (f.taken(i)) picked++;
  $("done-title").textContent = tr.done.title;
  $("done-time").textContent = tr.done.time(time);
  $("done-crystals").textContent = tr.done.crystals(picked, total);
  const spirits = f.spirits.filter((s) => s.state === "delivered").length;
  $("done-spirits").textContent = f.spirits.length > 0 ? tr.done.spirits(spirits, f.spirits.length) : "";
  fillTeam(f.team);
  const again = $("done-again") as HTMLButtonElement;
  again.textContent = tr.done.again;
  again.onclick = () => {
    again.disabled = true;
    session.restart();
  };
  const lobby = $("done-lobby") as HTMLButtonElement;
  lobby.textContent = tr.done.lobby;
  lobby.onclick = () => {
    const url = new URL(location.href);
    url.searchParams.delete("room");
    location.href = url.toString();
  };
}

/** Results table (SPEC-0008): who fell, who was knocked out, who got friends back up. */
function fillTeam(team: Frame["team"]) {
  const table = $("done-team");
  table.replaceChildren();
  const row = (cells: string[], head: boolean, me = false) => {
    const tr = document.createElement("tr");
    if (me) tr.className = "me";
    for (const c of cells) {
      const cell = document.createElement(head ? "th" : "td");
      cell.textContent = c;
      tr.appendChild(cell);
    }
    table.appendChild(tr);
  };
  row(tr.done.cols, true);
  const nameOf = (m: Frame["team"][number]) => (m.me ? tr.done.you : (m.name ?? ""));
  for (const m of team) {
    row(
      [
        nameOf(m),
        heroes[m.hero].name,
        String(m.stats.falls),
        String(m.stats.knockouts),
        String(m.stats.revives),
      ],
      false,
      m.me && team.length > 1,
    );
  }
  // The rescuer gets a word only in co-op, and only if someone actually helped.
  const best = team.length > 1 ? [...team].sort((a, b) => b.stats.revives - a.stats.revives)[0] : undefined;
  $("done-best").textContent = best && best.stats.revives > 0 ? tr.done.best(nameOf(best)) : "";
}

/** Runners (SPEC-0004), by id. */
const enemyViews = new Map<number, RunnerView>();
/** Thrown weapons in flight, by id. */
const thrownViews = new Map<number, ThrownWeapon>();
const thrownMat = makeMaterial(scene, "thrown", "#b8b3a8");

/** Mouse aim: the point on the hero's height plane under the cursor (orthographic camera). */
const pointer = { x: -1, y: -1 };
canvas.addEventListener("pointermove", (e) => {
  const r = canvas.getBoundingClientRect();
  pointer.x = e.clientX - r.left;
  pointer.y = e.clientY - r.top;
});
function aimAt(hero: { x: number; y: number; z: number }) {
  if (pointer.x < 0) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const view = camera.getViewMatrix();
  const proj = camera.getProjectionMatrix();
  const near = Vector3.Unproject(
    new Vector3(pointer.x, pointer.y, 0),
    w,
    h,
    Matrix.IdentityReadOnly,
    view,
    proj,
  );
  const far = Vector3.Unproject(
    new Vector3(pointer.x, pointer.y, 1),
    w,
    h,
    Matrix.IdentityReadOnly,
    view,
    proj,
  );
  const dy = far.y - near.y;
  if (Math.abs(dy) < 1e-6) return;
  const k = (hero.y - near.y) / dy;
  setAim(near.x + (far.x - near.x) * k - hero.x, near.z + (far.z - near.z) * k - hero.z);
}

// --- Own hero -----------------------------------------------------------------------
// Silhouette: a flat-coloured copy drawn only where the hero is hidden behind level geometry
// (depth test GREATER), so the isometric camera never loses the player.
const silhouetteMat = makeMaterial(scene, "silhouette", "#ffffff");
silhouetteMat.disableLighting = true;
silhouetteMat.emissiveColor = Color3.FromHexString("#7fb0ff");
silhouetteMat.alpha = 0.55;
silhouetteMat.depthFunction = Constants.GREATER;
silhouetteMat.disableDepthWrite = true;
// Keep group 0's depth buffer when drawing group 1, otherwise GREATER has nothing to compare with.
scene.setRenderingAutoClearDepthStencil(1, false, false, false);
scene.setRenderingAutoClearDepthStencil(HERO_PARTS_GROUP, false, false, false);

/** Our own hero's view; rebuilt when we learn (or change) which hero we are. */
let localHero: HeroView | null = null;
let localSilhouette: Mesh | null = null;
/** Below this the hero is under the sea: the sea hides it, and that must not show the silhouette. */
const SEA_Y = look.sea ? look.sea.y : Number.NEGATIVE_INFINITY;
function localHeroView(hero: HeroId): HeroView {
  if (localHero?.hero === hero) return localHero;
  localHero?.dispose();
  const view = new HeroView(scene, shadows, hero);
  // Only the capsule: cloning its children too would copy the whole rig as a frozen,
  // unanimated double that trails the hero.
  const silhouette = view.mesh.clone("silhouette", null, true);
  silhouette.material = silhouetteMat;
  silhouette.renderingGroupId = 1;
  silhouette.parent = view.mesh;
  silhouette.position.set(0, 0, 0);
  // The capsule is hidden (the rig is drawn instead); its silhouette is not.
  silhouette.isVisible = true;
  localSilhouette = silhouette;
  localHero = view;
  return view;
}

/** Solo hero: the lobby's pick, unless ?hero=… overrides it (the ?debug switch uses that). */
function soloHero(picked: HeroId): HeroId {
  const h = new URLSearchParams(location.search).get("hero");
  return isHeroId(h) ? h : picked;
}

// Blob shadow: in an isometric view it is the main cue for how high the hero is.
const blob = CreateDisc("blob", { radius: 0.45, tessellation: 24 }, scene);
blob.rotation.x = Math.PI / 2;
const blobMat = makeMaterial(scene, "blob", "#000000");
blobMat.alpha = 0.35;
blobMat.disableLighting = true;
blob.material = blobMat;

/** Other players' heroes (online only), keyed by session id. */
const remoteViews = new Map<string, HeroView>();

const controlsHint = new ControlsHint($("hint"));
if (new URLSearchParams(location.search).has("lessons")) resetLessons();
const tutorial = new Tutorial(level, scene, canvas);
/** Dust puffs of landings, turns and reappearing heroes (SPEC-0009). */
const dust = new Dust(scene);
HeroView.dust = dust;
bindKeyboard(window);
bindMouse(canvas);
canvas.focus();

async function start() {
  await initPhysics();
  const world = new PhysicsWorld(level);
  const checkpointViews = buildCheckpoints(scene, level, shadows);

  // Pictures of the real hero models for the hero picker.
  setHeroPortraits(await renderHeroPortraits(engine));
  const choice = await runLobby();
  const net = choice.kind === "online" ? choice.net : null;
  const session: Session = net
    ? new NetSession(world, net, level.arena ?? null)
    : new SoloSession(world, level, soloHero(choice.kind === "solo" ? choice.hero : "rubfir"));
  let lastFinished: number | null = null;
  const pause = new PauseMenu(
    net !== null,
    (open) => session.setPaused(open),
    () => lastFinished === null,
  );
  if (net) showInvite(net.roomId);
  else $("status").textContent = tr.solo;
  canvas.focus();
  // Sound (SPEC-0006 step 5): starts on this click; any later key or click wakes it if needed.
  let audioSettings = loadAudioSettings();
  const sound = new SoundDirector(level, audioSettings);
  sound.start();
  for (const ev of ["pointerdown", "keydown"]) window.addEventListener(ev, () => sound.start());
  setupQualityPanel(quality, (q) => {
    quality = q;
    applyQuality(q, qualityParts);
    saveQuality(q);
  });
  window.addEventListener("keydown", (e) => {
    if (e.code !== "F3") return;
    e.preventDefault();
    showFps = !showFps;
    $("fps").hidden = !showFps;
  });
  $("fps").hidden = !showFps;
  setupAudioPanel(audioSettings, (s) => {
    audioSettings = s;
    sound.apply(s);
    saveAudioSettings(s);
  });
  window.addEventListener("keydown", (e) => {
    if (e.code !== "KeyM" || e.repeat) return;
    audioSettings = { ...audioSettings, muted: !audioSettings.muted };
    sound.apply(audioSettings);
    saveAudioSettings(audioSettings);
    syncAudioPanel(audioSettings);
  });
  // For poking at the game from the browser console (and automated checks) in ?debug mode.
  if (new URLSearchParams(location.search).has("debug"))
    Object.assign(window, { cg: { session, world, scene, sound } });

  let acc = 0;
  const follow = Vector3.Zero();
  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.25);
    acc += dt;
    while (acc >= SIM_DT) {
      // Online the game goes on while we are in the menu: the hero just stands still.
      session.tick(pause.open ? NO_INPUT : readInput());
      acc -= SIM_DT;
    }
    const f = session.frame(acc / SIM_DT, dt);
    lastFinished = f.finished;
    const { x, y, z } = f.me.pos;
    if (!f.myHero) return; // waiting for the first snapshot
    sound.frame(f, dt);
    if (quality === "high" && fpsWatch?.tooSlow(dt)) {
      quality = "low";
      applyQuality(quality, qualityParts);
      syncQualityPanel(quality);
      $("status").textContent = tr.qualityLowered;
    }
    fpsT -= dt;
    if (showFps && fpsT <= 0) {
      fpsT = 0.5;
      $("fps").textContent = tr.fps(
        engine.getFps(),
        perf.frameTimeCounter.lastSecAverage,
        lastDraws,
        scene.getActiveMeshes().length,
      );
    }
    const feetY = y - heroFeet(f.myHero);

    const me = localHeroView(f.myHero);
    me.setWon(f.finished !== null);
    me.update(f.me);
    // Sunk into the sea (falling to the checkpoint): no flat silhouette of the capsule.
    if (localSilhouette) localSilhouette.isVisible = feetY > SEA_Y;
    const bossFight = f.boss !== null && f.boss.mode !== "waiting" && f.boss.mode !== "dead";
    // While a spirit gate still lacks spirits, the arrow leads to the nearest one (SPEC-0007).
    const liveProps = levelProps.map((p, i) => ({
      kind: p.kind,
      part: p.part,
      broken: f.props[i]?.broken ?? false,
      count: f.props[i]?.count ?? 0,
    }));
    const spiritGoal = spiritTarget(f.spirits, liveProps, { x, y: feetY, z });
    wayArrow.update(
      { x, y: feetY, z },
      f.me.downed <= 0 && !bossFight && f.finished === null,
      dt,
      spiritGoal,
    );
    spiritViews.update(f.spirits, dt);
    updateSpiritHud(f, liveProps);
    tutorial.update(f, dt);
    controlsHint.update(dt);
    me.setName(f.myName);
    me.placeLabel(canvas);

    const groundY = world.surfaceBelow({ x, y: feetY + 0.05, z }, 12);
    blob.isVisible = groundY !== null;
    if (groundY !== null) {
      const height = feetY - groundY;
      const k = Math.max(0.35, 1 - height / 6) * (heroes[f.myHero].capsule.radius / 0.4);
      blob.position.set(x, groundY + 0.02, z);
      blob.scaling.set(k, k, k);
      blobMat.alpha = 0.35 * k;
    }

    // Other players.
    const seen = new Set<string>();
    for (const o of f.others) {
      seen.add(o.id);
      let v = remoteViews.get(o.id);
      if (v?.hero !== o.hero) {
        v?.dispose();
        v = new HeroView(scene, shadows, o.hero);
        remoteViews.set(o.id, v);
      }
      v.setWon(f.finished !== null);
      v.update(o.look);
      v.setVisibility(v.visibility * (o.connected ? 1 : 0.4));
      v.setName(
        !o.connected ? `${o.name} ${tr.disconnected}` : o.paused ? `${o.name} ${tr.pause.mark}` : o.name,
      );
      v.placeLabel(canvas);
    }
    for (const [id, v] of remoteViews) {
      if (!seen.has(id)) {
        v.dispose();
        remoteViews.delete(id);
      }
    }

    // Camera follows with smoothing.
    follow.set(x, feetY, z);
    Vector3.LerpToRef(camTarget, follow, 1 - 0.0001 ** dt, camTarget);
    camera.position.copyFrom(camTarget).addInPlace(camOffset);
    decor.update(camTarget, dt);
    dust.update(dt);
    shadowFocus.copyFrom(camTarget);
    // The sun follows the camera, snapped to whole shadow-map texels in the light's own plane:
    // otherwise every shadow edge crawls by a fraction of a texel as the camera glides.
    const r = Math.round(Vector3.Dot(camTarget, sunRight) / SHADOW_TEXEL) * SHADOW_TEXEL;
    const u = Math.round(Vector3.Dot(camTarget, sunUp) / SHADOW_TEXEL) * SHADOW_TEXEL;
    const back = Vector3.Dot(camTarget, sunDir) - SUN_BACK;
    sun.position.set(
      sunRight.x * r + sunUp.x * u + sunDir.x * back,
      sunRight.y * r + sunUp.y * u + sunDir.y * back,
      sunRight.z * r + sunUp.z * u + sunDir.z * back,
    );

    // Crystals: hide taken ones, sync thrown ones (they blink before vanishing).
    const spin = performance.now() / 600;
    for (const [id, m] of crystalMeshes) {
      m.isVisible = !f.taken(id);
      m.rotation.y = spin;
    }
    const alive = new Set<number>();
    for (const c of f.scattered) {
      alive.add(c.id);
      let m = scatteredMeshes.get(c.id);
      if (!m) {
        m = crystalInstance(`scattered${c.id}`);
        scatteredMeshes.set(c.id, m);
      }
      m.position.set(c.pos.x, c.pos.y, c.pos.z);
      m.rotation.y = spin * 3;
      m.isVisible = !c.fading || Math.floor(performance.now() / 80) % 2 === 0;
    }
    for (const [id, m] of scatteredMeshes) {
      if (!alive.has(id)) {
        m.dispose();
        scatteredMeshes.delete(id);
      }
    }

    // Aim for the next ticks; props and thrown weapons.
    aimAt(f.me.pos);
    f.props.forEach((p, i) => {
      propViews[i]?.update(p);
    });
    const liveBolts = new Set<number>();
    for (const b of f.bolts) {
      liveBolts.add(b.id);
      let m = boltMeshes.get(b.id);
      if (!m) {
        m = CreateSphere(`bolt${b.id}`, { diameter: 0.45, segments: 6 }, scene);
        boltMeshes.set(b.id, m);
      }
      m.material = b.reflected ? reflectedMat : boltMat;
      m.position.set(b.pos.x, b.pos.y, b.pos.z);
    }
    for (const [id, m] of boltMeshes) {
      if (!liveBolts.has(id)) {
        m.dispose();
        boltMeshes.delete(id);
      }
    }
    if (f.boss) ravenView?.update(f.boss, dt);
    updateBossHud(f.boss, dt);
    updateDone(f, session);
    const liveEnemies = new Set<number>();
    for (const e of f.enemies) {
      liveEnemies.add(e.id);
      let v = enemyViews.get(e.id);
      if (!v) {
        v = new RunnerView(scene, shadows);
        enemyViews.set(e.id, v);
      }
      v.update(e, dt);
    }
    for (const [id, v] of enemyViews) {
      if (!liveEnemies.has(id)) {
        v.dispose();
        enemyViews.delete(id);
      }
    }
    const thrown = new Set<number>();
    for (const p of f.projectiles) {
      thrown.add(p.id);
      let v = thrownViews.get(p.id);
      if (!v) {
        v = new ThrownWeapon(scene, p.hero, thrownMat);
        thrownViews.set(p.id, v);
      }
      v.update(p.pos, p.from, p.stuck);
    }
    for (const [id, v] of thrownViews) {
      if (!thrown.has(id)) {
        v.dispose();
        thrownViews.delete(id);
      }
    }

    for (const v of checkpointViews) v.setActive(isSamePlace(v.respawn, f.checkpoint));
    $("crystals").textContent = tr.crystals(f.crystals, crystalMeshes.size);
    $("guard").textContent = tr.guard(f.guard === 0, f.guard);
    if (f.status) $("status").textContent = f.status;
  });
}

/** "Copy invite" button in the HUD: the link drops friends straight into this room's lobby. */
function showInvite(code: string) {
  const btn = $("invite") as HTMLButtonElement;
  btn.hidden = false;
  btn.textContent = tr.invite;
  btn.addEventListener("click", async () => {
    btn.blur(); // otherwise Space (jump) would press it again
    canvas.focus();
    try {
      await navigator.clipboard.writeText(inviteLink(code));
      btn.textContent = tr.copied;
    } catch {
      btn.textContent = inviteLink(code);
    }
    setTimeout(() => {
      btn.textContent = tr.invite;
    }, 2000);
  });
}

function isSamePlace(a: { x: number; z: number }, b: { x: number; z: number }) {
  return Math.abs(a.x - b.x) < 0.01 && Math.abs(a.z - b.z) < 0.01;
}

maybeShowDebugPanel();
start();
engine.runRenderLoop(() => scene.render());
window.addEventListener("resize", () => {
  engine.resize();
  fitOrtho();
});
