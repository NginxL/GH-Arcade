import './hub.css';
import { GAMES, type GameEntry, thumbnailUrl } from '../../games/registry';
import { registerOffline } from '../../shared/pwa';
import { getHighScore, getStats, trophyProgress, unplayedGames } from '../../shared/achievements';
import { GAME_MANIFESTS } from '../../shared/game-manifests';
import { DAILY_TAG, dailySeed, getDailyBest, playedDaily } from '../../shared/rng';
import { loadJSON, saveJSON } from '../../shared/storage';
import { initStorageNotice } from '../../shared/storage-notice';
import { type BestLabel, boardWaiting, cardBest, cardHref, isNew, lastPlayedSlug, matchesSearch, NOT_PLAYED, passesFilters, shouldRenderForStorage, type Sort, sorted, validFilters, validSort } from './cards';
import { initDailyBanner } from './daily-banner';
import { initDataPanel } from './data-panel';
import { escapeHtml } from './html';
import { initInstallPrompt } from './install';
import { replaceKeepingFocus } from './keep-focus';
import { initHubNavigation } from './navigation';
import { initGameBindings } from './game-bindings';
import { initPadPanel } from './pad-bindings';
import { initSettingsPanel } from './settings-panel';
import { initTrophiesPanel } from './trophies-panel';
import { initTryNext } from './try-next';

// Filled in by vite.config.ts: a version for each thumbnail in public/, keyed by its path there.
declare const __THUMBNAIL_VERSIONS__: Record<string, string>;

registerOffline('hub');
initStorageNotice();

const games = GAMES;
const grid = document.querySelector<HTMLUListElement>('#game-grid')!;
const filters = document.querySelector<HTMLDivElement>('#filters')!;
const count = document.querySelector<HTMLSpanElement>('#game-count')!;
const sortSelect = document.querySelector<HTMLSelectElement>('#sort')!;
const searchInput = document.querySelector<HTMLInputElement>('#search')!;
const noMatch = document.querySelector<HTMLParagraphElement>('#no-match')!;

// The chosen filters and order are remembered, so they are still on after a game (src/hub/cards.ts
// decides what to do with anything unexpected in storage).
let active = validFilters(loadJSON<unknown>('hub:tag', null), games);
let sort: Sort = validSort(loadJSON<unknown>('hub:sort', 'featured'));

const dailySlugs = new Set(games.filter((g) => g.tags.includes(DAILY_TAG)).map((g) => g.slug));

// Games whose arcade score is not what a player would call their best (Golf's is a points total)
// word it themselves through bestLabel in their trophies.ts.
const bestLabels: Record<string, BestLabel | undefined> = Object.fromEntries(GAME_MANIFESTS.map((manifest) => [manifest.slug, manifest.bestLabel]));

const unfinishedKeys: Record<string, string | undefined> = Object.fromEntries(GAME_MANIFESTS.map((manifest) => [manifest.slug, manifest.UNFINISHED_KEY]));
const watchedBoards = Object.values(unfinishedKeys).filter((key): key is string => key !== undefined);
const boardStates = new Map<string, boolean>();
const readBoardWaiting = (key: string): boolean => boardWaiting(loadJSON<unknown>(key, null), dailySeed());

/** Whether a game has a board to carry on. */
function hasUnfinished(slug: string): boolean {
  const key = unfinishedKeys[slug];
  return key !== undefined && readBoardWaiting(key);
}

/** Where a game opens from the hub: on its unfinished board, or else on today's daily challenge while that is waiting. */
const hrefOf = (slug: string): string => cardHref(slug, dailySlugs.has(slug) && !playedDaily(slug) && !hasUnfinished(slug));

function card(game: GameEntry, isLastPlayed: boolean): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'card';
  li.dataset.key = game.slug;
  li.style.setProperty('--accent', game.accent);

  const best = cardBest(getHighScore(game.slug), bestLabels[game.slug]);
  const trophies = trophyProgress(game.slug);
  const trophyLabel = `Trophies ${trophies.unlocked}/${trophies.total}`;
  // Games with a daily challenge say whether today's has been played (the day is the UTC date, as in the games).
  // A day counts as played from its first finished run, even one that scored nothing.
  const hasDaily = dailySlugs.has(game.slug);
  const dailyDone = hasDaily && playedDaily(game.slug);
  const dailyWaiting = hasDaily && !dailyDone;
  const unfinished = hasUnfinished(game.slug);
  li.innerHTML = `
    <a class="card-link" href="${hrefOf(game.slug)}">
      <div class="card-art" aria-hidden="true">${
        game.thumbnail
          ? `<img src="${escapeHtml(thumbnailUrl(game.thumbnail, __THUMBNAIL_VERSIONS__))}" alt="" loading="lazy" decoding="async" />`
          : `<span>${escapeHtml(game.title.charAt(0))}</span>`
      }</div>
      <div class="card-body">
        <h3>${escapeHtml(game.title)}</h3>
        <p>${escapeHtml(game.description)}</p>
        <div class="meta">
          ${game.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}
          ${best ? `<span class="best">${escapeHtml(best)}</span>` : ''}
          ${dailyDone ? `<span class="daily done" title="Your best in today's daily challenge">Daily ${getDailyBest(game.slug).toLocaleString()}</span>` : ''}
          ${dailyWaiting ? '<span class="daily" title="Today\'s daily challenge is waiting">Daily: not played</span>' : ''}
          ${unfinished ? '<span class="unfinished" title="Your unfinished board is waiting: this card opens on it">Continue</span>' : ''}
          ${isNew(game, getStats(game.slug).plays, new Date().toISOString().slice(0, 10)) ? '<span class="new">New</span>' : ''}
          ${isLastPlayed ? '<span class="recent">Last played</span>' : ''}
        </div>
        ${game.controls ? `<p class="controls">${escapeHtml(game.controls)}</p>` : ''}
      </div>
      <span class="play">Play</span>
    </a>
    <button class="trophies card-trophies" type="button" data-trophy-game="${escapeHtml(game.slug)}"
      aria-label="${trophyLabel}, ${escapeHtml(game.title)}">
      ${trophyLabel}
    </button>`;
  return li;
}

// Bring the lines above the grid up to date; set once those are wired up (initDaily and initSuggestions below).
let showDailies = (): void => undefined;
let showSuggestions = (): void => undefined;

/** One button per filter, plus "All". Several can be on at once, and a game has to match all of them. */
const filterButtons = new Map<string | null, HTMLButtonElement>();
const tags = [...new Set(games.flatMap((g) => g.tags))].sort();
for (const filter of [null, ...tags, NOT_PLAYED]) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = filter ?? 'All';
  b.addEventListener('click', () => {
    if (filter === null) active = [];
    else active = active.includes(filter) ? active.filter((f) => f !== filter) : [...active, filter];
    saveJSON('hub:tag', active);
    render();
  });
  filterButtons.set(filter, b);
}
filters.replaceChildren(...filterButtons.values());

/** Shows which filters are on. "Not played" counts the games left and is gone once there are none. */
function showFilters(unplayed: number): void {
  for (const [filter, b] of filterButtons) b.setAttribute('aria-pressed', String(filter === null ? !active.length : active.includes(filter)));
  const notPlayed = filterButtons.get(NOT_PLAYED)!;
  notPlayed.textContent = `Not played (${unplayed})`;
  notPlayed.hidden = unplayed === 0;
}

function render(): void {
  for (const key of watchedBoards) boardStates.set(key, readBoardWaiting(key));
  const unplayed = unplayedGames();
  // Its button goes with the last unplayed game, so the filter must not outlive it.
  if (!unplayed.length) active = active.filter((f) => f !== NOT_PLAYED);
  showFilters(unplayed.length);
  const visible = sorted(games.filter((g) => passesFilters(g, active, unplayed) && matchesSearch(g, searchInput.value)), sort, getStats);
  const last = lastPlayedSlug(games, getStats);
  replaceKeepingFocus(
    grid,
    visible.map((g) => card(g, g.slug === last)),
  );
  count.textContent = `(${visible.length})`;
  noMatch.hidden = visible.length > 0;
  showDailies();
  showSuggestions();
}

// Search narrows the grid as you type, on top of the filters. "/" jumps to the box and Esc clears it.
searchInput.addEventListener('input', render);
searchInput.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !searchInput.value) return;
  searchInput.value = '';
  render();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input, textarea, select')) return;
  e.preventDefault();
  searchInput.focus();
});

sortSelect.value = sort;
sortSelect.addEventListener('change', () => {
  sort = validSort(sortSelect.value);
  saveJSON('hub:sort', sort);
  render();
});

render();
// Trophies can be reset in their dialog, which changes the chips on the cards.
document.querySelector('#trophies')?.addEventListener('close', render);

// The line about today's dailies is only worth showing when some game has a daily challenge.
const initDaily = () => {
  const dailyGames = games.filter((g) => g.tags.includes(DAILY_TAG));
  if (dailyGames.length) showDailies = initDailyBanner(render, dailyGames);
};
const initSuggestions = () => {
  showSuggestions = initTryNext(games, getStats, hrefOf);
  showSuggestions();
};
// Everything else is wired up after the grid is on screen, and a part that fails must never hide the games.
for (const init of [initInstallPrompt, initDaily, initSuggestions, initSettingsPanel, initPadPanel, initGameBindings, initDataPanel, initTrophiesPanel, initHubNavigation]) {
  try {
    init();
  } catch (err) {
    console.error('A part of the hub failed to start', err);
  }
}
// A hub restored from the back/forward cache still shows the bests from before the last game.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) render();
});
// Another tab finished a run, a daily or a reset, or started or ended a board: that belongs on these cards too.
window.addEventListener('storage', (e) => {
  if (shouldRenderForStorage(e.key, watchedBoards, readBoardWaiting, boardStates)) render();
});
