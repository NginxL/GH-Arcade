import type { GameEntry } from '../../games/registry';
import { dailySeed, getDailyBest, msUntilNextDaily, playedDaily, waitText } from '../../shared/rng';
import { openSharePanel } from '../../shared/share-panel';
import { shareResult } from '../../shared/share';
import { showToast } from '../../shared/toast';
import { cardHref } from './cards';
import { dailyResultsText, dailiesToday, dailiesTodayText } from './dailies-today';
import { escapeHtml } from './html';

/**
 * The hub's line about today's daily challenges: how many are played, which are still waiting (each
 * a link that opens its game on DAILY) and how long is left. The daily challenge changes at
 * midnight UTC, which is the middle of the day for many players, so when the new day comes it calls
 * `render` to move the "Daily" chips on the cards on to it. `dailyGames` are the games with a daily
 * challenge; call it only when there is one. Returns a function that brings the line up to date
 * with the saved results, for whenever the cards are redrawn.
 */
export function initDailyBanner(render: () => void, dailyGames: readonly GameEntry[]): () => void {
  const banner = document.querySelector<HTMLParagraphElement>('#next-daily')!;
  const summary = document.createElement('span');
  const share = document.createElement('button');
  share.type = 'button';
  share.id = 'share-dailies';
  share.className = 'text-button';
  share.textContent = "Share today's results";
  const left = document.createElement('span');
  left.className = 'dailies-left';
  banner.replaceChildren(summary, share, left);

  let sharing = false;
  share.addEventListener('click', () => {
    void (async () => {
      if (sharing) return;
      sharing = true;
      const day = dailySeed();
      const results = dailyGames
        .filter((game) => playedDaily(game.slug, day))
        .map((game) => ({ title: game.title, score: getDailyBest(game.slug, day) }));
      const text = dailyResultsText(day, dailyGames.length, results);
      const url = window.location.origin + window.location.pathname;
      const outcome = await shareResult(text, url);
      if (outcome === 'copied') showToast('Copied', 'Paste your results anywhere');
      // A gamepad press or a browser that refuses to share or copy gets the panel to copy from instead.
      if (outcome === 'failed') openSharePanel(text, url, () => (sharing = false), 'results');
      else sharing = false;
    })();
  });

  // The line is redrawn every minute and on every keystroke in the search box, so the links are
  // only rebuilt when they change: one that has the focus keeps it.
  let shownLeft = '';
  const show = () => {
    const today = dailiesToday(dailyGames, (slug) => playedDaily(slug));
    summary.textContent = `${dailiesTodayText(today)}. Next in ${waitText(msUntilNextDaily())}.`;
    const links = today.left.map((g) => `<a href="${escapeHtml(cardHref(g.slug, true))}">${escapeHtml(g.title)}</a>`).join(' · ');
    const html = links ? `Still to play: ${links}` : '';
    if (html !== shownLeft) left.innerHTML = shownLeft = html;
    left.hidden = !html;
    // Nothing to share before the first result of the day.
    share.hidden = today.played === 0;
  };
  const scheduleDailyRollover = () => {
    // A moment past midnight, so the new date is certain to be in force when the cards are redrawn.
    window.setTimeout(() => {
      render();
      show();
      scheduleDailyRollover();
    }, msUntilNextDaily() + 500);
  };
  banner.hidden = false;
  show();
  window.setInterval(show, 60_000);
  scheduleDailyRollover();
  return show;
}
