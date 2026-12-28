/**
 * What the player is asking the rig to do this step. The simulation reads it and never touches the
 * DOM, so a test can fly the rig by writing here; player-input.ts fills it from the real controls.
 */
export interface InputState {
  /** Normalised thrust direction in world XZ. */
  thrustX: number;
  thrustZ: number;
  /** World-space aim point on the play plane. */
  aimX: number;
  aimZ: number;
  firing: boolean;
  braking: boolean;
}

export const input: InputState = { thrustX: 0, thrustZ: 0, aimX: 0, aimZ: 1, firing: false, braking: false };

/** Lets go of every control, for the start of a run and for a pause. */
export function resetInput(): void {
  Object.assign(input, { thrustX: 0, thrustZ: 0, aimX: 0, aimZ: 1, firing: false, braking: false });
}
