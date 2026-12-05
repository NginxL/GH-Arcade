import { NEON } from '../../shared/ui';

import { COLS } from './levels';

/** The brick field's width in bricks, with the levels (see levels.ts). */
export { COLS };

export const GAME_ID = 'breakout';
/** The level editor's scene key, beside the shared SCENE keys. */
export const EDITOR_SCENE = 'Editor';

export const WIDTH = 800;
export const HEIGHT = 600;

export const PADDLE_Y = HEIGHT - 48;
export const PADDLE_WIDTH = 110;
export const BALL_RADIUS = 8;
/** The ball's speeds and bounce angle, with the rules that use them (see rules.ts). */
export { BALL_BASE_SPEED, BALL_MAX_SPEED, BALL_SPEED_PER_LEVEL, MAX_BOUNCE_ANGLE } from './rules';

export const BRICK_W = 64;
export const BRICK_H = 22;
export const BRICK_GAP = 6;
export const BRICK_TOP = 90;

/** Where the middle of the brick at a column and row of the field is drawn. */
export function brickCenter(col: number, row: number): { x: number; y: number } {
  const rowWidth = COLS * BRICK_W + (COLS - 1) * BRICK_GAP;
  return { x: (WIDTH - rowWidth) / 2 + BRICK_W / 2 + col * (BRICK_W + BRICK_GAP), y: BRICK_TOP + row * (BRICK_H + BRICK_GAP) };
}

export const START_LIVES = 3;
export const POWERUP_CHANCE = 0.14;
export const WIDE_DURATION_MS = 12000;

/** The shared arcade palette (follows the player's colorblind-friendly setting). */
export const COLORS = NEON;

export const ROW_COLORS = [COLORS.pink, COLORS.orange, COLORS.yellow, COLORS.green, COLORS.cyan, COLORS.purple];
