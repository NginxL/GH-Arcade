import { describe, expect, it } from 'vitest';
import { createRng } from '../../shared/rng';
import { BLANK, cluesOf, FILLED, MARKED } from './clues';
import { DAILY_DIFFICULTY, DIFFICULTIES, DIFFICULTY_ORDER, type DifficultyId } from './config';
import { generatePuzzle } from './generator';
import { gameFromSaved, gameToSaved, puzzleFromPicture, type SavedGame } from './saved';

const TODAY = '2026-12-04';

/** A puzzle a few moves in: two filled cells from the picture and one X on a blank cell. */
function gameOn(difficulty: DifficultyId, seed = 7, day: string | null = null): SavedGame {
  const { picture } = generatePuzzle(DIFFICULTIES[difficulty], createRng(`saved:${seed}`).next);
  const cells = picture.map(() => BLANK);
  const filled = picture.flatMap((p, i) => (p === FILLED ? [i] : []));
  cells[filled[0]] = FILLED;
  cells[filled[1]] = FILLED;
  cells[picture.indexOf(BLANK)] = MARKED;
  return { difficulty, day, elapsedMs: 61_234, picture: [...picture], cells };
}

/** A saved puzzle with some fields changed and the checksum made to fit, as a careful forger would. */
function forged(saved: Record<string, number>, changes: Record<string, number>): Record<string, number> {
  const base: Record<string, number> = { ...saved, ...changes };
  // The same FNV-1a as saved.ts, worked out by hand so a change to either shows up here.
  let hash = 0x811c9dc5;
  for (const key of Object.keys(base).sort()) {
    if (key === 'sum') continue;
    const text = `${key}=${String(base[key])};`;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return { ...base, sum: hash >>> 0 };
}

describe('gameToSaved and gameFromSaved', () => {
  it.each(DIFFICULTY_ORDER)('brings a %s puzzle back exactly, with its time', (difficulty) => {
    const game = gameOn(difficulty);
    const back = gameFromSaved(gameToSaved(game), TODAY);
    expect(back).toEqual({ ...game, day: null });
  });

  it('saves an object of whole numbers only, which is what a backup carries', () => {
    const saved = gameToSaved(gameOn('hard'));
    for (const value of Object.values(saved)) expect(Number.isInteger(value) && value >= 0).toBe(true);
    expect(gameFromSaved(JSON.parse(JSON.stringify(saved)), TODAY)).not.toBeNull();
  });

  it('rebuilds the same clues from the saved picture', () => {
    const game = gameOn('medium');
    const back = gameFromSaved(gameToSaved(game), TODAY)!;
    const size = DIFFICULTIES.medium.size;
    expect(puzzleFromPicture(back.picture, size).clues).toEqual(cluesOf(game.picture, size));
  });

  it('offers a daily puzzle only on its own day, and only at the daily size', () => {
    const saved = gameToSaved(gameOn(DAILY_DIFFICULTY, 3, TODAY));
    expect(gameFromSaved(saved, TODAY)?.day).toBe(TODAY);
    expect(gameFromSaved(saved, '2026-12-05')).toBeNull();
    const other = DIFFICULTY_ORDER.find((id) => id !== DAILY_DIFFICULTY)!;
    expect(gameFromSaved(gameToSaved(gameOn(other, 3, TODAY)), TODAY)).toBeNull();
  });

  it('refuses anything that is not a saved puzzle', () => {
    for (const raw of [null, undefined, 3, 'puzzle', [], {}, { v: 1 }, { v: 1, d: 0 }]) expect(gameFromSaved(raw, TODAY)).toBeNull();
  });

  it('refuses a field that was changed, missing or added without the checksum', () => {
    const saved = gameToSaved(gameOn('medium'));
    expect(gameFromSaved({ ...saved, t: saved.t + 1 }, TODAY)).toBeNull();
    const { f2: _dropped, ...missing } = saved;
    expect(gameFromSaved(missing, TODAY)).toBeNull();
    expect(gameFromSaved({ ...saved, extra: 1 }, TODAY)).toBeNull();
  });

  it('refuses bad values even when the checksum fits', () => {
    const saved = gameToSaved(gameOn('easy'));
    expect(gameFromSaved(forged(saved, {}), TODAY)).not.toBeNull();
    const cases: Record<string, number>[] = [{ v: 2 }, { d: 3 }, { d: 0.5 }, { t: -1 }, { t: 1.5 }, { t: 360_000_001 }, { day: -1 }, { p0: 2 ** 5 }, { f0: -1 }];
    for (const changes of cases) expect(gameFromSaved(forged(saved, changes), TODAY), JSON.stringify(changes)).toBeNull();
    // A cell both filled and marked.
    expect(gameFromSaved(forged(saved, { f0: 1, x0: 1 }), TODAY)).toBeNull();
    // A blank picture.
    const blank = Object.fromEntries(Array.from({ length: 5 }, (_, r) => [`p${r}`, 0]));
    expect(gameFromSaved(forged(saved, blank), TODAY)).toBeNull();
    // Text where a number belongs.
    expect(gameFromSaved(forged(saved, { t: '5' as unknown as number }), TODAY)).toBeNull();
  });

  it('refuses a puzzle that is already solved', () => {
    const game = gameOn('easy');
    game.cells = [...game.picture];
    expect(gameFromSaved(gameToSaved(game), TODAY)).toBeNull();
  });

  it('drops two different puzzles merged field by field, as a backup merge would', () => {
    const a = gameToSaved(gameOn('medium', 1));
    const b = gameToSaved(gameOn('medium', 2));
    for (const pick of [Math.max, Math.min]) {
      const merged = Object.fromEntries(Object.keys(a).map((key) => [key, pick(a[key], b[key])]));
      expect(gameFromSaved(merged, TODAY)).toBeNull();
    }
    expect(gameFromSaved({ ...gameToSaved(gameOn('hard', 1)), ...a }, TODAY)).toBeNull();
  });

  it('still loads a save string written in the existing format', () => {
    const raw =
      '{"v":1,"d":0,"day":0,"t":5,"p0":3,"f0":1,"x0":0,"p1":0,"f1":0,"x1":1,"p2":0,"f2":0,"x2":0,"p3":0,"f3":0,"x3":0,"p4":0,"f4":0,"x4":0,"sum":2991079816}';
    const back = gameFromSaved(JSON.parse(raw), TODAY);
    expect(back).not.toBeNull();
    expect(back!.difficulty).toBe('easy');
    expect(back!.day).toBeNull();
    expect(back!.elapsedMs).toBe(5);
    expect(back!.picture.slice(0, 5)).toEqual([FILLED, FILLED, BLANK, BLANK, BLANK]);
    expect(back!.cells.slice(0, 6)).toEqual([FILLED, BLANK, BLANK, BLANK, BLANK, MARKED]);
  });
});
