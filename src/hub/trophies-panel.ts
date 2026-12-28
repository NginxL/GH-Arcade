import { GAMES } from '../../games/registry';
import { askToConfirm } from './confirm';
import { escapeHtml } from './html';
import { afterJump } from './navigation';
import { type GameStats, getAssistScores, getCounter, getStats, getTopScores, isUnlocked, resetTrophies, type TopScore, TROPHIES, type Trophy, unlockedAt, unplayedGames } from '../../shared/achievements';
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

export interface TrophySectionData {
  title: string;
  stats: GameStats;
  trophies: readonly Trophy[];
  unlocked: Readonly<Record<string, number>>;
  counters: Readonly<Record<string, number>>;
  topScores: readonly TopScore[];
  assistScores: readonly TopScore[];
  daily?: { history: Readonly<Record<string, number>>; streak: number; today: string };
  arcadeDaily?: { total: number; played: number; streak: number };
  games?: { total: number; played: number };
}

/**
 * A game's daily challenge lines: the current streak and its most recent results, then the days of
 * the last week it missed. Every earlier day that can still be opened is a link to its replay.
 * Nothing for a game that has never been played.
 */
function dailyLine(game: string, plays: number, daily: NonNullable<TrophySectionData['daily']>): string {
  const { history, streak, today } = daily;
  const days = Object.keys(history).sort().reverse().slice(0, DAILY_SHOWN);
  if (!days.length && !plays) return '';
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
function arcadeDailyLine(daily: NonNullable<TrophySectionData['arcadeDaily']>): string {
  const today = dailiesTodayText({ total: daily.total, played: daily.played });
  return `<p class="daily-history">${escapeHtml(today)}${daily.streak > 1 ? `, a daily ${daily.streak} days in a row` : ''}</p>`;
}

/** HTML for one game's section (or the Arcade section) of the Trophies panel, from plain inputs. */
export function trophySection(game: string, data: TrophySectionData): string {
  const { stats, trophies } = data;
  const arcadePlays = data.counters['arcade.plays'] ?? 0;
  const statLine =
    game === 'arcade'
      ? `${arcadePlays} ${arcadePlays === 1 ? 'game' : 'games'} played`
      : stats.plays
        ? `Played ${stats.plays}${stats.best ? ` · Best ${stats.best.toLocaleString()}` : ''}${
            // Two-player matches count as plays but carry no score, so only show an average when there is one.
            stats.totalScore > 0 && stats.scoredPlays > 0 ? ` · Average ${Math.round(stats.totalScore / stats.scoredPlays).toLocaleString()}` : ''
          }`
        : stats.best
          ? `Best ${stats.best.toLocaleString()}`
          : 'Not played yet';
  const tiles = trophies
    .map((t) => {
      const done = t.id in data.unlocked;
      // Running totals stay visible after their trophy unlocks, as a lifetime stat.
      let progress = '';
      if (t.counter && t.target) {
        const count = data.counters[t.counter] ?? 0;
        progress = done ? ` (${count.toLocaleString()} so far)` : ` (${Math.min(count, t.target)}/${t.target})`;
      }
      if (t.id === 'arcade.all' && !done && data.games) progress = ` (${data.games.played}/${data.games.total})`;
      const when = done ? new Date(data.unlocked[t.id]).toLocaleDateString() : 'Locked';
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
  const top = game === 'arcade' ? [] : data.topScores;
  const scores = (name: string, entries: readonly TopScore[]) =>
    `<ol class="top-scores" aria-label="${name}">${entries
      .map((e) => `<li><strong>${e.score.toLocaleString()}</strong>${e.at ? ` <span>${new Date(e.at).toLocaleDateString()}</span>` : ''}</li>`)
      .join('')}</ol>`;
  const assist = data.assistScores;
  const table = `${top.length > 1 ? scores('Top scores', top) : ''}${assist.length ? `<p class="assist-scores">Assist runs, slowed in Settings:</p>${scores('Top scores of assist runs', assist)}` : ''}`;
  const daily = game === 'arcade'
    ? (data.arcadeDaily ? arcadeDailyLine(data.arcadeDaily) : '')
    : (data.daily ? dailyLine(game, stats.plays, data.daily) : '');
  return `<section id="trophy-game-${escapeHtml(game)}"><h3>${escapeHtml(data.title)} <small>${statLine}</small></h3>${daily}${table}${grid}</section>`;
}

/** Wires up the Trophies dialog: every trophy grouped by game, with plays and best scores. */
export function initTrophiesPanel(): void {
  const dialog = document.querySelector<HTMLDialogElement>('#trophies')!;
  const open = document.querySelector<HTMLButtonElement>('#open-trophies')!;
  const list = dialog.querySelector<HTMLDivElement>('#trophy-list')!;
  const summary = dialog.querySelector<HTMLParagraphElement>('#trophy-summary')!;

  const jump = dialog.querySelector<HTMLSelectElement>('#trophy-game')!;
  const nav = dialog.querySelector<HTMLDivElement>('.trophy-nav')!;
  const groups = ['arcade', ...Object.keys(gameTitles)];
  const title = (game: string) => game === 'arcade' ? 'Arcade' : gameTitles[game];
  jump.replaceChildren(...groups.map((game) => new Option(title(game), game)));

  /** The game that Jump to last went to: its section is where the focus goes on from (src/hub/navigation.ts). */
  let jumped = '';
  const markJump = () => {
    for (const section of list.querySelectorAll('section')) section.toggleAttribute('data-jumped', section.id === `trophy-game-${jumped}`);
  };

  const render = () => {
    const unlocked = TROPHIES.filter((t) => isUnlocked(t.id)).length;
    open.textContent = `Trophies ${unlocked}/${TROPHIES.length}`;
    summary.textContent = `${unlocked} of ${TROPHIES.length} unlocked`;
    const dailySlugs = [...dailyGames];
    list.innerHTML = groups
      .map((game) => {
        const trophies = TROPHIES.filter((t) => t.game === game);
        const earned: Record<string, number> = {};
        for (const t of trophies) {
          const at = unlockedAt(t.id);
          if (at !== undefined) earned[t.id] = at;
        }
        const counters: Record<string, number> = { 'arcade.plays': getCounter('arcade.plays') };
        for (const t of trophies) if (t.counter) counters[t.counter] = getCounter(t.counter);
        return trophySection(game, {
          title: title(game),
          stats: getStats(game),
          trophies,
          unlocked: earned,
          counters,
          topScores: game === 'arcade' ? [] : getTopScores(game),
          assistScores: getAssistScores(game),
          daily: dailyGames.has(game) ? { history: getDailyHistory(game), streak: dailyStreak(game), today: dailySeed() } : undefined,
          arcadeDaily:
            game === 'arcade' && dailySlugs.length
              ? { total: dailySlugs.length, played: dailiesPlayed(dailySlugs).length, streak: arcadeDailyStreak(dailySlugs) }
              : undefined,
          games: game === 'arcade' ? { total: GAMES.length, played: GAMES.length - unplayedGames().length } : undefined,
        });
      })
      .join('');
    markJump();
  };

  const scrollToGame = (game: string) => {
    const section = document.getElementById(`trophy-game-${game}`);
    if (!section) return;
    jumped = game;
    markJump();
    dialog.scrollTop += section.getBoundingClientRect().top - nav.getBoundingClientRect().bottom;
  };

  let restoreFocus = () => {};
  const openPanel = (button: HTMLButtonElement) => {
    const game = button.dataset.trophyGame;
    // The hub redraws its cards on close, so remember how to find the opener after that redraw.
    const fromCardLink = document.activeElement?.matches('.card-link')
      && document.activeElement.parentElement === button.parentElement;
    restoreFocus = () => {
      const cardButton = game
        ? document.querySelector<HTMLButtonElement>(`#game-grid button[data-trophy-game="${CSS.escape(game)}"]`)
        : open;
      const target = fromCardLink ? cardButton?.parentElement?.querySelector<HTMLElement>('.card-link') : cardButton;
      (target ?? open).focus({ preventScroll: true });
    };
    jumped = '';
    render();
    jump.value = game ?? 'arcade';
    dialog.showModal();
    // Whatever the browser scrolls into view stops short of the sticky header.
    dialog.style.scrollPaddingTop = `${nav.offsetHeight}px`;
    dialog.scrollTop = 0;
    if (game) {
      scrollToGame(game);
      jump.focus({ preventScroll: true });
    }
  };

  open.addEventListener('click', () => openPanel(open));
  document.querySelector('#game-grid')!.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-trophy-game]');
    if (button) openPanel(button);
  });
  jump.addEventListener('change', () => scrollToGame(jump.value));
  // Tab from the list of games goes on from the game it jumped to, like down on a gamepad.
  jump.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.shiftKey) return;
    const next = afterJump(dialog);
    if (!next) return;
    e.preventDefault();
    next.focus();
  });
  dialog.addEventListener('close', () => restoreFocus());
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
