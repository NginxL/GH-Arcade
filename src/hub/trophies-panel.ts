import { GAMES } from '../../games/registry';
import { askToConfirm } from './confirm';
import { escapeHtml } from './html';
import { getCounter, getStats, getTopScores, isUnlocked, resetTrophies, TROPHIES, unlockedAt } from '../../shared/achievements';
import { canReplay, missedDays, pastDailyHref } from './past-dailies';
import { dailiesTodayText } from './dailies-today';
import { arcadeDailyStreak, dailiesPlayed, DAILY_TAG, dailySeed, dailyStreak, getDailyHistory } from '../../shared/rng';
import { onExternalChange } from '../../shared/storage';

const gameTitles: Record<string, string> = Object.fromEntries(GAMES.map((g) => [g.slug, g.title]));
const dailyGames = new Set(GAMES.filter((g) => g.tags.includes(DAILY_TAG)).map((g) => g.slug));

/** How many past daily results the panel lists per game. */
const DAILY_SHOWN = 7;

/** "Nov 12" for a yyyy-mm-dd day, read as the UTC date it names. */
const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** A day's name as a link that opens the game on that day's challenge, as a replay. */
function replayLink(game: string, day: string): string {
  const name = escapeHtml(shortDay(day));
  return `<a href="${escapeHtml(pastDailyHref(game, day))}" title="Replay ${name}: not counted toward today's result or the streak">${name}</a>`;
}

/**
 * A game's daily challenge lines: the current streak and its most recent results, then the days of
 * the last week it missed. Every earlier day that can still be opened is a link to its replay.
 * Nothing for a game that has never been played.
 */
function dailyLine(game: string): string {
  if (!dailyGames.has(game)) return '';
  const history = getDailyHistory(game);
  const days = Object.keys(history).sort().reverse().slice(0, DAILY_SHOWN);
  if (!days.length && !getStats(game).plays) return '';
  const today = dailySeed();
  const streak = dailyStreak(game);
  const results = days
    .map((day) => `${canReplay(day, today) ? replayLink(game, day) : escapeHtml(shortDay(day))} <strong>${history[day].toLocaleString()}</strong>`)
    .join(' · ');
  const missed = missedDays((day) => day in history, today);
  const line = days.length ? `<p class="daily-history">Daily${streak > 1 ? `, ${streak} days in a row` : ''}: ${results}</p>` : '';
  if (!missed.length && !days.some((day) => canReplay(day, today))) return line;
  // Said beside the links, as the game-over screen of a replay says it (pastDailyLine in shared/rng.ts).
  const note = `Earlier days open as replays, which do not count toward today's result or the streak.`;
  return `${line}<p class="daily-history replays">${note}${missed.length ? ` Missed: ${missed.map((day) => replayLink(game, day)).join(' · ')}` : ''}</p>`;
}

/** The Arcade section's line about daily play across every game: today's count and the arcade-wide streak. */
function arcadeDailyLine(): string {
  if (!dailyGames.size) return '';
  const slugs = [...dailyGames];
  const streak = arcadeDailyStreak(slugs);
  const today = dailiesTodayText({ total: slugs.length, played: dailiesPlayed(slugs).length });
  return `<p class="daily-history">${escapeHtml(today)}${streak > 1 ? `, a daily ${streak} days in a row` : ''}</p>`;
}

/** Wires up the Trophies dialog: every trophy grouped by game, with plays and best scores. */
export function initTrophiesPanel(): void {
  const dialog = document.querySelector<HTMLDialogElement>('#trophies')!;
  const open = document.querySelector<HTMLButtonElement>('#open-trophies')!;
  const list = dialog.querySelector<HTMLDivElement>('#trophy-list')!;
  const summary = dialog.querySelector<HTMLParagraphElement>('#trophy-summary')!;

  const render = () => {
    const unlocked = TROPHIES.filter((t) => isUnlocked(t.id)).length;
    open.textContent = `Trophies ${unlocked}/${TROPHIES.length}`;
    summary.textContent = `${unlocked} of ${TROPHIES.length} unlocked`;
    const groups = ['arcade', ...Object.keys(gameTitles)];
    list.innerHTML = groups
      .map((game) => {
        const trophies = TROPHIES.filter((t) => t.game === game);
        const stats = getStats(game);
        const statLine =
          game === 'arcade'
            ? `${getCounter('arcade.plays')} ${getCounter('arcade.plays') === 1 ? 'game' : 'games'} played`
            : stats.plays
              ? `Played ${stats.plays} · Best ${stats.best.toLocaleString()}${
                  // Two-player matches count as plays but carry no score, so only show an average when there is one.
                  stats.totalScore > 0 && stats.scoredPlays > 0 ? ` · Average ${Math.round(stats.totalScore / stats.scoredPlays).toLocaleString()}` : ''
                }`
              : stats.best
                ? `Best ${stats.best.toLocaleString()}`
                : 'Not played yet';
        const tiles = trophies
          .map((t) => {
            const done = isUnlocked(t.id);
            // Running totals stay visible after their trophy unlocks, as a lifetime stat.
            let progress = '';
            if (t.counter && t.target) {
              const count = getCounter(t.counter);
              progress = done ? ` (${count.toLocaleString()} so far)` : ` (${Math.min(count, t.target)}/${t.target})`;
            }
            const when = done ? new Date(unlockedAt(t.id)!).toLocaleDateString() : 'Locked';
            return `<li class="trophy ${done ? 'done' : ''}">
              <strong>${escapeHtml(t.title)}</strong>
              <span>${escapeHtml(t.description)}${progress}</span>
              <em>${when}</em>
            </li>`;
          })
          .join('');
        // A game with no trophies yet (e.g. freshly scaffolded) still gets its stats line.
        const grid = trophies.length ? `<ul class="trophy-grid">${tiles}</ul>` : '';
        // The score table only says more than "Best" once it has a second entry.
        const top = game === 'arcade' ? [] : getTopScores(game);
        const table =
          top.length > 1
            ? `<ol class="top-scores" aria-label="Top scores">${top
                .map((e) => `<li><strong>${e.score.toLocaleString()}</strong>${e.at ? ` <span>${new Date(e.at).toLocaleDateString()}</span>` : ''}</li>`)
                .join('')}</ol>`
            : '';
        return `<section><h3>${escapeHtml(game === 'arcade' ? 'Arcade' : gameTitles[game])} <small>${statLine}</small></h3>${game === 'arcade' ? arcadeDailyLine() : dailyLine(game)}${table}${grid}</section>`;
      })
      .join('');
  };

  open.addEventListener('click', () => {
    render();
    dialog.showModal();
  });
  dialog.querySelector('#close-trophies')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.querySelector('#reset-trophies')!.addEventListener('click', async () => {
    if (await askToConfirm('Reset all trophies and stats on this device? High scores are kept.', 'Reset')) {
      resetTrophies();
      render();
    }
  });
  render();
  // The count on the button is stale after a trophy earned in a game (back button) or in another tab.
  onExternalChange('trophies', render);
}
