import { DAILY_MODE_LABEL } from './rng';
import { modeQuery, withBeat } from './modes';
import { resultText, shareResult } from './share';
import { openSharePanel, type SharePanel } from './share-panel';
import { showToast } from './toast';

/**
 * Shares a finished run from an end screen: the browser's share sheet or the clipboard, or, where
 * the browser refuses both (it does for a gamepad press), the panel to copy it from by hand. Give
 * `daily` for the result of a daily challenge. `onPanel` runs when that panel opens, so the screen
 * under it can stop listening, and `onPanelClose` when it is dismissed; return false from `onPanel` to
 * keep it shut because the player has moved on. No Phaser here.
 */
export async function shareRun(
  { score, daily }: { score: number; daily?: string },
  { onPanel, onPanelClose }: { onPanel: () => boolean; onPanelClose: () => void },
): Promise<SharePanel | null> {
  // The page is titled "<game> · GH Arcade" (build/game-pages.ts).
  const text = resultText({ title: document.title.split(' · ')[0], score, daily });
  // A daily result links to its day, so whoever opens it gets the same board even after midnight UTC.
  const page = window.location.origin + window.location.pathname;
  const url = withBeat(daily ? page + modeQuery(DAILY_MODE_LABEL, daily) : page, score);
  const outcome = await shareResult(text, url);
  if (outcome === 'copied') showToast('Copied', 'Paste your result anywhere');
  return outcome === 'failed' && onPanel() ? openSharePanel(text, url, onPanelClose) : null;
}
