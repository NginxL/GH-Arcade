import { BLANK, type Clues, cluesOf, FILLED } from './clues';
import { type Difficulty, MAX_ATTEMPTS, MAX_DENSITY, MIRROR_CHANCE, REPAIR_SHARE } from './config';
import { solvePuzzle } from './solver';

/**
 * Makes nonogram puzzles: a random picture, its clues, and a check that line logic alone solves it.
 * Everything random comes from the `next` it is given, so a seeded generator makes the same puzzle
 * for everyone. No Phaser here.
 */

export interface Puzzle {
  size: number;
  /** The picture the clues were taken from: FILLED or BLANK per cell, row by row. */
  picture: number[];
  clues: Clues;
  /** True when line logic alone solves it, so it has one answer and needs no guessing. */
  lineSolvable: boolean;
  /** How many pictures were tried to get it. */
  attempts: number;
}

/**
 * A random picture: noise blurred into soft shapes, then cut at the level that fills the wanted
 * share of the board. Blurred noise gives blobs and strokes, which read as pictures and solve by
 * logic far more often than salt-and-pepper noise. Some pictures mirror left to right.
 */
export function randomPicture(d: Pick<Difficulty, 'size' | 'densityMin' | 'densityMax' | 'smooth'>, next: () => number): { picture: number[]; mirrored: boolean } {
  const { size } = d;
  const mirrored = next() < MIRROR_CHANCE;
  const density = d.densityMin + next() * (d.densityMax - d.densityMin);
  let field: number[] = [];
  for (let i = 0; i < size * size; i++) field.push(next());

  for (let pass = 0; pass < d.smooth; pass++) {
    const blurred: number[] = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        // The cell itself counts double, so one pass softens the noise without flattening it.
        let sum = field[r * size + c] * 2;
        let weight = 2;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const rr = r + dr;
            const cc = c + dc;
            if ((dr === 0 && dc === 0) || rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
            sum += field[rr * size + cc];
            weight++;
          }
        }
        blurred.push(sum / weight);
      }
    }
    field = blurred;
  }

  if (mirrored) {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size / 2; c++) {
        const a = r * size + c;
        const b = r * size + (size - 1 - c);
        field[a] = field[b] = (field[a] + field[b]) / 2;
      }
    }
  }

  // Cut at the value that leaves `density` of the cells above it.
  const sorted = [...field].sort((a, b) => b - a);
  const wanted = Math.max(1, Math.min(size * size, Math.round(size * size * density)));
  const level = sorted[wanted - 1];
  return { picture: field.map((v) => (v >= level ? FILLED : BLANK)), mirrored };
}

/** True when every row and column has a filled cell, and the picture is not close to a full slab. */
function looksGood(picture: readonly number[], clues: Clues): boolean {
  const filled = picture.reduce((n, c) => n + (c === FILLED ? 1 : 0), 0);
  if (filled / picture.length > MAX_DENSITY) return false;
  return clues.rows.every((line) => line.length > 0) && clues.cols.every((line) => line.length > 0);
}

/**
 * A puzzle of the given difficulty that line logic solves from start to finish. Pictures the solver
 * gets stuck on are nudged first: an undecided empty cell is filled in (with its mirror image, in a
 * mirrored picture) and the solver runs again, a few times over. A picture that still does not
 * work is dropped for the next one. After MAX_ATTEMPTS pictures, which does not happen in practice,
 * the one that left the fewest cells undecided is returned with `lineSolvable` false: it is still
 * playable, since the game accepts any filling that fits the clues.
 */
export function generatePuzzle(d: Pick<Difficulty, 'size' | 'densityMin' | 'densityMax' | 'smooth'>, next: () => number): Puzzle {
  const { size } = d;
  const repairs = Math.ceil(size * size * REPAIR_SHARE);
  let best: Puzzle | null = null;
  let bestUnknown = Infinity;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const { picture, mirrored } = randomPicture(d, next);
    let clues = cluesOf(picture, size);
    let result = solvePuzzle(clues);
    for (let step = 0; step < repairs && !result.solved; step++) {
      const open: number[] = [];
      for (let i = 0; i < picture.length; i++) if (result.cells[i] === BLANK && picture[i] === BLANK) open.push(i);
      if (!open.length) break;
      const index = open[Math.floor(next() * open.length)];
      picture[index] = FILLED;
      if (mirrored) picture[index - (index % size) + (size - 1 - (index % size))] = FILLED;
      clues = cluesOf(picture, size);
      result = solvePuzzle(clues);
    }
    if (!looksGood(picture, clues)) continue;
    if (result.solved) return { size, picture, clues, lineSolvable: true, attempts: attempt };
    if (result.unknown < bestUnknown) {
      bestUnknown = result.unknown;
      best = { size, picture, clues, lineSolvable: false, attempts: attempt };
    }
  }
  if (best) return { ...best, attempts: MAX_ATTEMPTS };
  // Every picture was thrown out for its looks, which needs absurd settings: a plain frame always solves.
  const picture: number[] = [];
  for (let i = 0; i < size * size; i++) {
    const r = Math.floor(i / size);
    const c = i % size;
    picture.push(r === 0 || c === 0 || r === size - 1 || c === size - 1 ? FILLED : BLANK);
  }
  return { size, picture, clues: cluesOf(picture, size), lineSolvable: true, attempts: MAX_ATTEMPTS };
}
