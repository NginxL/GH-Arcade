import { openOverlayPanel, type OverlayPanel, type OverlayPanelHandle, padButtonDown } from './overlay-panel';
import { shareBody } from './share';

/**
 * The fallback when the browser will not share or copy a result for the game (a gamepad press is not
 * an action browsers accept for either): a small DOM panel over the game showing the result line and
 * its link, selected, with a real Copy button. A click, tap or Ctrl+C then finishes the job, and B on
 * a gamepad, Esc or CLOSE dismisses it. No Phaser here.
 */

export type SharePanel = OverlayPanel;
export { padButtonDown };

/**
 * Opens the panel with `text` and `url` and calls `onClose` once it is dismissed. `what` names the
 * thing shared. While it is open the keyboard belongs to the panel, so the game under it does not
 * also act on the keys; the caller still has to stop its own gamepad handling until `onClose`.
 */
export function openSharePanel(text: string, url: string, onClose: () => void, what = 'result'): SharePanel {
  const body = shareBody(text, url);
  const copy = (panel: OverlayPanelHandle) => {
    void (async () => {
      let copied = false;
      try {
        await navigator.clipboard.writeText(body);
        copied = true;
      } catch {
        // No clipboard here, or it refused: the text stays selected for Ctrl+C.
      }
      if (!panel.isOpen()) return;
      panel.field.focus();
      panel.field.select();
      panel.setStatus(copied ? `Copied. Paste your ${what} anywhere.` : "Couldn't copy. The text is selected: press Ctrl+C (Cmd+C on a Mac).");
    })();
  };

  return openOverlayPanel({
    className: 'share-panel',
    title: `Share your ${what}`,
    status: 'Use COPY, or press Ctrl+C (Cmd+C on a Mac). B or Esc goes back.',
    selectOnOpen: true,
    field: (el) => {
      el.readOnly = true;
      el.rows = 2;
      el.value = body;
      el.setAttribute('aria-label', `Your ${what} and its link`);
    },
    buttons: [
      { label: 'COPY', onClick: copy },
      { label: 'CLOSE', onClick: (panel) => panel.close() },
    ],
    onClose,
  });
}
