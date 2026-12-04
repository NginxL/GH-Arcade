import { describe, expect, it } from 'vitest';
import { createRng } from '../../shared/rng';
import { boardFrom, type Cell, createBoard, drop, findWin, isFull, legalMoves, other, type Player } from './board';
import { COLS, CPU_DEPTH, type CpuLevel } from './config';
import { bestMoves, chooseMove, COLUMN_ORDER, evaluate, nodesVisited, planMove, winningMove } from './cpu';

const LEVELS: readonly CpuLevel[] = ['easy', 'normal', 'hard'];

/** Player 1 has three along the bottom with column 3 open; player 2 to move has nothing of its own. */
const MUST_BLOCK = ['.......', '.......', '.......', '.......', '22.....', '111.2..'];
/** Player 2 wins by topping its stack in column 6; player 1 threatens column 3, so a block is on offer too. */
const CAN_WIN = ['.......', '.......', '.......', '......2', '......2', '111...2'];

/** Plays a whole game: `cpu` is `level`, the other side picks legal columns at random. Returns the winner, or 0 for a draw. */
function playOut(level: CpuLevel, cpu: Player, seed: string): 0 | Player {
  const rng = createRng(seed);
  let board: Cell[] = createBoard();
  let turn: Player = 1;
  for (;;) {
    const col = turn === cpu ? chooseMove(board, turn, level, rng.next) : rng.pick(legalMoves(board));
    const next = drop(board, col, turn);
    if (!next) throw new Error(`Illegal move ${col}`);
    board = next.board;
    const win = findWin(board);
    if (win) return win.player;
    if (isFull(board)) return 0;
    turn = other(turn);
  }
}

describe('CPU helpers', () => {
  it('tries the middle column first', () => {
    expect(COLUMN_ORDER).toEqual([3, 2, 4, 1, 5, 0, 6]);
    expect([...COLUMN_ORDER].sort()).toEqual(Array.from({ length: COLS }, (_, i) => i));
  });

  it('finds a win in one, or says there is none', () => {
    expect(winningMove(boardFrom(CAN_WIN), 2)).toBe(6);
    expect(winningMove(boardFrom(MUST_BLOCK), 1)).toBe(3);
    expect(winningMove(boardFrom(MUST_BLOCK), 2)).toBe(-1);
    expect(winningMove(createBoard(), 1)).toBe(-1);
  });

  it('scores a board the same and opposite for the two sides', () => {
    const board = boardFrom(MUST_BLOCK);
    expect(evaluate(board, 1)).toBeGreaterThan(0);
    expect(evaluate(board, 2)).toBe(-evaluate(board, 1));
    expect(evaluate(createBoard(), 1)).toBe(0);
  });

  it('opens in the middle when it searches', () => {
    expect(bestMoves(createBoard(), 1, CPU_DEPTH.normal)).toEqual([3]);
  });
});

describe('chooseMove', () => {
  it('always plays a legal column', () => {
    const board = boardFrom(['2.21212', '1.12121', '2.21212', '1.12121', '2.21212', '1112121']);
    for (const level of LEVELS) {
      const rng = createRng(`legal-${level}`);
      for (let i = 0; i < 10; i++) expect(chooseMove(board, 1, level, rng.next)).toBe(1);
    }
    expect(chooseMove(boardFrom(['1212121', '1212121', '2121212', '2121212', '1212121', '1212121']), 1, 'hard', Math.random)).toBe(-1);
  });

  it('takes a win in one at normal and hard, even when it could block instead', () => {
    for (const level of ['normal', 'hard'] as const) {
      for (let seed = 0; seed < 5; seed++) expect(chooseMove(boardFrom(CAN_WIN), 2, level, createRng(seed).next)).toBe(6);
    }
  });

  it('takes a vertical and a diagonal win in one', () => {
    const vertical = boardFrom(['.......', '.......', '.......', '2......', '2.1....', '2.11...']);
    const diagonal = boardFrom(['.......', '.......', '.......', '..21...', '.211...', '2112...']);
    for (const level of ['normal', 'hard'] as const) {
      expect(chooseMove(vertical, 2, level, createRng(1).next)).toBe(0);
      expect(chooseMove(diagonal, 2, level, createRng(1).next)).toBe(3);
    }
  });

  it('blocks a loss in one at normal and hard', () => {
    for (const level of ['normal', 'hard'] as const) {
      for (let seed = 0; seed < 5; seed++) expect(chooseMove(boardFrom(MUST_BLOCK), 2, level, createRng(seed).next)).toBe(3);
    }
  });

  it('takes the win and makes the block when the easy CPU notices them', () => {
    const sharp = () => 0;
    expect(chooseMove(boardFrom(CAN_WIN), 2, 'easy', sharp)).toBe(6);
    expect(chooseMove(boardFrom(MUST_BLOCK), 2, 'easy', sharp)).toBe(3);
  });

  it('has the easy CPU take a win and block a loss most of the time, not always', () => {
    const rng = createRng('easy-notice');
    let wins = 0;
    let blocks = 0;
    const n = 400;
    for (let i = 0; i < n; i++) {
      if (chooseMove(boardFrom(CAN_WIN), 2, 'easy', rng.next) === 6) wins++;
      if (chooseMove(boardFrom(MUST_BLOCK), 2, 'easy', rng.next) === 3) blocks++;
    }
    expect(wins / n).toBeGreaterThan(0.7);
    expect(wins).toBeLessThan(n);
    expect(blocks / n).toBeGreaterThan(0.7);
    expect(blocks).toBeLessThan(n);
  });

  it('is repeatable with the same seed', () => {
    const board = boardFrom(['.......', '.......', '.......', '.......', '...2...', '..11...']);
    for (const level of LEVELS) {
      const a = createRng('same');
      const b = createRng('same');
      for (let i = 0; i < 2; i++) expect(chooseMove(board, 2, level, a.next)).toBe(chooseMove(board, 2, level, b.next));
    }
  });

  it('sees a double threat coming at hard and stops it', () => {
    // Player 1 threatens to play column 1 or 4 for an open three along the bottom, which wins a move later.
    const board = boardFrom(['.......', '.......', '.......', '.......', '.......', '..11...']);
    expect([1, 4]).toContain(chooseMove(board, 2, 'hard', createRng(3).next));
  });
});

describe('CPU strength', () => {
  it('never loses at hard to a random player, moving first or second', () => {
    let wins = 0;
    const games = 12;
    for (let i = 0; i < games; i++) {
      const cpu: Player = i % 2 === 0 ? 1 : 2;
      const winner = playOut('hard', cpu, `hard-${i}`);
      expect(winner === 0 || winner === cpu, `game ${i}`).toBe(true);
      if (winner === cpu) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(games - 1);
  });

  it('beats a random player nearly every time at normal', () => {
    let wins = 0;
    const games = 20;
    for (let i = 0; i < games; i++) {
      const cpu: Player = i % 2 === 0 ? 1 : 2;
      if (playOut('normal', cpu, `normal-${i}`) === cpu) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(games - 2);
  });

  it('keeps the hard search small on an open board', () => {
    // Work is counted in positions, not milliseconds, so a busy machine cannot fail this and a real
    // slowdown cannot hide. The search looks into 1,855 positions here; one move deeper is 5,348, and
    // a lost pruning rule is far more than that.
    const board = boardFrom(['.......', '.......', '.......', '...2...', '..12...', '..11.2.']);
    const before = nodesVisited();
    chooseMove(board, 1, 'hard', createRng(1).next);
    const nodes = nodesVisited() - before;
    expect(nodes).toBeGreaterThan(0);
    expect(nodes).toBeLessThan(2500);
  });

  it('does the same amount of work every time it is asked', () => {
    const board = boardFrom(['.......', '.......', '.......', '...2...', '..12...', '..11.2.']);
    const count = () => {
      const before = nodesVisited();
      bestMoves(board, 1, CPU_DEPTH.hard);
      return nodesVisited() - before;
    };
    expect(count()).toBe(count());
  });
});

/** A board some random moves into a game, with no line of four on it, and whose turn it is. */
function midGame(seed: string, moves: number): { board: Cell[]; turn: Player } | null {
  const rng = createRng(seed);
  let board: Cell[] = createBoard();
  let turn: Player = 1;
  for (let i = 0; i < moves; i++) {
    const legal = legalMoves(board);
    const placed = drop(board, legal[Math.floor(rng.next() * legal.length)], turn);
    if (!placed || findWin(board = placed.board)) return null;
    turn = other(turn);
  }
  return isFull(board) ? null : { board, turn };
}

/** The search's rules written the slow, plain way: every position scored from scratch with `evaluate`, nothing pruned. */
function plainValue(board: Cell[], player: Player, depth: number): number {
  if (winningMove(board, player) >= 0) return 100000 + depth;
  let best = -Infinity;
  for (const col of legalMoves(board)) {
    const after = drop(board, col, player)!.board;
    const score = isFull(after) ? 0 : depth <= 1 ? evaluate(after, player) : -plainValue(after, other(player), depth - 1);
    if (score > best) best = score;
  }
  return best;
}

function plainBestMoves(board: Cell[], player: Player, depth: number): number[] {
  const win = winningMove(board, player);
  if (win >= 0) return [win];
  let best = -Infinity;
  let moves: number[] = [];
  for (const col of COLUMN_ORDER) {
    const placed = drop(board, col, player);
    if (!placed) continue;
    const score = isFull(placed.board) ? 0 : depth <= 1 ? evaluate(placed.board, player) : -plainValue(placed.board, other(player), depth - 1);
    if (score > best) {
      best = score;
      moves = [col];
    } else if (score === best) {
      moves.push(col);
    }
  }
  return moves;
}

describe('the search against a plain one', () => {
  it('finds the same best moves as a search that scores every position from scratch', () => {
    let checked = 0;
    for (let seed = 0; seed < 12; seed++) {
      for (const moves of [0, 3, 8, 14, 22, 30, 38]) {
        const start = midGame(`plain-${seed}-${moves}`, moves);
        if (!start) continue;
        for (let depth = 1; depth <= 4; depth++) {
          expect(bestMoves(start.board, start.turn, depth), `seed ${seed}, ${moves} moves in, depth ${depth}`).toEqual(plainBestMoves(start.board, start.turn, depth));
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(150);
  });
});

describe('planMove', () => {
  it('reaches the move chooseMove makes, in a few short steps', () => {
    for (const level of LEVELS) {
      for (let seed = 0; seed < 6; seed++) {
        const start = midGame(`plan-${seed}`, seed * 3);
        if (!start) continue;
        const plan = planMove(start.board, start.turn, level, createRng(seed).next);
        let steps = 1;
        while (!plan.step()) steps++;
        expect(steps).toBeLessThanOrEqual(COLS);
        expect(plan.move(), `${level}, seed ${seed}`).toBe(chooseMove(start.board, start.turn, level, createRng(seed).next));
      }
    }
  });

  it('splits the hard search so that no step does all of it', () => {
    const board = boardFrom(['.......', '.......', '.......', '...2...', '..12...', '..11.2.']);
    const plan = planMove(board, 1, 'hard', createRng(1).next);
    const start = nodesVisited();
    let most = 0;
    let before = start;
    let done = false;
    while (!done) {
      done = plan.step();
      most = Math.max(most, nodesVisited() - before);
      before = nodesVisited();
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(before - start);
  });

  it('takes no random numbers until the move is asked for, and gives the same move every time after', () => {
    let calls = 0;
    const rng = createRng(5);
    const next = () => {
      calls++;
      return rng.next();
    };
    const plan = planMove(createBoard(), 1, 'hard', next);
    while (!plan.step());
    expect(calls).toBe(0);
    const move = plan.move();
    expect(plan.move()).toBe(move);
    expect(calls).toBe(1);
  });

  it('finishes the thinking when the move is asked for early', () => {
    const board = boardFrom(MUST_BLOCK);
    expect(planMove(board, 2, 'hard', createRng(1).next).move()).toBe(3);
    expect(planMove(boardFrom(CAN_WIN), 2, 'normal', createRng(1).next).move()).toBe(6);
  });

  it('answers -1 on a full board', () => {
    const full = boardFrom(['1212121', '1212121', '2121212', '2121212', '1212121', '1212121']);
    const plan = planMove(full, 1, 'hard', createRng(1).next);
    expect(plan.step()).toBe(true);
    expect(plan.move()).toBe(-1);
  });
});
