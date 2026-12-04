import { describe, expect, it } from 'vitest';
import { BLANK, cluesOf, FILLED, isSolved, MARKED } from './clues';
import { solveLine, solvePuzzle } from './solver';

const cells = (text: string): number[] => [...text.replace(/\s/g, '')].map((ch) => (ch === '#' ? FILLED : ch === 'x' ? MARKED : BLANK));
const blank = (n: number): number[] => new Array<number>(n).fill(BLANK);
const show = (line: readonly number[] | null): string | null => (line ? line.map((c) => (c === FILLED ? '#' : c === MARKED ? 'x' : '.')).join('') : null);

describe('solveLine', () => {
  it('fills a line its clue covers', () => {
    expect(show(solveLine([5], blank(5)))).toBe('#####');
  });

  it('marks every cell of a line with no clue', () => {
    expect(show(solveLine([], blank(4)))).toBe('xxxx');
    expect(show(solveLine([0], blank(4)))).toBe('xxxx');
  });

  it('solves a line whose runs only fit one way', () => {
    expect(show(solveLine([2, 2], blank(5)))).toBe('##x##');
    expect(show(solveLine([1, 1, 1], blank(5)))).toBe('#x#x#');
  });

  it('fills the overlap of a long run', () => {
    expect(show(solveLine([4], blank(5)))).toBe('.###.');
    expect(show(solveLine([3], blank(5)))).toBe('..#..');
    expect(show(solveLine([2], blank(5)))).toBe('.....');
  });

  it('fills the overlap of each run of several', () => {
    // 3 and 4 in ten cells have two cells of slack.
    expect(show(solveLine([3, 4], blank(10)))).toBe('..#...##..');
  });

  it('grows a run away from an edge', () => {
    expect(show(solveLine([3], cells('#....')))).toBe('###xx');
    expect(show(solveLine([3], cells('.#...')))).toBe('.##.x');
  });

  it('marks the cells no run can reach', () => {
    expect(show(solveLine([2], cells('..#..')))).toBe('x.#.x');
    expect(show(solveLine([1], cells('..#..')))).toBe('xx#xx');
  });

  it('uses X marks to pin a run down', () => {
    expect(show(solveLine([3], cells('.x...')))).toBe('xx###');
    expect(show(solveLine([2, 1], cells('..x..')))).toBe('##x..');
  });

  it('closes off a finished run', () => {
    expect(show(solveLine([2, 1], cells('##...')))).toBe('##x..');
    expect(show(solveLine([1, 2], cells('#....')))).toBe('#x.#.');
  });

  it('joins two filled cells that must be one run', () => {
    expect(show(solveLine([4], cells('.#.#..')))).toBe('.###.x');
  });

  it('keeps what is already known', () => {
    expect(show(solveLine([1], cells('x...x')))).toBe('x...x');
  });

  it('returns null when nothing fits', () => {
    expect(solveLine([3, 2], blank(5))).toBeNull();
    expect(solveLine([2], cells('#.#..'))).toBeNull();
    expect(solveLine([3], cells('.x.x.'))).toBeNull();
    expect(solveLine([], cells('..#'))).toBeNull();
    expect(solveLine([1], cells('xxx'))).toBeNull();
  });

  it('never decides a cell that two arrangements disagree on', () => {
    // Brute force over every filling of a short line, for every clue list that fits it.
    const n = 7;
    const byClue = new Map<string, number[][]>();
    for (let mask = 0; mask < 1 << n; mask++) {
      const line = Array.from({ length: n }, (_, i) => ((mask >> i) & 1 ? FILLED : MARKED));
      const runs: number[] = [];
      let run = 0;
      for (const c of [...line, MARKED]) {
        if (c === FILLED) run++;
        else if (run) {
          runs.push(run);
          run = 0;
        }
      }
      const key = runs.join(',');
      byClue.set(key, [...(byClue.get(key) ?? []), line]);
    }
    for (const [key, lines] of byClue) {
      const clues = key ? key.split(',').map(Number) : [];
      const expected = Array.from({ length: n }, (_, i) => (lines.every((l) => l[i] === lines[0][i]) ? lines[0][i] : BLANK));
      expect(solveLine(clues, blank(n)), key).toEqual(expected);
    }
  });
});

describe('solvePuzzle', () => {
  it('solves a known puzzle by line logic', () => {
    const picture = cells(`
      .###.
      #####
      ##.##
      #####
      .###.
    `);
    const clues = cluesOf(picture, 5);
    expect(clues.rows).toEqual([[3], [5], [2, 2], [5], [3]]);
    const result = solvePuzzle(clues);
    expect(result.solved).toBe(true);
    expect(result.contradiction).toBe(false);
    expect(result.unknown).toBe(0);
    expect(result.cells.map((c) => (c === FILLED ? FILLED : BLANK))).toEqual(picture);
    expect(isSolved(result.cells, 5, clues)).toBe(true);
  });

  it('needs several sweeps when lines depend on each other', () => {
    const picture = cells(`
      ..#..
      .##..
      ##..#
      ##.##
      ..###
    `);
    const result = solvePuzzle(cluesOf(picture, 5));
    expect(result.solved).toBe(true);
    expect(result.cells.map((c) => (c === FILLED ? FILLED : BLANK))).toEqual(picture);
    // The last sweep only confirms nothing is left to find, so a puzzle solved in one sweep counts two.
    expect(result.passes).toBeGreaterThan(2);
  });

  it('stops without guessing when a puzzle has two answers', () => {
    // A diagonal and its mirror image share every clue.
    const result = solvePuzzle(cluesOf(cells('#. .#'), 2));
    expect(result.solved).toBe(false);
    expect(result.contradiction).toBe(false);
    expect(result.unknown).toBe(4);
    expect(result.cells).toEqual(blank(4));
  });

  it('continues from cells already known', () => {
    const clues = cluesOf(cells('#. .#'), 2);
    const result = solvePuzzle(clues, cells('#. ..'));
    expect(result.solved).toBe(true);
    expect(result.cells).toEqual(cells('#x x#'));
  });

  it('reports clues that contradict each other', () => {
    const result = solvePuzzle({ rows: [[2], [2]], cols: [[2], []] });
    expect(result.contradiction).toBe(true);
    expect(result.solved).toBe(false);
  });
});
