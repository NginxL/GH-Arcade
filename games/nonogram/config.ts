export const GAME_ID = 'nonogram';

export const WIDTH = 800;
export const HEIGHT = 600;

export type DifficultyId = 'easy' | 'medium' | 'hard';

export interface Difficulty {
  id: DifficultyId;
  /** Shown on the menu, the HUD and the game-over line. */
  label: string;
  /** The puzzle is `size` cells wide and tall. */
  size: number;
  /** Points for solving the puzzle. */
  base: number;
  /** Seconds under which every second left adds `perSecond` points. */
  par: number;
  perSecond: number;
  /** The share of cells the generated picture fills, picked between these two. */
  densityMin: number;
  densityMax: number;
  /** How many times the noise is blurred before it is cut into a picture: more gives bigger shapes. */
  smooth: number;
}

/** Every solve on a larger puzzle outscores any solve on a smaller one. */
export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  easy: { id: 'easy', label: 'EASY', size: 5, base: 500, par: 90, perSecond: 5, densityMin: 0.5, densityMax: 0.68, smooth: 1 },
  medium: { id: 'medium', label: 'MEDIUM', size: 10, base: 1500, par: 480, perSecond: 5, densityMin: 0.5, densityMax: 0.64, smooth: 1 },
  hard: { id: 'hard', label: 'HARD', size: 15, base: 5000, par: 1200, perSecond: 5, densityMin: 0.5, densityMax: 0.62, smooth: 1 },
};

export const DIFFICULTY_ORDER: readonly DifficultyId[] = ['easy', 'medium', 'hard'];

/** The daily puzzle everyone shares. */
export const DAILY_DIFFICULTY: DifficultyId = 'medium';

// ---------------------------------------------------------------- generation

/** How many pictures the generator tries before it settles for the closest one. */
export const MAX_ATTEMPTS = 120;
/** How often a picture mirrors left to right. */
export const MIRROR_CHANCE = 0.45;
/** A picture the solver cannot finish gets up to this many cells filled in, as a share of the board, to make it solvable. */
export const REPAIR_SHARE = 0.08;
/** Pictures fuller than this are thrown away: they are quick to solve and look like a slab. */
export const MAX_DENSITY = 0.76;

// ---------------------------------------------------------------- layout

/** The area the clues and the grid are centered in. The HUD sits above it. */
export const BOARD_TOP = 58;
export const BOARD_BOTTOM = HEIGHT - 12;
export const BOARD_SIDE = 16;
/** Largest and smallest cell, in pixels. */
export const MAX_CELL = 56;
export const MIN_CELL = 16;
/** The room one clue number takes, as a share of the cell, and the digit height as a share of that. */
export const CLUE_SLOT = 0.6;
export const CLUE_FONT = 0.6;
/** Gap between the clues and the grid, in pixels. */
export const CLUE_PAD = 6;
/** A heavier guide line every this many cells, on grids larger than this. */
export const GUIDE_EVERY = 5;

// ---------------------------------------------------------------- feel

/** A held direction moves the cursor again after this delay, then every CURSOR_REPEAT_MS. */
export const CURSOR_REPEAT_DELAY_MS = 240;
export const CURSOR_REPEAT_MS = 75;

/** The solve wave moves out from the middle of the picture this many ms per cell. */
export const WIN_WAVE_MS = 40;
/** Time from the solve to the game-over screen. */
export const WIN_END_DELAY_MS = 2600;

/** The Quick Sketch trophy: a medium puzzle solved in this many seconds or fewer. */
export const SPEED_TROPHY_SECONDS = 180;

/** Saved best times, one per difficulty, in whole seconds. */
export const BEST_TIMES_KEY = 'nonogram:best-times';
/** The saved unfinished puzzle, so a closed tab does not lose it (see saved.ts). */
export const BOARD_KEY = 'nonogram:board';
