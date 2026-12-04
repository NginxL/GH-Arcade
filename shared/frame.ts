/**
 * The longest frame a game simulates, in milliseconds. A frame that took longer (a stalled tab, a
 * slow phone, a debugger pause) is played as if it took this long, so nothing jumps through a wall
 * or takes several steps before the player can react. No Phaser here.
 */
export const MAX_FRAME_MS = 50;

/** A frame's length capped at `maxMs`, in milliseconds. Anything that is not a positive time counts as 0. */
export function frameMs(deltaMs: number, maxMs: number = MAX_FRAME_MS): number {
  return deltaMs > 0 ? Math.min(deltaMs, maxMs) : 0;
}

/**
 * A frame's length in seconds, capped at `maxMs`: what a scene's update() multiplies speeds by.
 *
 *   update(_time: number, deltaMs: number): void {
 *     const dt = frameSeconds(deltaMs);
 */
export function frameSeconds(deltaMs: number, maxMs: number = MAX_FRAME_MS): number {
  return frameMs(deltaMs, maxMs) / 1000;
}

/**
 * The game speed assist (the `gameSpeed` setting): 1 is full speed, 0.7 is 70%. The game shell
 * (shared/phaser-config.ts) keeps it in step with the setting and shortens every frame by it before
 * Phaser sees the frame, so the `deltaMs` a scene's update() receives, and with it `frameMs` and
 * `frameSeconds`, is already slowed, like Phaser's own timers, tweens, physics and animations.
 */
let speed = 1;
/** Whether the game has run below full speed at any point since the run began. */
let assisted = false;

/** Sets the game speed. Anything that is not a share of full speed (above 1, zero or less, not a number) counts as full speed. */
export function setGameSpeed(next: number): void {
  speed = next > 0 && next < 1 ? next : 1;
  if (speed < 1) assisted = true;
}

export function gameSpeed(): number {
  return speed;
}

/**
 * A real frame's length slowed by the game speed, in milliseconds. The game shell applies this once
 * per frame; a scene must not apply it again to the `deltaMs` it is given.
 */
export function simDelta(deltaMs: number): number {
  return deltaMs * speed;
}

/** Starts watching a new run: it counts as assisted from here on if the game is slowed now or is slowed before it ends. */
export function markRunStart(): void {
  assisted = speed < 1;
}

/**
 * True when any part of the current run was played below full speed. Such a run is shown as an
 * assisted one and must not set a best score, a daily result or a trophy: a daily challenge is
 * meant to be the same for everyone. Turning the speed back up mid-run does not clear it.
 */
export function runAssisted(): boolean {
  return assisted;
}

/** The longest frame a scored clock counts, in milliseconds: enough to absorb a wake from sleep, no more. */
export const MAX_CLOCK_MS = 1000;

/**
 * A frame's length for a clock that is part of the score (a best time, a countdown), in milliseconds.
 * Movement uses `frameMs`, whose 50 ms cap makes the game run slow on a struggling device; a clock
 * capped like that would run slow too and hand out better times the worse the device. This one
 * follows real time up to a second per frame, and it undoes the game speed assist for the same
 * reason: a slowed game must not also get a slowed clock.
 */
export function clockMs(deltaMs: number): number {
  return frameMs(deltaMs / speed, MAX_CLOCK_MS);
}
