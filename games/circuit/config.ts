export const GAME_ID = 'circuit';

export const WIDTH = 800;
export const HEIGHT = 600;

export interface BoardSize {
  cols: number;
  rows: number;
}

/**
 * The boards of a run, in order. After the last one, that size repeats. They grow wider than tall
 * once a square no longer fits under the HUD.
 */
export const BOARDS: readonly BoardSize[] = [
  { cols: 5, rows: 5 },
  { cols: 6, rows: 6 },
  { cols: 7, rows: 7 },
  { cols: 8, rows: 8 },
  { cols: 10, rows: 8 },
  { cols: 12, rows: 8 },
  { cols: 12, rows: 9 },
];

/**
 * How the wiring grows: the chance that the next wire continues from the newest tile (long winding
 * runs) instead of branching from a random earlier one (tees and dead ends).
 */
export const WINDING = 0.6;

/** Seconds on the clock when a run starts. */
export const START_SECONDS = 60;
/** Solving a board adds this many seconds for every tile of the board that comes next. */
export const SECONDS_PER_TILE = 0.9;
/** The clock turns red and ticks for the last seconds. */
export const LOW_TIME_SECONDS = 10;

/** Points for every tile of a solved board. */
export const POINTS_PER_TILE = 10;
/** A board solved faster than this many seconds per tile earns SPEED_POINTS for each second spared. */
export const PAR_SECONDS_PER_TILE = 1.5;
export const SPEED_POINTS = 5;
/** Points per tile for solving with no wasted turns; more turns than needed earn a share of it. */
export const TIDY_POINTS_PER_TILE = 5;

/** The area the board is centered in. The HUD sits above it. */
export const BOARD_TOP = 72;
export const BOARD_BOTTOM = HEIGHT - 16;
export const BOARD_SIDE = 20;
/** Largest tile, so the first boards do not fill the whole screen. */
export const MAX_CELL = 72;

/** A held direction moves the cursor again after this delay, then every CURSOR_REPEAT_MS. */
export const CURSOR_REPEAT_DELAY_MS = 260;
export const CURSOR_REPEAT_MS = 80;

/** How fast a turned tile swings to its new position, in degrees per second. */
export const SPIN_SPEED = 720;

/** The solved sweep: delay between one ring of tiles (by distance from the source) and the next. */
export const SWEEP_STEP_MS = 45;
/** The longest the sweep may take, however large the board. */
export const SWEEP_MAX_MS = 700;
/** Time from the end of the sweep to the next board. */
export const NEXT_BOARD_DELAY_MS = 750;
/** Time from the clock running out to the game-over screen. */
export const END_DELAY_MS = 1300;
