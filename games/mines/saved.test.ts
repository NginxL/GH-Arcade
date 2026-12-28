import { describe, expect, it } from 'vitest';
import { createRng } from '../../shared/rng';
import { type Board, createBoard, reveal, seededBoard, toggleFlag } from './board';
import { DAILY_DIFFICULTY, DIFFICULTIES, DIFFICULTY_ORDER, type DifficultyId } from './config';
import { canSave, gameFromSaved, gameToSaved, type SavedGame } from './saved';

const TODAY = '2026-12-04';

/** A game a few moves in: the board opened at its seeded start, with one flag down. */
function gameOn(difficulty: DifficultyId, seed = 7, day: string | null = null): SavedGame {
  const { board, start } = seededBoard(DIFFICULTIES[difficulty], createRng(seed).next);
  reveal(board, start);
  toggleFlag(board, board.mines.indexOf(true));
  return { difficulty, day, elapsedMs: 83_456, placedFlag: true, board };
}

/** The fields of a board that a save must bring back. */
const state = (b: Board) => ({ mines: b.mines, counts: b.counts, revealed: b.revealed, flagged: b.flagged, safeLeft: b.safeLeft, flags: b.flags, status: b.status, placed: b.placed, exploded: b.exploded });

/** A saved game with some fields changed and the checksum made to fit, as a careful forger would. */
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
  it.each(DIFFICULTY_ORDER)('brings a %s board back exactly, with its time', (difficulty) => {
    const game = gameOn(difficulty);
    const back = gameFromSaved(gameToSaved(game), TODAY);
    expect(back).not.toBeNull();
    expect(back!.difficulty).toBe(difficulty);
    expect(back!.day).toBeNull();
    expect(back!.elapsedMs).toBe(83_456);
    expect(back!.placedFlag).toBe(true);
    expect(state(back!.board)).toEqual(state(game.board));
    expect(back!.board.cols).toBe(game.board.cols);
    expect(back!.board.mineCount).toBe(game.board.mineCount);
  });

  it('saves an object of whole numbers only, which is what a backup carries', () => {
    const saved = gameToSaved(gameOn('hard'));
    for (const value of Object.values(saved)) expect(Number.isInteger(value) && value >= 0).toBe(true);
    // Through a file and back, as a backup does.
    expect(gameFromSaved(JSON.parse(JSON.stringify(saved)), TODAY)).not.toBeNull();
  });

  it('keeps a whole-millisecond time and whether a flag was ever placed', () => {
    const game = gameOn('easy');
    toggleFlag(game.board, game.board.mines.indexOf(true));
    game.elapsedMs = 1234.9;
    const back = gameFromSaved(gameToSaved(game), TODAY);
    expect(back!.elapsedMs).toBe(1234);
    expect(back!.board.flags).toBe(0);
    expect(back!.placedFlag).toBe(true);
  });

  it('offers a daily board only on its own day', () => {
    const saved = gameToSaved(gameOn(DAILY_DIFFICULTY, 3, TODAY));
    expect(gameFromSaved(saved, TODAY)?.day).toBe(TODAY);
    expect(gameFromSaved(saved, '2026-12-05')).toBeNull();
    expect(gameFromSaved(saved, '2026-12-03')).toBeNull();
  });

  it('refuses a daily board that is not the daily size', () => {
    const other = DIFFICULTY_ORDER.find((id) => id !== DAILY_DIFFICULTY)!;
    expect(gameFromSaved(gameToSaved(gameOn(other, 3, TODAY)), TODAY)).toBeNull();
  });

  it('refuses anything that is not a saved game', () => {
    for (const raw of [null, undefined, 3, 'board', [], {}, { v: 1 }, { v: 1, d: 0 }]) expect(gameFromSaved(raw, TODAY)).toBeNull();
  });

  it('refuses a field that was changed, missing or added without the checksum', () => {
    const saved = gameToSaved(gameOn('medium'));
    expect(gameFromSaved({ ...saved, t: saved.t + 1 }, TODAY)).toBeNull();
    expect(gameFromSaved({ ...saved, o0: saved.o0 ^ 1 }, TODAY)).toBeNull();
    const { f3: _dropped, ...missing } = saved;
    expect(gameFromSaved(missing, TODAY)).toBeNull();
    expect(gameFromSaved({ ...saved, extra: 1 }, TODAY)).toBeNull();
  });

  it('refuses bad values even when the checksum fits', () => {
    const game = gameOn('easy');
    const saved = gameToSaved(game);
    expect(gameFromSaved(forged(saved, {}), TODAY)).not.toBeNull();
    const mine = game.board.mines.findIndex((m, i) => m && !game.board.flagged[i]);
    const row = Math.floor(mine / game.board.cols);
    const bit = 2 ** (mine % game.board.cols);
    const cases: Record<string, number>[] = [
      { v: 2 },
      { d: 3 },
      { d: 1 },
      { d: 0.5 },
      { t: -1 },
      { t: 1.5 },
      { t: 360_000_001 },
      { pf: 2 },
      { pf: 0 },
      { day: -1 },
      { m0: 2 ** game.board.cols },
      { m0: -1 },
      { o0: 0.5 },
      // An opened mine.
      { [`o${row}`]: saved[`o${row}`] + bit },
      // One mine fewer than the difficulty has.
      { [`m${row}`]: saved[`m${row}`] - bit },
    ];
    for (const changes of cases) expect(gameFromSaved(forged(saved, changes), TODAY), JSON.stringify(changes)).toBeNull();
    // A flag on an opened cell.
    const open = game.board.revealed.indexOf(true);
    const openRow = Math.floor(open / game.board.cols);
    expect(gameFromSaved(forged(saved, { [`f${openRow}`]: saved[`f${openRow}`] | (2 ** (open % game.board.cols)) }), TODAY)).toBeNull();
    // Text where a number belongs.
    expect(gameFromSaved(forged(saved, { t: '5' as unknown as number }), TODAY)).toBeNull();
  });

  it('refuses a board with nothing opened, or with nothing left to open', () => {
    const game = gameOn('easy');
    const saved = gameToSaved(game);
    const rows = game.board.rows;
    const none = Object.fromEntries(Array.from({ length: rows }, (_, r) => [`o${r}`, 0]));
    const noFlags = Object.fromEntries(Array.from({ length: rows }, (_, r) => [`f${r}`, 0]));
    expect(gameFromSaved(forged(saved, { ...none }), TODAY)).toBeNull();
    const all = Object.fromEntries(Array.from({ length: rows }, (_, r) => [`o${r}`, 2 ** game.board.cols - 1 - saved[`m${r}`]]));
    expect(gameFromSaved(forged(saved, { ...all, ...noFlags }), TODAY)).toBeNull();
  });

  it('drops two different boards merged field by field, as a backup merge would', () => {
    const a = gameToSaved(gameOn('medium', 1));
    const b = gameToSaved(gameOn('medium', 2));
    for (const pick of [Math.max, Math.min]) {
      const merged = Object.fromEntries(Object.keys(a).map((key) => [key, pick(a[key], b[key])]));
      expect(gameFromSaved(merged, TODAY)).toBeNull();
    }
    // Boards of two sizes merge into one with too many rows.
    expect(gameFromSaved({ ...gameToSaved(gameOn('hard', 1)), ...a }, TODAY)).toBeNull();
    // The same board merged with itself is still that board.
    expect(gameFromSaved(Object.fromEntries(Object.keys(a).map((key) => [key, Math.max(a[key], a[key])])), TODAY)).not.toBeNull();
  });

  it('still loads a save string written in the existing format', () => {
    const raw =
      '{"v":1,"d":0,"day":0,"t":5,"pf":1,"m0":511,"o0":0,"f0":1,"m1":1,"o1":0,"f1":0,"m2":0,"o2":0,"f2":0,"m3":0,"o3":0,"f3":0,"m4":0,"o4":0,"f4":0,"m5":0,"o5":0,"f5":0,"m6":0,"o6":0,"f6":0,"m7":0,"o7":0,"f7":0,"m8":0,"o8":1,"f8":0,"sum":213977388}';
    const back = gameFromSaved(JSON.parse(raw), TODAY);
    expect(back).not.toBeNull();
    expect(back!.difficulty).toBe('easy');
    expect(back!.day).toBeNull();
    expect(back!.elapsedMs).toBe(5);
    expect(back!.placedFlag).toBe(true);
    expect(back!.board.mines.filter(Boolean)).toHaveLength(10);
    expect(back!.board.flagged[0]).toBe(true);
    expect(back!.board.revealed[72]).toBe(true);
    expect(back!.board.safeLeft).toBe(70);
  });
});

describe('canSave', () => {
  it('is false before the mines are placed and once the board is over', () => {
    const fresh: SavedGame = { difficulty: 'easy', day: null, elapsedMs: 0, placedFlag: false, board: createBoard(DIFFICULTIES.easy) };
    expect(canSave(fresh)).toBe(false);
    const game = gameOn('easy');
    expect(canSave(game)).toBe(true);
    reveal(game.board, game.board.mines.findIndex((m, i) => m && !game.board.flagged[i]));
    expect(game.board.status).toBe('lost');
    expect(canSave(game)).toBe(false);
  });
});
