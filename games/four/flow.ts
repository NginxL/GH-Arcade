import { type Board, other, outcome, type Player, type Win } from './board';
import type { CpuLevel } from './config';
import { drawPoints, earnsTrophies, matchWinner, winPoints } from './scoring';

/**
 * How a game of Neon Four moves from one phase to the next, and what a finished game means for the
 * run or the match. No Phaser here: the scene keeps input, drawing, sound and the timers between
 * phases, and asks these what happens next.
 */

/**
 * turn: a human is choosing a column. cpu: the CPU is thinking, then hovering over its column.
 * drop: a disc is falling. between: a finished board is on show before the next game. over: the
 * run or match has ended.
 */
export type Phase = 'turn' | 'cpu' | 'drop' | 'between' | 'over';

/** The phase a turn opens in, or null when the run or match is already over and no turn begins. */
export function turnPhase(phase: Phase, cpuToMove: boolean): 'turn' | 'cpu' | null {
  if (phase === 'over') return null;
  return cpuToMove ? 'cpu' : 'turn';
}

/** A disc can be dropped only while a side is choosing: not mid-fall, between games or after the end. */
export function canDrop(phase: Phase): boolean {
  return phase === 'turn' || phase === 'cpu';
}

/** What follows a landed disc: the other side's turn, or the end of the game (`win` is null for a draw). */
export type AfterMove = { kind: 'turn'; turn: Player } | { kind: 'finish'; win: Win | null };

export function afterMove(board: Board, turn: Player): AfterMove {
  const result = outcome(board);
  if (result.kind === 'open') return { kind: 'turn', turn: other(turn) };
  return { kind: 'finish', win: result.kind === 'win' ? result.win : null };
}

/** Games won by each side after a game that `winner` took (null for a draw). */
export function winsAfter(wins: readonly [number, number], winner: Player | null): [number, number] {
  return [wins[0] + (winner === 1 ? 1 : 0), wins[1] + (winner === 2 ? 1 : 0)];
}

/**
 * What a finished game against the CPU means for the run. A draw and a win both score and the run
 * goes on (`phase` stays 'between'); only a win by the CPU ends it.
 */
export type CpuGameEnd =
  | { kind: 'draw'; phase: 'between'; points: number }
  | {
      kind: 'win';
      phase: 'between';
      points: number;
      /** Whether the win counts towards trophies and the streak: not against the easy CPU. */
      trophies: boolean;
      /** Whether it also earns the trophy for beating the hard CPU. */
      hard: boolean;
      /** The run's wins so far, this one included. */
      streak: number;
      /** The new best run to save, or null when it is not beaten or does not count. */
      newBest: number | null;
    }
  | { kind: 'loss'; phase: 'over' };

/**
 * `winner` is who took the game (null for a draw), `playerMoves` the discs the player dropped in
 * it, `runWins` the player's wins this run with this game counted, `bestRun` the saved best.
 */
export function cpuGameEnd(winner: Player | null, level: CpuLevel, playerMoves: number, runWins: number, bestRun: number): CpuGameEnd {
  if (winner === null) return { kind: 'draw', phase: 'between', points: drawPoints(level) };
  if (winner === 2) return { kind: 'loss', phase: 'over' };
  const trophies = earnsTrophies(level);
  return {
    kind: 'win',
    phase: 'between',
    points: winPoints(level, playerMoves),
    trophies,
    hard: trophies && level === 'hard',
    streak: runWins,
    newBest: trophies && runWins > bestRun ? runWins : null,
  };
}

/**
 * What a finished two-player game means for the match: a draw is replayed, a win is banked, and
 * the match is over once a side has MATCH_WINS (`champion`).
 */
export type VersusGameEnd =
  | { kind: 'draw'; phase: 'between' }
  | { kind: 'win'; phase: 'between'; winner: Player; champion: null }
  | { kind: 'win'; phase: 'over'; winner: Player; champion: Player };

/** `wins` is the match tally with this game counted. */
export function versusGameEnd(winner: Player | null, wins: readonly [number, number]): VersusGameEnd {
  if (winner === null) return { kind: 'draw', phase: 'between' };
  const champion = matchWinner(wins);
  return champion === null ? { kind: 'win', phase: 'between', winner, champion } : { kind: 'win', phase: 'over', winner, champion };
}

/** The next game starts after its pause only if nothing ended the run or match in the meantime. */
export function startsNextGame(phase: Phase): boolean {
  return phase === 'between';
}
