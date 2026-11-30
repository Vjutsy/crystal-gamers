/** Player intent for one tick. Keyboard, gamepad, replay or bot all produce this. */
export interface InputFrame {
  /** -1..1 on the ground plane, already converted to world axes. */
  moveX: number;
  moveZ: number;
  jump: boolean;
  /** Spin dash: hold to charge, release to dash. */
  spin: boolean;
  /** Interact (E): revive a downed teammate nearby. */
  interact: boolean;
  /** Where the mouse points, as a unit direction on the ground plane (0,0 = use facing). */
  aimX: number;
  aimZ: number;
  /** Left mouse button: melee (hold to keep swinging). */
  attack: boolean;
  /** Right mouse button: throw the weapon (or recall a stuck spear). */
  throw: boolean;
}

export const NO_INPUT: InputFrame = {
  moveX: 0,
  moveZ: 0,
  jump: false,
  spin: false,
  interact: false,
  aimX: 0,
  aimZ: 0,
  attack: false,
  throw: false,
};
