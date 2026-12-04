import { DAY_PARAM, linkedDay, modeQuery } from '../../shared/modes';
import { DAILY_KEEP, DAILY_MODE_LABEL } from '../../shared/rng';

/**
 * The rules behind the hub's links to earlier daily challenges. A game plays a linked day as a
 * replay: the same board, with nothing written to the daily results (dailyRunFrom in shared/rng.ts).
 * No DOM and no storage here: the days are passed in as yyyy-mm-dd dates.
 */

const DAY_MS = 86_400_000;

/** How many days back the hub offers a missed daily challenge: the rest of the last week. */
export const MISSED_DAYS_SHOWN = 6;

/** Where the replay of a game's daily challenge of an earlier day lives, relative like the cards' links. */
export function pastDailyHref(slug: string, day: string): string {
  return `games/${encodeURIComponent(slug)}/${modeQuery(DAILY_MODE_LABEL, day)}`;
}

/**
 * True when a link to `day` would open that day as a replay: it is before `today` and one the games
 * still accept. They decide with linkedDay, so the hub asks the same question and never offers a
 * link that would quietly open today's challenge instead.
 */
export function canReplay(day: string, today: string, keepDays: number = DAILY_KEEP): boolean {
  return day !== today && linkedDay(`?${DAY_PARAM}=${day}`, today, keepDays) === day;
}

/**
 * The days before `today` whose challenge was not played, newest first: at most `count` days back,
 * and only days that can still be replayed. `played` says whether a day has a result.
 */
export function missedDays(played: (day: string) => boolean, today: string, count: number = MISSED_DAYS_SHOWN, keepDays: number = DAILY_KEEP): string[] {
  const now = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(now)) return [];
  const days: string[] = [];
  for (let back = 1; back <= count; back++) {
    const day = new Date(now - back * DAY_MS).toISOString().slice(0, 10);
    if (canReplay(day, today, keepDays) && !played(day)) days.push(day);
  }
  return days;
}
