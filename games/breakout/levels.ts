import { isRecord, loadJSON, saveJSON } from '../../shared/storage';

/**
 * Breakout's levels as data: the built-in layouts, the rules a layout must follow, and the level a
 * player draws in the editor, with how it is saved and read back. No Phaser here.
 */

/** Bricks per row. */
export const COLS = 10;
/** The most rows a level has, and the height of the editor's grid. */
export const MAX_ROWS = 8;
/** The most hits a brick takes. */
export const MAX_HP = 3;

/**
 * Level layouts, one string per row, COLS characters wide.
 *   .  empty
 *   1  normal brick (1 hit)
 *   2  armored brick (2 hits)
 *   3  heavy brick (3 hits)
 * After the last level, layouts repeat with a faster ball.
 */
export const LEVELS: string[][] = [
  [
    '1111111111',
    '1111111111',
    '1111111111',
    '1111111111',
  ],
  [
    '..222222..',
    '.11111111.',
    '1111111111',
    '1111111111',
    '.11111111.',
    '..111111..',
  ],
  [
    '2.2.2.2.2.',
    '.1.1.1.1.1',
    '2.2.2.2.2.',
    '.1.1.1.1.1',
    '2.2.2.2.2.',
    '.1.1.1.1.1',
  ],
  [
    '3........3',
    '23......32',
    '1123..3211',
    '1112332111',
    '1111221111',
    '..111111..',
  ],
  [
    '3333333333',
    '2........2',
    '2.111111.2',
    '2.1.22.1.2',
    '2.111111.2',
    '2........2',
    '2222222222',
  ],
];

const ROW = new RegExp(`^[.1-${MAX_HP}]{${COLS}}$`);

/**
 * Why a layout cannot be played, or null when it can: 1 to MAX_ROWS rows, each COLS characters of
 * `.` and `1` to `3`, with at least one brick.
 */
export function layoutProblem(layout: unknown): string | null {
  if (!Array.isArray(layout)) return 'a level is a list of rows';
  if (layout.length < 1 || layout.length > MAX_ROWS) return `a level has 1 to ${MAX_ROWS} rows`;
  for (const [i, row] of layout.entries()) {
    if (typeof row !== 'string' || !ROW.test(row)) return `row ${i + 1} must be ${COLS} characters of . and 1 to ${MAX_HP}`;
  }
  if (!layout.some((row: string) => /[1-9]/.test(row))) return 'a level needs at least one brick';
  return null;
}

/** The editor's level: MAX_ROWS rows of COLS cells, each the hits its brick takes, 0 for no brick. */
export type Grid = number[][];

export function emptyGrid(): Grid {
  return Array.from({ length: MAX_ROWS }, () => Array<number>(COLS).fill(0));
}

/** What a cell becomes when the editor changes it: empty, 1, 2, 3, then empty again. */
export function nextHp(hp: number): number {
  return hp >= MAX_HP || hp < 0 ? 0 : hp + 1;
}

export function brickCount(grid: Grid): number {
  return grid.reduce((sum, row) => sum + row.filter((hp) => hp > 0).length, 0);
}

/** A grid as a layout the game can build (see LEVELS). An empty grid gives a layout layoutProblem refuses. */
export function gridToLayout(grid: Grid): string[] {
  return grid.map((row) => row.map((hp) => (hp > 0 ? String(hp) : '.')).join(''));
}

/** Where the custom level is saved. */
export const CUSTOM_LEVEL_KEY = 'breakout:custom-level';

/**
 * The saved shape of a grid: its bricks only, as `"<row>:<col>": hits`. An object of numbers, so the
 * arcade's backups carry it; a merge keeps the level drawn on this device.
 */
export function gridToSaved(grid: Grid): Record<string, number> {
  const saved: Record<string, number> = {};
  grid.forEach((row, r) => row.forEach((hp, c) => {
    if (hp > 0) saved[`${r}:${c}`] = hp;
  }));
  return saved;
}

const CELL = /^(0|[1-9]\d?):(0|[1-9]\d?)$/;

/**
 * A grid from whatever was saved or restored from a backup, which is not trusted: anything but an
 * object of at most one entry per cell, each a cell on the grid with 1 to 3 hits, gives an empty grid.
 */
export function gridFromSaved(raw: unknown): Grid {
  const grid = emptyGrid();
  if (!isRecord(raw)) return grid;
  const entries = Object.entries(raw);
  if (entries.length > MAX_ROWS * COLS) return grid;
  for (const [key, hp] of entries) {
    const cell = CELL.exec(key);
    const r = Number(cell?.[1]);
    const c = Number(cell?.[2]);
    if (!cell || r >= MAX_ROWS || c >= COLS) return emptyGrid();
    if (typeof hp !== 'number' || !Number.isInteger(hp) || hp < 1 || hp > MAX_HP) return emptyGrid();
    grid[r][c] = hp;
  }
  return grid;
}

/** The level the player last drew on this device, or an empty grid. */
export function loadCustomGrid(): Grid {
  return gridFromSaved(loadJSON<unknown>(CUSTOM_LEVEL_KEY, null));
}

/** Saves the player's level. False when the browser refuses. */
export function saveCustomGrid(grid: Grid): boolean {
  return saveJSON(CUSTOM_LEVEL_KEY, gridToSaved(grid));
}

/** The query parameter that carries a shared level code, as in "?level=<code>". */
export const LEVEL_PARAM = 'level';
const CODE_LENGTH = MAX_ROWS * COLS;
const CODE = new RegExp(`^[0-${MAX_HP}]{${CODE_LENGTH}}$`);

/** A grid as an 80-digit level code, using 0 for empty cells and 1 to MAX_HP for bricks. */
export function gridToCode(grid: Grid): string {
  return gridToLayout(grid).join('').replace(/\./g, '0');
}

export type LevelCodeResult = { ok: true; grid: Grid } | { ok: false; reason: string };

/** Reads an 80-digit level code strictly, checking its length, digits and layoutProblem. */
export function parseLevelCode(raw: unknown): LevelCodeResult {
  if (typeof raw !== 'string') return { ok: false, reason: 'level code must be text' };
  if (raw.length !== CODE_LENGTH) return { ok: false, reason: `level code must be ${CODE_LENGTH} digits` };
  if (!CODE.test(raw)) return { ok: false, reason: `level code must use only digits 0 to ${MAX_HP}` };
  const layout: string[] = [];
  for (let r = 0; r < MAX_ROWS; r++) layout.push(raw.slice(r * COLS, (r + 1) * COLS).replace(/0/g, '.'));
  const problem = layoutProblem(layout);
  if (problem) return { ok: false, reason: problem };
  return { ok: true, grid: layout.map((row) => [...row].map((ch) => (ch === '.' ? 0 : Number(ch)))) };
}

/** The query string that opens a shared level code, e.g. "?level=...". */
export function levelQuery(code: string): string {
  return `?${LEVEL_PARAM}=${code}`;
}

/** The shared level in a page address's query string, or null when no level parameter is present. */
export function linkedLevel(search: string): LevelCodeResult | null {
  let raw: string | null;
  try {
    raw = new URLSearchParams(search).get(LEVEL_PARAM);
  } catch {
    return null;
  }
  return raw === null ? null : parseLevelCode(raw);
}

/** A page address's query without its level parameter, keeping anything else. */
export function withoutLevel(search: string): string {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search);
  } catch {
    return search;
  }
  if (!params.has(LEVEL_PARAM)) return search;
  params.delete(LEVEL_PARAM);
  const rest = params.toString();
  return rest ? `?${rest}` : '';
}
