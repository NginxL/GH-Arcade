import './hub.css';
import { GAMES, type GameEntry, thumbnailUrl } from '../../games/registry';
import { registerOffline } from '../../shared/pwa';
import { getHighScore, getStats, trophyProgress } from '../../shared/achievements';
import { GAME_MANIFESTS } from '../../shared/game-manifests';
import { DAILY_TAG, getDailyBest, playedDaily } from '../../shared/rng';
import { loadJSON, saveJSON, STORAGE_PREFIX } from '../../shared/storage';
import { initStorageNotice } from '../../shared/storage-notice';
import { type BestLabel, cardBest, cardHref, isNew, lastPlayedSlug, matchesSearch, type Sort, sorted, validSort, validTag } from './cards';
import { initDailyBanner } from './daily-banner';
import { initDataPanel } from './data-panel';
import { escapeHtml } from './html';
import { initInstallPrompt } from './install';
import { initHubNavigation } from './navigation';
import { initPadPanel } from './pad-bindings';
import { initSettingsPanel } from './settings-panel';
import { initTrophiesPanel } from './trophies-panel';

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

// The chosen tag and order are remembered, so they are still on after a game (src/hub/cards.ts
// decides what to do with anything unexpected in storage).
let activeTag = validTag(loadJSON<unknown>('hub:tag', null), games);
let sort: Sort = validSort(loadJSON<unknown>('hub:sort', 'featured'));

// Games whose arcade score is not what a player would call their best (Golf's is a points total)
// word it themselves through bestLabel in their trophies.ts.
const bestLabels: Record<string, BestLabel | undefined> = Object.fromEntries(GAME_MANIFESTS.map((manifest) => [manifest.slug, manifest.bestLabel]));

function card(game: GameEntry, isLastPlayed: boolean): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'card';
  li.style.setProperty('--accent', game.accent);

  const best = cardBest(getHighScore(game.slug), bestLabels[game.slug]);
  const trophies = trophyProgress(game.slug);
  // Games with a daily challenge say whether today's has been played (the day is the UTC date, as in the games).
  // A day counts as played from its first finished run, even one that scored nothing.
  const hasDaily = game.tags.includes(DAILY_TAG);
  const dailyDone = hasDaily && playedDaily(game.slug);
  const dailyWaiting = hasDaily && !dailyDone;
  li.innerHTML = `
    <a class="card-link" href="${cardHref(game.slug, dailyWaiting)}">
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
          ${trophies.total ? `<span class="trophies" title="Trophies unlocked">Trophies ${trophies.unlocked}/${trophies.total}</span>` : ''}
          ${dailyDone ? `<span class="daily done" title="Your best in today's daily challenge">Daily ${getDailyBest(game.slug).toLocaleString()}</span>` : ''}
          ${dailyWaiting ? '<span class="daily" title="Today\'s daily challenge is waiting: this card opens on it">Daily: not played</span>' : ''}
          ${isNew(game, getStats(game.slug).plays, new Date().toISOString().slice(0, 10)) ? '<span class="new">New</span>' : ''}
          ${isLastPlayed ? '<span class="recent">Last played</span>' : ''}
        </div>
        ${game.controls ? `<p class="controls">${escapeHtml(game.controls)}</p>` : ''}
      </div>
      <span class="play">Play</span>
    </a>`;
  return li;
}

// Brings the line about today's dailies up to date; set once that line is wired up (initDaily below).
let showDailies = (): void => undefined;

function render(): void {
  const tagged = activeTag ? games.filter((g) => g.tags.includes(activeTag!)) : games;
  const visible = sorted(tagged.filter((g) => matchesSearch(g, searchInput.value)), sort, getStats);
  const last = lastPlayedSlug(games, getStats);
  grid.replaceChildren(...visible.map((g) => card(g, g.slug === last)));
  count.textContent = `(${visible.length})`;
  noMatch.hidden = visible.length > 0;
  showDailies();
}

// Search narrows the grid as you type, on top of the tag filter. "/" jumps to the box and Esc clears it.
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

function renderFilters(): void {
  const tags = [...new Set(games.flatMap((g) => g.tags))].sort();
  if (tags.length < 2) return; // Not worth a filter bar yet.
  const make = (label: string, tag: string | null) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute('aria-pressed', String(activeTag === tag));
    b.addEventListener('click', () => {
      activeTag = tag;
      saveJSON('hub:tag', tag);
      filters.querySelectorAll('button').forEach((el) => el.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      render();
    });
    return b;
  };
  filters.replaceChildren(make('All', null), ...tags.map((t) => make(t, t)));
}

sortSelect.value = sort;
sortSelect.addEventListener('change', () => {
  sort = validSort(sortSelect.value);
  saveJSON('hub:sort', sort);
  render();
});

renderFilters();
render();
// Trophies can be reset in their dialog, which changes the chips on the cards.
document.querySelector('#trophies')?.addEventListener('close', render);

// The line about today's dailies is only worth showing when some game has a daily challenge.
const initDaily = () => {
  const dailyGames = games.filter((g) => g.tags.includes(DAILY_TAG));
  if (dailyGames.length) showDailies = initDailyBanner(render, dailyGames);
};
// Everything else is wired up after the grid is on screen, and a part that fails must never hide the games.
for (const init of [initInstallPrompt, initDaily, initSettingsPanel, initPadPanel, initDataPanel, initTrophiesPanel, initHubNavigation]) {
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
// Another tab finished a run, a daily or a reset: its bests, trophies and daily chips belong on these cards too.
window.addEventListener('storage', (e) => {
  if (e.key === null || e.key.startsWith(STORAGE_PREFIX)) render();
});
