import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  brickCount,
  COLS,
  CUSTOM_LEVEL_KEY,
  emptyGrid,
  gridFromSaved,
  gridToLayout,
  gridToSaved,
  layoutProblem,
  LEVELS,
  loadCustomGrid,
  MAX_HP,
  MAX_ROWS,
  nextHp,
  saveCustomGrid,
} from './levels';
import * as manifest from './trophies';
import { exportBackup, mergeBackup } from '../../shared/backup';
import { installMemoryStorage } from '../../shared/test-utils';

afterEach(() => vi.unstubAllGlobals());

const EMPTY_ROW = '.'.repeat(COLS);

describe('layoutProblem', () => {
  it('accepts every built-in level', () => {
    expect(LEVELS.length).toBeGreaterThan(0);
    for (const [i, layout] of LEVELS.entries()) expect(layoutProblem(layout), `level ${i + 1}`).toBeNull();
  });

  it('refuses a layout that is not a list of 1 to MAX_ROWS rows', () => {
    for (const bad of [null, undefined, 'x', 7, {}, []]) expect(layoutProblem(bad)).not.toBeNull();
    expect(layoutProblem(Array(MAX_ROWS).fill('1'.repeat(COLS)))).toBeNull();
    expect(layoutProblem(Array(MAX_ROWS + 1).fill('1'.repeat(COLS)))).toMatch(/rows/);
  });

  it('refuses a row of the wrong width or with a character it does not know', () => {
    expect(layoutProblem(['1'.repeat(COLS - 1)])).toMatch(/row 1/);
    expect(layoutProblem(['1'.repeat(COLS + 1)])).toMatch(/row 1/);
    expect(layoutProblem(['1'.repeat(COLS), `4${'1'.repeat(COLS - 1)}`])).toMatch(/row 2/);
    expect(layoutProblem([`x${'1'.repeat(COLS - 1)}`])).toMatch(/row 1/);
    expect(layoutProblem([`0${'1'.repeat(COLS - 1)}`])).toMatch(/row 1/);
    expect(layoutProblem([12 as unknown as string])).toMatch(/row 1/);
  });

  it('refuses a level with no brick', () => {
    expect(layoutProblem([EMPTY_ROW, EMPTY_ROW])).toMatch(/brick/);
    expect(layoutProblem([EMPTY_ROW, `${'.'.repeat(COLS - 1)}1`])).toBeNull();
  });
});

describe('the editor grid', () => {
  it('starts empty, MAX_ROWS by COLS', () => {
    const grid = emptyGrid();
    expect(grid).toHaveLength(MAX_ROWS);
    for (const row of grid) expect(row).toEqual(Array(COLS).fill(0));
    expect(brickCount(grid)).toBe(0);
    // Rows are separate lists: painting one cell does not paint a column.
    grid[0][0] = 1;
    expect(grid[1][0]).toBe(0);
  });

  it('cycles a cell through empty, 1, 2, 3 and back to empty', () => {
    expect([0, 1, 2, 3].map(nextHp)).toEqual([1, 2, 3, 0]);
    expect(nextHp(MAX_HP + 5)).toBe(0);
    expect(nextHp(-1)).toBe(0);
  });

  it('becomes a layout the game can play once it has a brick', () => {
    const grid = emptyGrid();
    expect(layoutProblem(gridToLayout(grid))).toMatch(/brick/);
    grid[0][0] = 3;
    grid[2][9] = 1;
    grid[MAX_ROWS - 1][4] = 2;
    const layout = gridToLayout(grid);
    expect(layout).toHaveLength(MAX_ROWS);
    expect(layout[0]).toBe(`3${'.'.repeat(COLS - 1)}`);
    expect(layout[2]).toBe(`${'.'.repeat(COLS - 1)}1`);
    expect(layout[MAX_ROWS - 1]).toBe('....2.....');
    expect(layoutProblem(layout)).toBeNull();
    expect(brickCount(grid)).toBe(3);
  });
});

describe('the saved custom level', () => {
  it('saves only the bricks and reads the same grid back', () => {
    const grid = emptyGrid();
    grid[0][0] = 1;
    grid[3][7] = 2;
    grid[MAX_ROWS - 1][COLS - 1] = 3;
    const saved = gridToSaved(grid);
    expect(saved).toEqual({ '0:0': 1, '3:7': 2, [`${MAX_ROWS - 1}:${COLS - 1}`]: 3 });
    expect(gridFromSaved(saved)).toEqual(grid);
    expect(gridToSaved(emptyGrid())).toEqual({});
    expect(gridFromSaved({})).toEqual(emptyGrid());
  });

  it('gives an empty grid for anything that is not an object', () => {
    for (const bad of [null, undefined, 7, 'x', true, [], [['1:1', 1]]]) expect(gridFromSaved(bad)).toEqual(emptyGrid());
  });

  it('gives an empty grid when any entry is not a brick on the grid', () => {
    const bad: Record<string, unknown>[] = [
      { '0:0': 1, [`${MAX_ROWS}:0`]: 1 },
      { '0:0': 1, [`0:${COLS}`]: 1 },
      { '0:0': 1, '-1:0': 1 },
      { '0:0': 1, '00:0': 1 },
      { '0:0': 1, '1.5:0': 1 },
      { '0:0': 1, ' 1:0': 1 },
      { '0:0': 1, '1:0:0': 1 },
      { '0:0': 1, rows: ['1111111111'] },
      { '0:0': 1, __proto__x: 1 },
      { '0:0': 0 },
      { '0:0': MAX_HP + 1 },
      { '0:0': 1.5 },
      { '0:0': '1' },
      { '0:0': null },
      { '0:0': Number.NaN },
      { '0:0': [1] },
    ];
    for (const raw of bad) expect(gridFromSaved(raw), JSON.stringify(raw)).toEqual(emptyGrid());
  });

  it('gives an empty grid for an object with more entries than the grid has cells', () => {
    const huge: Record<string, number> = {};
    for (let i = 0; i <= MAX_ROWS * COLS; i++) huge[`k${i}`] = 1;
    expect(gridFromSaved(huge)).toEqual(emptyGrid());
  });

  it('is saved under the game key and read back after a reload', () => {
    const storage = installMemoryStorage();
    expect(loadCustomGrid()).toEqual(emptyGrid());
    const grid = emptyGrid();
    grid[1][2] = 2;
    expect(saveCustomGrid(grid)).toBe(true);
    expect(JSON.parse(storage.data.get(`gh-arcade:${CUSTOM_LEVEL_KEY}`)!)).toEqual({ '1:2': 2 });
    expect(loadCustomGrid()).toEqual(grid);
  });

  it('reads damaged saved data as an empty grid', () => {
    for (const text of ['not json', '[1,2]', '"x"', '{"9:9":1}', '{"0:0":7}']) {
      installMemoryStorage({ [`gh-arcade:${CUSTOM_LEVEL_KEY}`]: text });
      expect(loadCustomGrid(), text).toEqual(emptyGrid());
    }
  });

  it('is listed for backups, and is not a best score', () => {
    expect(CUSTOM_LEVEL_KEY).toBe('breakout:custom-level');
    expect(manifest.SAVE_KEYS[CUSTOM_LEVEL_KEY]).toBe('higher');
    expect(Object.keys(manifest)).not.toContain('BEST_KEYS');
  });

  it('is carried by a backup, and a merge keeps the tougher brick of each cell', () => {
    const storage = installMemoryStorage();
    const there = emptyGrid();
    there[0][0] = 1;
    there[0][1] = 3;
    saveCustomGrid(there);
    const backup = exportBackup();
    expect(backup.data[CUSTOM_LEVEL_KEY]).toEqual({ '0:0': 1, '0:1': 3 });

    const here = emptyGrid();
    here[0][0] = 2;
    here[5][5] = 1;
    saveCustomGrid(here);
    expect(mergeBackup(backup).ok).toBe(true);
    expect(JSON.parse(storage.data.get(`gh-arcade:${CUSTOM_LEVEL_KEY}`)!)).toEqual({ '0:0': 2, '0:1': 3, '5:5': 1 });
    const merged = emptyGrid();
    merged[0][0] = 2;
    merged[0][1] = 3;
    merged[5][5] = 1;
    expect(loadCustomGrid()).toEqual(merged);
  });
});
