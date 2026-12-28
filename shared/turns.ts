/**
 * Alternating turns (pass the controller) for the solo games: two players play one run each, then
 * the scores are compared. A game opts in with `turns: true` in buildMenu(); the shared endRun()
 * (shared/scenes.ts) then hands over between the turns and shows the match result, so the game
 * itself only has to read its turn with turnFrom() to label the HUD and to leave out the daily
 * challenge. No Phaser here.
 */

/** What the menu's TURNS mode, and the hand-over to player 2, pass to the game scene. */
export interface TurnData {
  turns?: boolean;
  /** Whose run this is. Missing means player 1. */
  turn?: 1 | 2;
  /** Player 1's score, carried into player 2's run. */
  firstScore?: number;
}

/** A turn as the game scene sees it. */
export interface Turn {
  player: 1 | 2;
  /** The score player 2 has to beat; undefined during player 1's run. */
  toBeat?: number;
}

export const TURNS_MODE_LABEL = 'TURNS';

/**
 * The data that starts a match of turns, from the menu or a rematch. The pause menu's RESTART starts
 * the current turn again instead: in player 2's turn, player 1's score is kept.
 */
export const TURNS_START: TurnData = { turns: true };

type Mode = { label: string; data: object };

/**
 * A menu's choices with TURNS added at the end. A menu that had no choices (just "press start")
 * gets PLAY, with the data it would have started with, beside it.
 */
export function withTurns(modes: readonly Mode[] | undefined, startData: object = {}): Mode[] {
  return [...(modes ?? [{ label: 'PLAY', data: startData }]), { label: TURNS_MODE_LABEL, data: TURNS_START }];
}

/** A score carried in scene data, as a whole number that is never negative; anything else counts as 0. */
function cleanScore(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/**
 * The turn a scene was started with, or null for a normal run. Call it in the game scene's init()
 * with the scene data. A turn run is never a daily challenge, whatever else the data says.
 */
export function turnFrom(data: unknown): Turn | null {
  const d = (data ?? {}) as TurnData;
  if (d.turns !== true) return null;
  return d.turn === 2 ? { player: 2, toBeat: cleanScore(d.firstScore) } : { player: 1 };
}

/** Whether scene data may start a daily challenge: never in a turn run, whatever else the data says. */
export function dailyAllowed(data: unknown): boolean {
  return turnFrom(data) === null;
}

/** The data that starts player 2's run after player 1 scored `firstScore`, on top of the scene's restart data. */
export function secondTurnData(restartData: object, firstScore: number): TurnData {
  return { ...restartData, turns: true, turn: 2, firstScore: cleanScore(firstScore) };
}

export interface TurnsResult {
  /** 0 for a draw. */
  winner: 0 | 1 | 2;
  /** Headline of the result screen. */
  title: string;
  /** Both scores, player 1 first. */
  tally: string;
}

/** Who won a match of turns, worded for the shared match result screen. */
export function turnsResult(first: number, second: number): TurnsResult {
  const winner = first === second ? 0 : first > second ? 1 : 2;
  return {
    winner,
    title: winner === 0 ? 'DRAW' : `PLAYER ${winner} WINS!`,
    tally: `${first.toLocaleString()} - ${second.toLocaleString()}`,
  };
}

/** The score-to-beat line shared by turns and shared challenge links. */
export function beatLine(score: number): string {
  return `BEAT ${score.toLocaleString()}`;
}

/** The HUD line that says whose run it is, and under it the score to beat once there is one. */
export function turnHudLines(turn: Turn): string[] {
  return turn.toBeat === undefined ? [`PLAYER ${turn.player}`] : [`PLAYER ${turn.player}`, beatLine(turn.toBeat)];
}

/**
 * Whether the run being played is a turn run. The menu sets it when a mode is picked and clears it
 * whenever it is shown, and the trophy functions (unlock, reach and addCounter in
 * shared/achievements.ts) check it: a turn run earns no trophy and adds to no running total, as it
 * sets no high score and no daily result. The finished match is not a turn run (see endTurn in
 * shared/scenes.ts): it counts as one play of the game and of the arcade.
 */
let turnRun = false;

export function setTurnRun(on: boolean): void {
  turnRun = on;
}

export function isTurnRun(): boolean {
  return turnRun;
}
