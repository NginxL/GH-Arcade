export const GAME_ID = 'crates';

/** Saved fewest moves per solved level (see progress.ts). */
export const BEST_KEY = `${GAME_ID}:best`;
/** Saved fewest moves per custom level, by level id (see custom.ts). */
export const CUSTOM_BEST_KEY = `${GAME_ID}:custom-best`;
/** The custom level pasted last (see custom.ts). It stays on this device: backups do not carry it. */
export const CUSTOM_KEY = `${GAME_ID}:custom`;

export const WIDTH = 800;
export const HEIGHT = 600;

/** The play area the level is fitted and centered in, below the HUD and above the touch buttons. */
export const BOARD = { x: 40, y: 92, width: 720, height: 420 };
/** Largest cell size in pixels, so small early levels do not fill the whole screen. */
export const MAX_CELL = 56;

/** How long one step takes, in ms. */
export const STEP_MS = 110;
/** A held direction starts repeating after this many ms. */
export const REPEAT_DELAY_MS = 200;
/** The pause before the next level after a solve, in ms. */
export const SOLVED_MS = 1400;

/** A hint search gives up after looking at this many positions, */
export const HINT_LIMIT = 150_000;
/** after storing this many positions, */
export const HINT_MAX_NODES = 300_000;
/** or after this many ms of work. */
export const HINT_MAX_MS = 3000;
/** It works for this many ms of each frame, so the game stays responsive while it thinks. */
export const HINT_SLICE_MS = 10;
/** The daily level is made for this many ms of each frame, so the page never stalls (see daily.ts). */
export const MAKE_SLICE_MS = 8;
/** Points each hint costs in the daily. */
export const DAILY_HINT_COST = 50;
/** How long a hint arrow stays on its crate, in ms. */
export const HINT_SHOW_MS = 2400;
