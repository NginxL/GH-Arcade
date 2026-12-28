import { describe, expect, it } from 'vitest';
import { HOLE_POINTS, MAX_PLAYERS, MAX_STROKES } from './config';
import { HOLES } from './holes';
import {
  atCap,
  parsePlayers,
  playerLabel,
  resultName,
  roundScore,
  roundWinners,
  scorecardLines,
  soloRound,
  summarize,
  teeOrder,
  toPar,
  totalFromScore,
  winnersTitle,
  withPenalty,
} from './scoring';

describe('strokes', () => {
  it('a water penalty adds a stroke, but never past the cap', () => {
    expect(withPenalty(2)).toBe(3);
    expect(withPenalty(MAX_STROKES - 1)).toBe(MAX_STROKES);
    expect(withPenalty(MAX_STROKES)).toBe(MAX_STROKES);
  });

  it('the ball is picked up at the cap', () => {
    expect(atCap(MAX_STROKES - 1)).toBe(false);
    expect(atCap(MAX_STROKES)).toBe(true);
  });

  it('results have their golf names', () => {
    expect(resultName(1, 3)).toBe('HOLE IN ONE');
    expect(resultName(1, 2)).toBe('HOLE IN ONE');
    expect(resultName(2, 5)).toBe('ALBATROSS');
    expect(resultName(3, 5)).toBe('EAGLE');
    expect(resultName(2, 3)).toBe('BIRDIE');
    expect(resultName(3, 3)).toBe('PAR');
    expect(resultName(4, 3)).toBe('BOGEY');
    expect(resultName(5, 3)).toBe('DOUBLE BOGEY');
    expect(resultName(7, 3)).toBe('+4');
  });

  it('strokes against par read E, +n or -n', () => {
    expect(toPar(0)).toBe('E');
    expect(toPar(3)).toBe('+3');
    expect(toPar(-2)).toBe('-2');
  });
});

describe('round score', () => {
  it('is higher for fewer strokes, so the best score is the best round', () => {
    const good = roundScore([2, 3, 3]);
    const worse = roundScore([2, 3, 4]);
    expect(good).toBeGreaterThan(worse);
    expect(good - worse).toBe(HOLE_POINTS);
    expect(roundScore([])).toBe(0);
  });

  it('gives every completed hole some points, even at the cap', () => {
    expect(roundScore([MAX_STROKES])).toBe(HOLE_POINTS);
    expect(roundScore([1])).toBe(MAX_STROKES * HOLE_POINTS);
  });

  it('turns back into the round total', () => {
    const strokes = [2, 3, 4, 3, 2, 5, 4, 3, 6];
    expect(totalFromScore(roundScore(strokes), strokes.length)).toBe(32);
    expect(totalFromScore(0, 9)).toBe(0);
  });
});

describe('summary and scorecard', () => {
  const pars = HOLES.map((h) => h.par);

  it('adds up strokes against par, birdies, aces and a clean card', () => {
    const s = summarize([1, 3, 2], [2, 3, 3]);
    expect(s).toEqual({ total: 6, par: 8, diff: -2, birdies: 2, aces: 1, clean: true });
    expect(summarize([3, 3], [2, 3]).clean).toBe(false);
    expect(summarize([], pars)).toEqual({ total: 0, par: 0, diff: 0, birdies: 0, aces: 0, clean: true });
  });

  it('lays the card out in matching columns, with dashes for holes to come', () => {
    const lines = scorecardLines([2, 4], pars);
    expect(new Set(lines.map((l) => l.length)).size).toBe(1);
    expect(lines[0].startsWith('HOLE  1  2  3')).toBe(true);
    expect(lines[2].startsWith('YOU   2  4  -')).toBe(true);
    expect(lines[2].trim().endsWith(' 6')).toBe(true);
    expect(lines[1].trim().endsWith(String(pars.reduce((a, b) => a + b, 0)))).toBe(true);
    expect(scorecardLines([], pars)[2].trim().endsWith('-')).toBe(true);
  });
});

describe('hot seat', () => {
  const pars = HOLES.map((h) => h.par);

  it('reads the player count from the scene data, and falls back to one', () => {
    expect(parsePlayers(1)).toBe(1);
    expect(parsePlayers(MAX_PLAYERS)).toBe(MAX_PLAYERS);
    for (const bad of [undefined, null, '2', 0, -1, 2.5, MAX_PLAYERS + 1, NaN]) expect(parsePlayers(bad)).toBe(1);
  });

  it('tees off in player order on the first hole', () => {
    expect(teeOrder([[]])).toEqual([0]);
    expect(teeOrder([[], [], [], []])).toEqual([0, 1, 2, 3]);
  });

  it('gives the honor to the fewest strokes so far, and keeps player order between level players', () => {
    expect(teeOrder([[4], [2], [3]])).toEqual([1, 2, 0]);
    expect(teeOrder([[3, 3], [2, 2], [4, 2], [1, 3]])).toEqual([1, 3, 0, 2]);
    // The whole round so far counts, not just the last hole.
    expect(teeOrder([[2, 5], [4, 2]])).toEqual([1, 0]);
  });

  it('summarizes each player on their own card', () => {
    const cards = [[2, 3, 3], [1, 4, 2]];
    const summaries = cards.map((card) => summarize(card, pars.slice(0, 3)));
    expect(summaries.map((s) => s.total)).toEqual([8, 7]);
    expect(summaries.map((s) => s.aces)).toEqual([0, 1]);
    expect(summaries[1].diff - summaries[0].diff).toBe(-1);
  });

  it('labels a card row per player, in the same columns as the solo card', () => {
    const [holes, , you] = scorecardLines([2, 4], pars);
    const row = scorecardLines([2, 4], pars, playerLabel(1))[2];
    expect(row.startsWith('P2    2  4  -')).toBe(true);
    expect(row.length).toBe(holes.length);
    expect(row.slice(4)).toBe(you.slice(4));
  });

  it('the fewest strokes wins the round', () => {
    expect(roundWinners([[3, 3], [2, 3], [4, 4]])).toEqual([1]);
    expect(winnersTitle([1], 3)).toBe('PLAYER 2 WINS!');
  });

  it('players level on strokes share the round', () => {
    expect(roundWinners([[3, 2], [2, 3], [4, 4]])).toEqual([0, 1]);
    expect(winnersTitle([0, 1], 3)).toBe('P1 & P2 TIE');
    expect(winnersTitle([0, 2, 3], 4)).toBe('P1, P3 & P4 TIE');
    expect(roundWinners([[3], [3]])).toEqual([0, 1]);
    expect(winnersTitle([0, 1], 2)).toBe('ALL TIED');
  });

  it('allows trophies and bests only for a solo round', () => {
    expect(soloRound(1)).toBe(true);
    expect(soloRound(2)).toBe(false);
    expect(soloRound(MAX_PLAYERS)).toBe(false);
    expect(soloRound(0)).toBe(false);
    expect(soloRound(NaN)).toBe(false);
  });
});
