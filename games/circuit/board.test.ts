import { describe, expect, it } from 'vitest';
import { createRng, dailyRng } from '../../shared/rng';
import { BOARDS, WINDING } from './config';
import {
  arms,
  type Board,
  buildTree,
  E,
  generateBoard,
  isSolved,
  linked,
  litTiles,
  looseEnds,
  N,
  neighbor,
  opposite,
  powerDepths,
  rotate,
  S,
  SHAPE_MASK,
  shapeOf,
  turnsBetween,
  turnTile,
  W,
} from './board';

const SEEDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

/** A hand-made board, so a test can say exactly which wires are where. */
function board(cols: number, rows: number, masks: number[], source = 0): Board {
  return { cols, rows, source, masks: [...masks], solution: [...masks], par: 0 };
}

function solved(b: Board): Board {
  return { ...b, masks: [...b.solution] };
}

describe('rotate', () => {
  it('turns clockwise one side at a time', () => {
    expect(rotate(N, 1)).toBe(E);
    expect(rotate(E, 1)).toBe(S);
    expect(rotate(S, 1)).toBe(W);
    expect(rotate(W, 1)).toBe(N);
  });

  it('turns counter-clockwise for negative turns', () => {
    expect(rotate(N, -1)).toBe(W);
    expect(rotate(N | E, -1)).toBe(W | N);
    expect(rotate(N | E, -5)).toBe(W | N);
  });

  it('comes back after four turns and keeps the number of arms', () => {
    for (let mask = 1; mask < 16; mask++) {
      expect(rotate(mask, 4)).toBe(mask);
      expect(rotate(rotate(mask, 1), -1)).toBe(mask);
      expect(arms(rotate(mask, 1))).toBe(arms(mask));
    }
  });

  it('leaves a cross as it is and flips a straight every turn', () => {
    expect(rotate(15, 1)).toBe(15);
    expect(rotate(N | S, 1)).toBe(E | W);
    expect(rotate(N | S, 2)).toBe(N | S);
  });
});

describe('shapes', () => {
  it('names every mask and the turns that draw it', () => {
    for (let mask = 1; mask < 16; mask++) {
      const { shape, turns } = shapeOf(mask);
      expect(rotate(SHAPE_MASK[shape], turns)).toBe(mask);
    }
    expect(shapeOf(E).shape).toBe('end');
    expect(shapeOf(E | W).shape).toBe('straight');
    expect(shapeOf(S | W).shape).toBe('elbow');
    expect(shapeOf(N | E | W).shape).toBe('tee');
    expect(shapeOf(15).shape).toBe('cross');
  });

  it('counts the fewest turns between two positions of a tile', () => {
    expect(turnsBetween(N, N)).toBe(0);
    expect(turnsBetween(N, E)).toBe(1);
    expect(turnsBetween(N, S)).toBe(2);
    // Three turns clockwise is one turn the other way.
    expect(turnsBetween(N, W)).toBe(1);
    expect(turnsBetween(N | S, E | W)).toBe(1);
    expect(turnsBetween(15, 15)).toBe(0);
  });

  it('knows opposites', () => {
    expect(opposite(N)).toBe(S);
    expect(opposite(S)).toBe(N);
    expect(opposite(E)).toBe(W);
    expect(opposite(W)).toBe(E);
  });
});

describe('neighbor and cursor', () => {
  it('finds neighbors and stops at the walls', () => {
    // 3 columns by 2 rows: index 4 is the middle of the bottom row.
    expect(neighbor(3, 2, 4, N)).toBe(1);
    expect(neighbor(3, 2, 4, E)).toBe(5);
    expect(neighbor(3, 2, 4, W)).toBe(3);
    expect(neighbor(3, 2, 4, S)).toBe(-1);
    expect(neighbor(3, 2, 2, E)).toBe(-1);
    expect(neighbor(3, 2, 3, W)).toBe(-1);
    expect(neighbor(3, 2, 0, N)).toBe(-1);
  });
});

describe('buildTree', () => {
  it('joins every tile with exactly one path and no wire into a wall', () => {
    for (const { cols, rows } of BOARDS) {
      for (const seed of SEEDS) {
        const masks = buildTree(cols, rows, createRng(`${seed}:${cols}x${rows}`).next, 0.6);
        const b = board(cols, rows, masks);
        expect(masks.every((m) => m > 0)).toBe(true);
        expect(looseEnds(b)).toBe(0);
        expect(litTiles(b).every(Boolean)).toBe(true);
        // A tree over n tiles has n - 1 wires, each counted from both of its ends.
        expect(masks.reduce((sum, m) => sum + arms(m), 0)).toBe(2 * (cols * rows - 1));
      }
    }
  });

  it('works at either extreme of winding', () => {
    for (const winding of [0, 1]) {
      const masks = buildTree(6, 5, createRng(`w${winding}`).next, winding);
      expect(isSolved(board(6, 5, masks))).toBe(true);
    }
  });
});

describe('generateBoard', () => {
  it('pins the first board of a past daily', () => {
    expect(generateBoard(5, 5, dailyRng('circuit', '2026-11-13', 'board:0').next, WINDING)).toEqual({
      cols: 5, rows: 5, source: 20, par: 24,
      masks: [2, 13, 2, 4, 3, 6, 9, 9, 13, 3, 3, 9, 8, 14, 8, 3, 3, 12, 7, 1, 9, 10, 12, 9, 12],
      solution: [2, 14, 8, 2, 12, 6, 9, 6, 14, 9, 3, 12, 1, 7, 8, 6, 9, 6, 13, 4, 3, 10, 9, 3, 9],
    });
  });

  it('gives the same board for the same seed', () => {
    const a = generateBoard(7, 7, createRng('daily').next);
    const b = generateBoard(7, 7, createRng('daily').next);
    expect(a).toEqual(b);
  });

  it('gives different boards for different seeds', () => {
    const a = generateBoard(7, 7, createRng('one').next);
    const b = generateBoard(7, 7, createRng('two').next);
    expect(a.solution).not.toEqual(b.solution);
  });

  it('is solved by its tree and not as it is handed over', () => {
    for (const { cols, rows } of BOARDS) {
      for (const seed of SEEDS) {
        const b = generateBoard(cols, rows, createRng(`${seed}:${cols}x${rows}`).next);
        expect(b.masks).toHaveLength(cols * rows);
        expect(b.source).toBeGreaterThanOrEqual(0);
        expect(b.source).toBeLessThan(cols * rows);
        expect(isSolved(b)).toBe(false);
        expect(isSolved(solved(b))).toBe(true);
      }
    }
  });

  it('only turns tiles: every tile keeps its shape', () => {
    const b = generateBoard(8, 8, createRng('shapes').next);
    b.masks.forEach((mask, i) => {
      expect(shapeOf(mask).shape).toBe(shapeOf(b.solution[i]).shape);
      expect(turnsBetween(mask, b.solution[i])).toBeLessThanOrEqual(2);
    });
  });

  it('can be solved in exactly par turns, and par is at least one', () => {
    for (const seed of SEEDS) {
      const b = generateBoard(6, 6, createRng(seed).next);
      expect(b.par).toBeGreaterThan(0);
      let turns = 0;
      for (let i = 0; i < b.masks.length; i++) {
        // Turn each tile the short way round until it matches the tree.
        const dir = rotate(b.masks[i], 1) === b.solution[i] || rotate(b.masks[i], 2) === b.solution[i] ? 1 : -1;
        while (b.masks[i] !== b.solution[i]) {
          turnTile(b, i, dir);
          turns++;
        }
      }
      expect(turns).toBe(b.par);
      expect(isSolved(b)).toBe(true);
    }
  });

  it('unscrambles a board that the random turns happened to leave solved', () => {
    // A source of zeros turns no tile, so the scramble alone would hand over a solved board.
    const b = generateBoard(4, 4, () => 0);
    expect(isSolved(b)).toBe(false);
    expect(b.par).toBe(1);
    expect(isSolved(solved(b))).toBe(true);
  });

  it('makes the smallest board there is', () => {
    const b = generateBoard(2, 1, createRng('tiny').next);
    expect(isSolved(b)).toBe(false);
    expect(isSolved(solved(b))).toBe(true);
  });
});

describe('power', () => {
  // Three tiles in a row: a dead end, a straight and a dead end.
  const row = () => board(3, 1, [E, E | W, W]);

  it('lights every tile of a joined row', () => {
    expect(litTiles(row())).toEqual([true, true, true]);
    expect(powerDepths(row())).toEqual([0, 1, 2]);
    expect(isSolved(row())).toBe(true);
  });

  it('measures depth from wherever the source is', () => {
    const b = row();
    b.source = 2;
    expect(powerDepths(b)).toEqual([2, 1, 0]);
  });

  it('stops at a tile that does not point back', () => {
    const b = row();
    turnTile(b, 1, 1);
    expect(b.masks[1]).toBe(N | S);
    expect(litTiles(b)).toEqual([true, false, false]);
    expect(isSolved(b)).toBe(false);
    turnTile(b, 1, -1);
    expect(isSolved(b)).toBe(true);
  });

  it('needs the wire from both sides to join', () => {
    const b = row();
    expect(linked(b, 0, E)).toBe(true);
    expect(linked(b, 1, W)).toBe(true);
    turnTile(b, 2, 1);
    // The middle tile still points east, but the last one now points north at the wall.
    expect(linked(b, 1, E)).toBe(false);
    expect(linked(b, 2, N)).toBe(false);
    expect(litTiles(b)).toEqual([true, true, false]);
    expect(looseEnds(b)).toBe(2);
  });

  it('always lights the source, even alone', () => {
    const b = board(2, 2, [N, N, N, N], 3);
    expect(litTiles(b)).toEqual([false, false, false, true]);
  });

  it('is not solved while a wire end is open, even with every tile lit', () => {
    // Both tiles are joined, but the first also points west at the wall.
    const b = board(2, 1, [E | W, W]);
    expect(litTiles(b)).toEqual([true, true]);
    expect(looseEnds(b)).toBe(1);
    expect(isSolved(b)).toBe(false);
  });

  it('is not solved by two joined groups that power does not cross between', () => {
    // Two separate pairs: no loose ends, but the second pair is dark.
    const b = board(2, 2, [E, W, E, W]);
    expect(looseEnds(b)).toBe(0);
    expect(litTiles(b)).toEqual([true, true, false, false]);
    expect(isSolved(b)).toBe(false);
  });

  it('judges the wires as they are, not against the tree the board was built from', () => {
    // A 2x2 ring opened at the top: down the left side, along the bottom and up the right.
    const b = board(2, 2, [S, S, N | E, N | W]);
    b.solution = [N, N, N, N];
    expect(isSolved(b)).toBe(true);
    expect(powerDepths(b)).toEqual([0, 3, 1, 2]);
  });
});
