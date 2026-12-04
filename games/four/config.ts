import { type CpuLevel, TROPHY_LEVELS } from '../../shared/versus';

export const GAME_ID = 'four';

export const WIDTH = 800;
export const HEIGHT = 600;

// ---------------------------------------------------------------- rules

export const COLS = 7;
export const ROWS = 6;
/** Discs in a row that win. */
export const CONNECT = 4;

// ---------------------------------------------------------------- layout

/** Size of one board cell in pixels. */
export const CELL = 68;
export const DISC_R = 27;
/** Radius of the ring drawn around each hole; a little wider than a disc so the disc sits inside it. */
export const HOLE_R = 30;
/** Space between the outermost holes and the frame. */
export const BOARD_PAD = 10;
export const BOARD_W = COLS * CELL;
export const BOARD_H = ROWS * CELL;
export const BOARD_X = (WIDTH - BOARD_W) / 2;
export const BOARD_Y = 150;
/** Where the disc waiting to be dropped hovers, above the board. */
export const GHOST_Y = BOARD_Y - 40;
/** Centre x of the name panels beside the board. */
export const PANEL_X = BOARD_X / 2;

// ---------------------------------------------------------------- feel

/** A falling disc takes this long to reach the top row, plus a little more for each row below it. */
export const DROP_BASE_MS = 150;
export const DROP_ROW_MS = 45;
/** The hop a disc makes after landing: height in pixels and time up (the same again down). */
export const BOUNCE_PX = 9;
export const BOUNCE_MS = 70;
/** How long the CPU "thinks" before its disc appears over a column, and how long it hovers there. */
export const CPU_THINK_MS = 520;
export const CPU_AIM_MS = 280;
/** Pause between a move landing and the next turn. */
export const TURN_GAP_MS = 120;
/** How long a finished board stays up before the next game or the end screen. */
export const GAME_END_MS = 2100;
/** Hold-to-repeat for the column cursor. */
export const CURSOR_REPEAT_DELAY_MS = 260;
export const CURSOR_REPEAT_MS = 90;

// ---------------------------------------------------------------- CPU

/** How many moves ahead the searching CPUs look (their own move counts as one). */
export const CPU_DEPTH: Record<Exclude<CpuLevel, 'easy'>, number> = { normal: 3, hard: 7 };
/** How often the easy CPU notices a win it can take, or a loss it must block, in one move. */
export const EASY_NOTICE = 0.8;

// ---------------------------------------------------------------- scoring

/** Points for a vs-CPU win before the bonus and the multiplier. */
export const WIN_POINTS = 400;
/** Bonus per disc the player still had in hand when they won (they have 21 for a game). */
export const QUICK_BONUS = 30;
/** Points for a drawn game, before the multiplier. */
export const DRAW_POINTS = 100;
/** Score multiplier for each CPU strength. */
export const LEVEL_MULT: Record<CpuLevel, number> = { easy: 1, normal: 2, hard: 3 };

/** Two players: the first to this many game wins takes the match. */
export const MATCH_WINS = 3;

/** Wins against the easy CPU score, but earn no trophy and do not count towards the best run (TROPHY_LEVELS). */
export { type CpuLevel, TROPHY_LEVELS };

/** Saved best vs-CPU run, in games won (shared/storage.ts adds the arcade prefix). */
export const STREAK_KEY = 'four-streak';
