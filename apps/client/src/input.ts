import type { InputFrame } from "@cg/shared";

const held = new Set<string>();
/** Keys the game uses; the browser must not scroll the page or move focus with them. */
const GAME_KEYS = new Set([
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ShiftLeft",
  "ShiftRight",
  "KeyE",
]);

const mouse = { attack: false, throw: false };
/** Latest aim (world ground-plane direction from the hero to the cursor), set every frame. */
const aim = { x: 0, z: 0 };

export function setAim(x: number, z: number) {
  const l = Math.hypot(x, z);
  aim.x = l > 1e-6 ? x / l : 0;
  aim.z = l > 1e-6 ? z / l : 0;
}

/** Left button = melee, right button = throw (the context menu is suppressed on the canvas). */
export function bindMouse(canvas: HTMLCanvasElement) {
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button === 0) mouse.attack = true;
    if (e.button === 2) mouse.throw = true;
    canvas.focus();
  });
  window.addEventListener("pointerup", (e) => {
    if (e.button === 0) mouse.attack = false;
    if (e.button === 2) mouse.throw = false;
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("blur", () => {
    mouse.attack = false;
    mouse.throw = false;
  });
}

export function bindKeyboard(target: Window) {
  target.addEventListener("keydown", (e) => {
    // Typing a nickname or room code is not playing.
    if (e.target instanceof HTMLInputElement) return;
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    held.add(e.code);
  });
  target.addEventListener("keyup", (e) => held.delete(e.code));
  target.addEventListener("blur", () => held.clear());
}

/**
 * Converts held keys into world-space movement for an isometric camera.
 * "Up" on screen runs along +X+Z in the world (camera looks from -X,-Z).
 */
export function readInput(): InputFrame {
  const up = held.has("KeyW") || held.has("ArrowUp");
  const down = held.has("KeyS") || held.has("ArrowDown");
  const left = held.has("KeyA") || held.has("ArrowLeft");
  const right = held.has("KeyD") || held.has("ArrowRight");
  const sy = (up ? 1 : 0) - (down ? 1 : 0);
  const sx = (right ? 1 : 0) - (left ? 1 : 0);
  // Rotate screen axes by 45°: up → (+1,+1), right → (+1,-1), normalised.
  const k = Math.SQRT1_2;
  return {
    moveX: (sy + sx) * k,
    moveZ: (sy - sx) * k,
    jump: held.has("Space"),
    spin: held.has("ShiftLeft") || held.has("ShiftRight"),
    interact: held.has("KeyE"),
    aimX: aim.x,
    aimZ: aim.z,
    attack: mouse.attack,
    throw: mouse.throw,
  };
}
