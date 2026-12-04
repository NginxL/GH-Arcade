import { describe, expect, it } from 'vitest';
import { linkedDay } from '../../shared/modes';
import { DAILY_KEEP } from '../../shared/rng';
import { canReplay, MISSED_DAYS_SHOWN, missedDays, pastDailyHref } from './past-dailies';

const TODAY = '2026-11-13';

describe('pastDailyHref', () => {
  it('links to the day on the game\'s DAILY mode, relative to the hub', () => {
    expect(pastDailyHref('hop', '2026-11-12')).toBe('games/hop/?mode=daily&day=2026-11-12');
  });

  it('is a link the games accept as that day', () => {
    const href = pastDailyHref('hop', '2026-11-12');
    expect(linkedDay(href.slice(href.indexOf('?')), TODAY, DAILY_KEEP)).toBe('2026-11-12');
  });
});

describe('canReplay', () => {
  it('is true for the days before today that the games still keep', () => {
    expect(canReplay('2026-11-12', TODAY)).toBe(true);
    // The oldest of the DAILY_KEEP days, counting today.
    expect(canReplay('2026-09-15', TODAY)).toBe(true);
  });

  it('is false for today, which is the daily itself and not a replay', () => {
    expect(canReplay(TODAY, TODAY)).toBe(false);
  });

  it('is false for a day too old to open, a day to come, or anything that is not a day', () => {
    expect(canReplay('2026-09-14', TODAY)).toBe(false);
    expect(canReplay('2026-11-14', TODAY)).toBe(false);
    expect(canReplay('2026-02-31', TODAY)).toBe(false);
    expect(canReplay('yesterday', TODAY)).toBe(false);
    expect(canReplay('2026-11-12&mode=x', TODAY)).toBe(false);
  });
});

describe('missedDays', () => {
  it('lists the days of the last week that were not played, newest first, without today', () => {
    const played = new Set(['2026-11-13', '2026-11-12', '2026-11-09']);
    expect(missedDays((day) => played.has(day), TODAY)).toEqual(['2026-11-11', '2026-11-10', '2026-11-08', '2026-11-07']);
  });

  it('is empty when every one of those days was played', () => {
    expect(missedDays(() => true, TODAY)).toEqual([]);
  });

  it('goes back as many days as asked, crossing a month', () => {
    expect(missedDays(() => false, '2026-12-02', 3)).toEqual(['2026-12-01', '2026-11-30', '2026-11-29']);
    expect(missedDays(() => false, TODAY)).toHaveLength(MISSED_DAYS_SHOWN);
  });

  it('never offers a day the games no longer open', () => {
    expect(missedDays(() => false, TODAY, 10, 3)).toEqual(['2026-11-12', '2026-11-11']);
  });

  it('is empty for a date that cannot be read', () => {
    expect(missedDays(() => false, 'today')).toEqual([]);
  });
});
