// No Phaser here, so the rules modules and their tests can read the tuning numbers.

export const GAME_ID = 'echo';

export const WIDTH = 800;
export const HEIGHT = 600;

/** The pads in the order the rules number them: 0 up, 1 right, 2 down, 3 left. */
export const PADS = ['up', 'right', 'down', 'left'] as const;
export type PadName = (typeof PADS)[number];
export const PAD_COUNT = PADS.length;

/** At most this many of the same pad in a row, so a sequence never reads as one long blur. */
export const MAX_REPEAT = 2;
/** No sequence grows past this, however long a run lasts. */
export const MAX_LENGTH = 64;

export type ModeName = 'classic' | 'blitz';

export interface ModeRules {
  /** The HUD and game-over name of the mode. */
  label: string;
  lives: number;
  /** Steps in the first round; every round after is one longer. */
  startLength: number;
  /** True for a brand new sequence each round; false to keep the sequence and add a step. */
  fresh: boolean;
  /** Playback time per step in round 1, in milliseconds. */
  stepMs: number;
  /** Each round's step time is the one before it times this. */
  stepShrink: number;
  /** Playback never gets faster than this per step. */
  stepFloorMs: number;
  /** How long the player has for each press before it counts as a miss. */
  inputMs: number;
  /** Points for a correct step in round 1. */
  stepPoints: number;
  /** Round-clear bonus per round number. */
  clearBonus: number;
  /** Perfect-round bonus per step of the sequence. */
  perfectPerStep: number;
}

export const MODES: Record<ModeName, ModeRules> = {
  classic: {
    label: 'CLASSIC',
    lives: 3,
    startLength: 2,
    fresh: false,
    stepMs: 620,
    stepShrink: 0.95,
    stepFloorMs: 280,
    inputMs: 4000,
    stepPoints: 10,
    clearBonus: 50,
    perfectPerStep: 15,
  },
  blitz: {
    label: 'BLITZ',
    lives: 1,
    startLength: 3,
    fresh: true,
    stepMs: 460,
    stepShrink: 0.94,
    stepFloorMs: 240,
    inputMs: 3000,
    stepPoints: 20,
    clearBonus: 100,
    perfectPerStep: 30,
  },
};

/** How much a step is worth grows by this share of its round-1 value every round. */
export const STEP_ROUND_SCALE = 0.25;

/** The part of each playback step the pad stays lit; the rest is the dark gap that separates repeats. */
export const LIT_FRACTION = 0.65;
/** The pause before a round's playback starts. */
export const LEAD_IN_MS = 700;
/** The longer pause before the replay that follows a miss. */
export const MISS_PAUSE_MS = 1300;
/** The pause after a cleared round, while the arpeggio plays. */
export const CLEAR_PAUSE_MS = 900;
/** How long the game-over screen waits, so the right pad can be shown. */
export const GAME_OVER_DELAY_MS = 1500;

/** A round is perfect when it is repeated without a miss inside this much time: a base plus a share per step. */
export const PERFECT_BASE_MS = 500;
export const PERFECT_STEP_MS = 600;

// ------------------------------------------------------------------ layout

export const CENTER_X = WIDTH / 2;
export const CENTER_Y = 322;
/** Side of a pad, and how far its center sits from the middle of the diamond. */
export const PAD_SIZE = 136;
export const PAD_OFFSET = 144;
/** Taps this close to a pad's edge still count. Small, so the corners of two pads never overlap. */
export const PAD_SLOP = 3;
export const CORE_RADIUS = 46;
export const RING_RADIUS = 60;

/** How long a pad stays lit after the player presses it, and how fast any pad fades once it lets go. */
export const PRESS_LIT_MS = 150;
export const PAD_FADE_MS = 80;
