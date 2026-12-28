import { describe, expect, it } from 'vitest';
import { beatLine, dailyAllowed, isTurnRun, secondTurnData, setTurnRun, turnFrom, turnHudLines, TURNS_START, turnsResult, withTurns } from './turns';

describe('turns', () => {
  it('adds TURNS after a menu\'s own modes, or beside PLAY when it had none', () => {
    const daily = [
      { label: 'PLAY', data: {} },
      { label: 'DAILY', data: { daily: true } },
    ];
    expect(withTurns(daily).map((m) => m.label)).toEqual(['PLAY', 'DAILY', 'TURNS']);
    expect(daily).toHaveLength(2);
    expect(withTurns(undefined, { level: 3 })).toEqual([
      { label: 'PLAY', data: { level: 3 } },
      { label: 'TURNS', data: { turns: true } },
    ]);
  });

  it('reads the turn from scene data', () => {
    expect(turnFrom(undefined)).toBeNull();
    expect(turnFrom({})).toBeNull();
    expect(turnFrom({ daily: true })).toBeNull();
    // A turn number alone does not make a turn run.
    expect(turnFrom({ turn: 2, firstScore: 500 })).toBeNull();
    expect(turnFrom(TURNS_START)).toEqual({ player: 1 });
    expect(turnFrom({ turns: true, turn: 1, firstScore: 500 })).toEqual({ player: 1 });
    expect(turnFrom({ turns: true, turn: 2, firstScore: 500 })).toEqual({ player: 2, toBeat: 500 });
    expect(turnFrom({ turns: true, turn: 2 })).toEqual({ player: 2, toBeat: 0 });
    expect(turnFrom({ turns: true, turn: 2, firstScore: 'many' })).toEqual({ player: 2, toBeat: 0 });
  });

  it('disallows daily challenges in a turn run', () => {
    expect(dailyAllowed({ turns: true, daily: true })).toBe(false);
    expect(dailyAllowed({ turns: true })).toBe(false);
    expect(dailyAllowed({ turns: true, turn: 2, firstScore: 500, daily: true })).toBe(false);
    expect(dailyAllowed({ daily: true })).toBe(true);
    expect(dailyAllowed({ turns: false, daily: true })).toBe(true);
    expect(dailyAllowed({ turn: 2, firstScore: 500, daily: true })).toBe(true);
    expect(dailyAllowed(undefined)).toBe(true);
  });

  it('starts the second turn with the first score on top of the restart data', () => {
    expect(secondTurnData(TURNS_START, 1200)).toEqual({ turns: true, turn: 2, firstScore: 1200 });
    expect(secondTurnData({ turns: true, level: 3 }, 40)).toEqual({ turns: true, level: 3, turn: 2, firstScore: 40 });
    expect(turnFrom(secondTurnData(TURNS_START, 1200))).toEqual({ player: 2, toBeat: 1200 });
    expect(secondTurnData(TURNS_START, Number.NaN).firstScore).toBe(0);
  });

  it('names the winner and shows both scores', () => {
    expect(turnsResult(1200, 900)).toEqual({ winner: 1, title: 'PLAYER 1 WINS!', tally: `${(1200).toLocaleString()} - 900` });
    expect(turnsResult(900, 1200)).toMatchObject({ winner: 2, title: 'PLAYER 2 WINS!' });
    expect(turnsResult(0, 0)).toEqual({ winner: 0, title: 'DRAW', tally: '0 - 0' });
  });

  it('formats the score to beat line', () => {
    expect(beatLine(12400)).toBe(`BEAT ${(12400).toLocaleString()}`);
    expect(beatLine(0)).toBe('BEAT 0');
  });

  it('labels the HUD with the player and the score to beat', () => {
    expect(turnHudLines({ player: 1 })).toEqual(['PLAYER 1']);
    expect(turnHudLines({ player: 2, toBeat: 1200 })).toEqual(['PLAYER 2', `BEAT ${(1200).toLocaleString()}`]);
    expect(turnHudLines({ player: 2, toBeat: 0 })).toEqual(['PLAYER 2', 'BEAT 0']);
  });

  it('marks a turn run until it is cleared', () => {
    expect(isTurnRun()).toBe(false);
    setTurnRun(true);
    expect(isTurnRun()).toBe(true);
    setTurnRun(false);
    expect(isTurnRun()).toBe(false);
  });
});
