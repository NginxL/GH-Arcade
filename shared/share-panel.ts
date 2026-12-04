import { PAD } from './gamepad';
import { shareBody } from './share';
import './share-panel.css';

/**
 * The fallback when the browser will not share or copy a result for the game (a gamepad press is not
 * an action browsers accept for either): a small DOM panel over the game showing the result line and
 * its link, selected, with a real Copy button. A click, tap or Ctrl+C then finishes the job, and B on
 * a gamepad, Esc or CLOSE dismisses it. Plain HTML built with DOM calls and classes, so it needs
 * nothing from the scenes and suits the pages' Content-Security-Policy. No Phaser here.
 */

export interface SharePanel {
  /** Removes the panel. Safe to call more than once; `onClose` runs the first time only. */
  close(): void;
}

/** True while any connected gamepad holds `button` down. Exported for its test. */
export function padButtonDown(pads: readonly (Gamepad | null)[], button: number): boolean {
  return pads.some((pad) => !!pad && pad.connected && !!pad.buttons[button]?.pressed);
}

function button(label: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'game-button';
  b.textContent = label;
  return b;
}

/**
 * Opens the panel with `text` and `url` and calls `onClose` once it is dismissed. While it is open
 * the keyboard belongs to the panel, so the game under it does not also act on the keys; the caller
 * still has to stop its own gamepad handling until `onClose`.
 */
export function openSharePanel(text: string, url: string, onClose: () => void): SharePanel {
  const body = shareBody(text, url);
  const before = document.activeElement;

  const backdrop = document.createElement('div');
  backdrop.className = 'share-panel-backdrop';
  const panel = document.createElement('div');
  panel.className = 'share-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', 'Share your result');

  const title = document.createElement('strong');
  title.textContent = 'Share your result';
  const field = document.createElement('textarea');
  field.className = 'share-panel-text';
  field.readOnly = true;
  field.rows = 2;
  field.value = body;
  field.setAttribute('aria-label', 'Your result and its link');
  const status = document.createElement('p');
  status.className = 'share-panel-status';
  status.setAttribute('role', 'status');
  status.textContent = 'Use COPY, or press Ctrl+C (Cmd+C on a Mac). B or Esc goes back.';
  const copyButton = button('COPY');
  const closeButton = button('CLOSE');
  const row = document.createElement('div');
  row.className = 'share-panel-buttons';
  row.append(copyButton, closeButton);
  panel.append(title, field, status, row);
  backdrop.append(panel);

  const selectText = () => {
    field.focus();
    field.select();
  };

  let open = true;
  let frame = 0;
  const close = () => {
    if (!open) return;
    open = false;
    cancelAnimationFrame(frame);
    window.removeEventListener('keydown', onKey, true);
    backdrop.remove();
    (before as HTMLElement | null)?.focus?.();
    onClose();
  };

  // Caught on the way down, before the game's own key handling: the keys still do their normal job
  // in the panel (Enter on a button, Ctrl+C on the text) but go no further.
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      // Tab stays among the panel's three stops rather than reaching the page under it.
      e.preventDefault();
      const stops: Element[] = [field, copyButton, closeButton];
      const at = Math.max(0, stops.indexOf(document.activeElement ?? field));
      (stops[(at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length] as HTMLElement).focus();
    }
  };
  window.addEventListener('keydown', onKey, true);

  copyButton.addEventListener('click', () => {
    void (async () => {
      let copied = false;
      try {
        await navigator.clipboard.writeText(body);
        copied = true;
      } catch {
        // No clipboard here, or it refused: the text stays selected for Ctrl+C.
      }
      if (!open) return;
      selectText();
      status.textContent = copied ? 'Copied. Paste your result anywhere.' : "Couldn't copy. The text is selected: press Ctrl+C (Cmd+C on a Mac).";
    })();
  });
  closeButton.addEventListener('click', close);

  // B closes it. A button already held as the panel opens has to be let go first.
  let wasDown = true;
  const poll = () => {
    const down = typeof navigator.getGamepads === 'function' && padButtonDown(navigator.getGamepads(), PAD.b);
    if (down && !wasDown) {
      close();
      return;
    }
    wasDown = down;
    frame = requestAnimationFrame(poll);
  };
  frame = requestAnimationFrame(poll);

  document.body.append(backdrop);
  selectText();
  return { close };
}
