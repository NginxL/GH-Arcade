import { describe, expect, it } from 'vitest';
import { boardFrom, type Cell, createBoard, drop, type Player } from './board';
import { COLS, MATCH_WINS, ROWS } from './config';
import { afterMove, canDrop, cpuGameEnd, type Phase, startsNextGame, turnPhase, versusGameEnd, winsAfter } from './flow';
import { drawPoints, firstMover, winPoints } from './scoring';

const PHASES: Phase[] = ['turn', 'cpu', 'drop', 'between', 'over'];

describe('turnPhase', () => {
  it('opens a human turn or a CPU turn', () => {
    expect(turnPhase('between', false)).toBe('turn');
    expect(turnPhase('between', true)).toBe('cpu');
    expect(turnPhase('drop', false)).toBe('turn');
    expect(turnPhase('drop', true)).toBe('cpu');
  });

  it('opens no turn once the run or match is over', () => {
    expect(turnPhase('over', false)).toBeNull();
    expect(turnPhase('over', true)).toBeNull();
  });
});

describe('canDrop', () => {
  it('takes a disc only while a side is choosing', () => {
    expect(PHASES.filter(canDrop)).toEqual(['turn', 'cpu']);
  });
});

describe('a full column', () => {
  it('is refused and leaves the board as it was', () => {
    let board: Cell[] = createBoard();
    let player: Player = 1;
    for (let i = 0; i < ROWS; i++) {
      board = drop(board, 3, player)!.board;
      player = player === 1 ? 2 : 1;
    }
    const before = [...board];
    expect(drop(board, 3, player)).toBeNull();
    expect(board).toEqual(before);
    // The turn does not pass: the same side may still drop elsewhere.
    expect(drop(board, 2, player)).not.toBeNull();
  });
});

describe('afterMove', () => {
  it('passes the turn while the game is open', () => {
    const board = drop(createBoard(), 3, 1)!.board;
    expect(afterMove(board, 1)).toEqual({ kind: 'turn', turn: 2 });
    expect(afterMove(board, 2)).toEqual({ kind: 'turn', turn: 1 });
  });

  it('finishes the game on a row of four, naming the winner', () => {
    const board = boardFrom(['.......', '.......', '.......', '.......', '222....', '1111...']);
    const next = afterMove(board, 1);
    expect(next.kind).toBe('finish');
    if (next.kind === 'finish') expect(next.win?.player).toBe(1);
  });

  it('finishes a full board with no row of four as a draw', () => {
    const board = boardFrom(['1122112', '2211221', '1122112', '2211221', '1122112', '2211221']);
    expect(board).toHaveLength(COLS * ROWS);
    expect(afterMove(board, 2)).toEqual({ kind: 'finish', win: null });
  });
});

describe('winsAfter', () => {
  it('banks a game for its winner and nothing for a draw', () => {
    expect(winsAfter([0, 0], 1)).toEqual([1, 0]);
    expect(winsAfter([2, 1], 2)).toEqual([2, 2]);
    expect(winsAfter([2, 1], null)).toEqual([2, 1]);
  });

  it('does not change the tally it was given', () => {
    const wins: [number, number] = [1, 1];
    winsAfter(wins, 1);
    expect(wins).toEqual([1, 1]);
  });
});

describe('cpuGameEnd', () => {
  it('ends the run only when the CPU wins', () => {
    expect(cpuGameEnd(2, 'normal', 9, 3, 5)).toEqual({ kind: 'loss', phase: 'over' });
    expect(cpuGameEnd(1, 'normal', 9, 3, 5).phase).toBe('between');
    expect(cpuGameEnd(null, 'normal', 21, 3, 5).phase).toBe('between');
  });

  it('scores a draw and carries on', () => {
    expect(cpuGameEnd(null, 'hard', 21, 0, 0)).toEqual({ kind: 'draw', phase: 'between', points: drawPoints('hard') });
  });

  it('scores a win by the discs the player needed', () => {
    const end = cpuGameEnd(1, 'normal', 6, 1, 0);
    expect(end).toMatchObject({ kind: 'win', points: winPoints('normal', 6), streak: 1 });
  });

  it('saves a streak that beats the best, and not one that only matches it', () => {
    expect(cpuGameEnd(1, 'normal', 8, 4, 3)).toMatchObject({ trophies: true, hard: false, streak: 4, newBest: 4 });
    expect(cpuGameEnd(1, 'normal', 8, 3, 3)).toMatchObject({ trophies: true, newBest: null });
    expect(cpuGameEnd(1, 'normal', 8, 2, 3)).toMatchObject({ trophies: true, newBest: null });
  });

  it('earns the hard trophy only against the hard CPU', () => {
    expect(cpuGameEnd(1, 'hard', 8, 1, 0)).toMatchObject({ trophies: true, hard: true, newBest: 1 });
  });

  it('scores a win on easy but saves no streak and earns no trophy', () => {
    const end = cpuGameEnd(1, 'easy', 8, 7, 2);
    expect(end).toMatchObject({ kind: 'win', points: winPoints('easy', 8), trophies: false, hard: false, newBest: null });
  });
});

describe('versusGameEnd', () => {
  it('replays a draw', () => {
    expect(versusGameEnd(null, [MATCH_WINS - 1, MATCH_WINS - 1])).toEqual({ kind: 'draw', phase: 'between' });
  });

  it('carries on until a side has won the match', () => {
    expect(versusGameEnd(1, [1, 0])).toEqual({ kind: 'win', phase: 'between', winner: 1, champion: null });
    expect(versusGameEnd(2, [MATCH_WINS - 1, MATCH_WINS - 1])).toEqual({ kind: 'win', phase: 'between', winner: 2, champion: null });
  });

  it('ends the match at MATCH_WINS games', () => {
    expect(versusGameEnd(1, [MATCH_WINS, 1])).toEqual({ kind: 'win', phase: 'over', winner: 1, champion: 1 });
    expect(versusGameEnd(2, [0, MATCH_WINS])).toEqual({ kind: 'win', phase: 'over', winner: 2, champion: 2 });
  });
});

describe('startsNextGame', () => {
  it('starts the next game only from a finished board still on show', () => {
    expect(PHASES.filter(startsNextGame)).toEqual(['between']);
  });
});

describe('a run of games', () => {
  it('alternates the first mover by game index', () => {
    expect([0, 1, 2, 3, 4].map((game) => firstMover(game))).toEqual([1, 2, 1, 2, 1]);
  });

  it('counts wins through draws until the CPU takes a game', () => {
    let wins: [number, number] = [0, 0];
    let score = 0;
    let best = 0;
    const results: (Player | null)[] = [1, null, 1, 2];
    let phase: Phase = 'between';
    for (const winner of results) {
      expect(startsNextGame(phase)).toBe(true);
      wins = winsAfter(wins, winner);
      const end = cpuGameEnd(winner, 'normal', 10, wins[0], best);
      phase = end.phase;
      if (end.kind !== 'loss') score += end.points;
      if (end.kind === 'win' && end.newBest !== null) best = end.newBest;
    }
    expect(phase).toBe('over');
    expect(wins).toEqual([2, 1]);
    expect(best).toBe(2);
    expect(score).toBe(winPoints('normal', 10) * 2 + drawPoints('normal'));
  });
});
