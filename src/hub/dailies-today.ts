import type { GameEntry } from '../../games/registry';

/**
 * Today's daily challenges across the arcade, for the hub's summary line. No DOM and no storage
 * here: which games have a daily and which were played today are passed in.
 */

export interface DailiesToday {
  /** How many games have a daily challenge. */
  total: number;
  /** How many of them were played today. */
  played: number;
  /** The ones still to play today, in the order the games were given. */
  left: GameEntry[];
}

/** Sorts the games with a daily challenge (`games`) into played today and still to play. */
export function dailiesToday(games: readonly GameEntry[], playedToday: (slug: string) => boolean): DailiesToday {
  const left = games.filter((g) => !playedToday(g.slug));
  return { total: games.length, played: games.length - left.length, left };
}

/** The count in words: "Dailies today: 4 of 15 played", or "Dailies today: all 15 played" once none is left. */
export function dailiesTodayText({ total, played }: Pick<DailiesToday, 'total' | 'played'>): string {
  return played >= total ? `Dailies today: all ${total} played` : `Dailies today: ${played} of ${total} played`;
}

export interface DailyResult {
  title: string;
  score: number;
}

/** "Neon Stack" as "Stack", to keep the share line short. */
function shortGameTitle(title: string): string {
  return title.startsWith('Neon ') ? title.slice(5) : title;
}

/** The line that shares a day's results, in the order given: "GH Arcade dailies 2026-12-04: Stack 48,200, Hop 1,330 (2 of 15)". */
export function dailyResultsText(day: string, total: number, results: readonly DailyResult[]): string {
  const scores = results.map(({ title, score }) => `${shortGameTitle(title)} ${score.toLocaleString('en-US')}`).join(', ');
  return `GH Arcade dailies ${day}: ${scores} (${results.length} of ${total})`;
}
