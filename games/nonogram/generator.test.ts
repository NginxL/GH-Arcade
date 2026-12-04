import { describe, expect, it } from 'vitest';
import { cluesOf, FILLED, isSolved } from './clues';
import { DAILY_DIFFICULTY, DIFFICULTIES, DIFFICULTY_ORDER, MAX_ATTEMPTS, MAX_DENSITY } from './config';
import { generatePuzzle, randomPicture } from './generator';
import { solvePuzzle } from './solver';
import { createRng, dailyRng } from '../../shared/rng';

/** How many seeds are tried per size: enough to catch a generator that leans on luck, quick enough to run every time. */
const SEEDS = 40;

describe('randomPicture', () => {
  it('fills about the share of cells the difficulty asks for', () => {
    for (const id of DIFFICULTY_ORDER) {
      const d = DIFFICULTIES[id];
      for (let seed = 0; seed < 10; seed++) {
        const { picture } = randomPicture(d, createRng(`picture:${id}:${seed}`).next);
        expect(picture).toHaveLength(d.size * d.size);
        const share = picture.filter((c) => c === FILLED).length / picture.length;
        // Ties in the blurred noise (a mirrored picture has many) can carry a few cells over the cut.
        expect(share).toBeGreaterThanOrEqual(d.densityMin - 0.03);
        expect(share).toBeLessThanOrEqual(d.densityMax + 0.08);
      }
    }
  });

  it('mirrors left to right when it says so', () => {
    const d = DIFFICULTIES.medium;
    let seen = 0;
    for (let seed = 0; seed < 30; seed++) {
      const { picture, mirrored } = randomPicture(d, createRng(`mirror:${seed}`).next);
      if (!mirrored) continue;
      seen++;
      for (let r = 0; r < d.size; r++) {
        const row = picture.slice(r * d.size, r * d.size + d.size);
        expect(row).toEqual([...row].reverse());
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(seen).toBeLessThan(30);
  });
});

describe('generatePuzzle', () => {
  it('makes the same puzzle from the same seed', () => {
    for (const id of DIFFICULTY_ORDER) {
      const a = generatePuzzle(DIFFICULTIES[id], createRng(`same:${id}`).next);
      const b = generatePuzzle(DIFFICULTIES[id], createRng(`same:${id}`).next);
      expect(a).toEqual(b);
    }
  });

  it('makes different puzzles from different seeds', () => {
    const a = generatePuzzle(DIFFICULTIES.medium, createRng('one').next);
    const b = generatePuzzle(DIFFICULTIES.medium, createRng('two').next);
    expect(a.picture).not.toEqual(b.picture);
  });

  it('gives everyone the same daily puzzle, and another the next day', () => {
    const d = DIFFICULTIES[DAILY_DIFFICULTY];
    const today = generatePuzzle(d, dailyRng('nonogram', '2026-12-03', 'puzzle').next);
    expect(generatePuzzle(d, dailyRng('nonogram', '2026-12-03', 'puzzle').next)).toEqual(today);
    expect(generatePuzzle(d, dailyRng('nonogram', '2026-12-04', 'puzzle').next).picture).not.toEqual(today.picture);
  });

  for (const id of DIFFICULTY_ORDER) {
    const d = DIFFICULTIES[id];
    it(`makes ${d.size}x${d.size} puzzles that line logic solves with no guessing`, () => {
      for (let seed = 0; seed < SEEDS; seed++) {
        const puzzle = generatePuzzle(d, createRng(`solvable:${id}:${seed}`).next);
        expect(puzzle.size).toBe(d.size);
        expect(puzzle.picture).toHaveLength(d.size * d.size);
        expect(puzzle.lineSolvable, `seed ${seed}`).toBe(true);
        // Checked again from the clues alone, as a player meets them.
        const result = solvePuzzle(puzzle.clues);
        expect(result.solved, `seed ${seed}`).toBe(true);
        // One answer: what the solver finds is the picture, cell for cell.
        expect(result.cells.map((c) => (c === FILLED ? FILLED : 0))).toEqual(puzzle.picture);
      }
    });

    it(`gives ${d.size}x${d.size} puzzles clues that match their picture and a picture worth solving`, () => {
      for (let seed = 0; seed < SEEDS; seed++) {
        const { picture, clues } = generatePuzzle(d, createRng(`shape:${id}:${seed}`).next);
        expect(clues).toEqual(cluesOf(picture, d.size));
        expect(isSolved(picture, d.size, clues)).toBe(true);
        expect(clues.rows).toHaveLength(d.size);
        expect(clues.cols).toHaveLength(d.size);
        // No empty line, and not a slab.
        for (const line of [...clues.rows, ...clues.cols]) expect(line.length).toBeGreaterThan(0);
        const share = picture.filter((c) => c === FILLED).length / picture.length;
        expect(share).toBeLessThanOrEqual(MAX_DENSITY);
        expect(share).toBeGreaterThan(0.3);
      }
    });
  }

  it('finds a puzzle within a few pictures', () => {
    for (const id of DIFFICULTY_ORDER) {
      let most = 0;
      for (let seed = 0; seed < SEEDS; seed++) most = Math.max(most, generatePuzzle(DIFFICULTIES[id], createRng(`tries:${id}:${seed}`).next).attempts);
      expect(most, id).toBeLessThan(40);
    }
  });

  it('falls back to the closest picture, still playable, when line logic solves none of them', () => {
    // Thin salt-and-pepper noise: plenty of pictures pass for their looks, but lone cells leave line
    // logic guessing, and the few repairs allowed do not rescue them.
    const sparse = { size: 10, densityMin: 0.2, densityMax: 0.2, smooth: 0 };
    for (let seed = 0; seed < 4; seed++) {
      const puzzle = generatePuzzle(sparse, createRng(`fallback:${seed}`).next);
      expect(puzzle.lineSolvable, `seed ${seed}`).toBe(false);
      expect(puzzle.attempts).toBe(MAX_ATTEMPTS);
      expect(puzzle.size).toBe(sparse.size);
      expect(puzzle.picture).toHaveLength(sparse.size * sparse.size);
      // The flag is honest: the solver is left with cells it cannot decide.
      const result = solvePuzzle(puzzle.clues);
      expect(result.solved).toBe(false);
      expect(result.unknown).toBeGreaterThan(0);
      // The clues are the repaired picture's own, so filling in the picture wins the game.
      expect(puzzle.clues).toEqual(cluesOf(puzzle.picture, sparse.size));
      expect(isSolved(puzzle.picture, sparse.size, puzzle.clues)).toBe(true);
      for (const line of [...puzzle.clues.rows, ...puzzle.clues.cols]) expect(line.length).toBeGreaterThan(0);
      const share = puzzle.picture.filter((c) => c === FILLED).length / puzzle.picture.length;
      expect(share).toBeLessThanOrEqual(MAX_DENSITY);
      // The same seed falls back to the same puzzle.
      expect(generatePuzzle(sparse, createRng(`fallback:${seed}`).next)).toEqual(puzzle);
    }
  });

  it('falls back to a playable puzzle when nothing passes', () => {
    // A stuck generator: flat noise cuts into a full slab every time, which is thrown out for its looks.
    const puzzle = generatePuzzle({ size: 4, densityMin: 0.5, densityMax: 0.5, smooth: 0 }, () => 0.5);
    expect(puzzle.picture).toHaveLength(16);
    expect(puzzle.picture).toContain(FILLED);
    expect(solvePuzzle(puzzle.clues).solved).toBe(true);
    expect(puzzle.clues).toEqual(cluesOf(puzzle.picture, 4));
    expect(isSolved(puzzle.picture, 4, puzzle.clues)).toBe(true);
  });
});
