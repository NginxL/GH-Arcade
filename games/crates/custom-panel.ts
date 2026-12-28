import { CUSTOM_MAX_CHARS } from './custom';
import { openOverlayPanel, type OverlayPanel, type OverlayPanelButton, type OverlayPanelHandle } from '../../shared/overlay-panel';
import './custom-panel.css';

/**
 * The panel a custom level is pasted into: a small DOM dialog over the game with a text box, PLAY
 * and CLOSE, and PASTE where the browser lets a page read the clipboard. A canvas cannot take
 * pasted or typed text, which is why this is HTML. The pasted text is only ever put in the text
 * box's value and handed to `onPlay`; nothing here writes it into the page as HTML. No Phaser here.
 */

export interface CustomPanelOptions {
  /** What the box starts with: the level played last, or nothing. */
  text: string;
  /**
   * Called with the text when the player asks to play it. Returns why it cannot be played, or null
   * when it can; the panel then closes.
   */
  onPlay(text: string): string | null;
  /** Called once when the panel has gone, whether or not a level was accepted. */
  onClose(): void;
}

export type CustomPanel = OverlayPanel;

/**
 * Opens the panel. While it is open the keyboard belongs to the panel, so the game under it does
 * not also act on the keys; the caller still has to stop its own gamepad handling until `onClose`.
 * On a gamepad, A plays what is in the box and B closes.
 */
export function openCustomPanel(opts: CustomPanelOptions): CustomPanel {
  const canPaste = typeof navigator.clipboard?.readText === 'function';
  const play = (panel: OverlayPanelHandle) => {
    if (!panel.isOpen()) return;
    const problem = opts.onPlay(panel.field.value);
    if (problem === null) panel.close();
    else panel.setStatus(problem, true);
  };
  const paste = (panel: OverlayPanelHandle) => {
    void (async () => {
      let text: string | null = null;
      try {
        text = await navigator.clipboard.readText();
      } catch {
        // No clipboard here, or the player or the browser said no: the box still takes a paste.
      }
      if (!panel.isOpen()) return;
      if (text === null) {
        panel.setStatus('The browser kept the clipboard to itself. Paste into the box instead.', true);
        panel.field.focus();
        return;
      }
      panel.field.value = text.slice(0, CUSTOM_MAX_CHARS);
      panel.setStatus('Pasted. PLAY starts it.', false);
    })();
  };

  const buttons: OverlayPanelButton[] = [
    { label: 'PLAY', onClick: play },
    ...(canPaste ? [{ label: 'PASTE', onClick: paste }] : []),
    { label: 'CLOSE', onClick: (panel) => panel.close() },
  ];

  return openOverlayPanel({
    className: 'crates-custom',
    title: 'Custom level',
    ariaLabel: 'Play a custom level',
    help: 'Paste a level in box-pushing notation: # wall, $ crate, . target, @ robot, * crate on a target, + robot on a target.',
    status: opts.text ? 'This is the level you played last. PLAY starts it again.' : 'Custom levels have no par and earn no trophies.',
    field: (el) => {
      el.rows = 9;
      el.maxLength = CUSTOM_MAX_CHARS;
      el.spellcheck = false;
      el.wrap = 'off';
      el.setAttribute('autocomplete', 'off');
      el.setAttribute('autocapitalize', 'off');
      el.setAttribute('autocorrect', 'off');
      el.setAttribute('aria-label', 'The level, one row per line');
      el.value = opts.text.slice(0, CUSTOM_MAX_CHARS);
    },
    buttons,
    onKeyDown: (e, panel) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        play(panel);
      }
    },
    onPadConfirm: play,
    onClose: opts.onClose,
  });
}
