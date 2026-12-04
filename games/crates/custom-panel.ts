import { CUSTOM_MAX_CHARS } from './custom';
import { PAD } from '../../shared/gamepad';
import { padButtonDown } from '../../shared/share-panel';
import './custom-panel.css';

/**
 * The panel a custom level is pasted into: a small DOM dialog over the game with a text box, PLAY
 * and CLOSE, and PASTE where the browser lets a page read the clipboard. A canvas cannot take
 * pasted or typed text, which is why this is HTML. The pasted text is only ever put in the text
 * box's value and handed to `onPlay`; nothing here writes it into the page as HTML. Built with DOM
 * calls and classes, so it suits the pages' Content-Security-Policy. No Phaser here.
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

export interface CustomPanel {
  /** Removes the panel. Safe to call more than once; `onClose` runs the first time only. */
  close(): void;
}

function button(label: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'game-button';
  b.textContent = label;
  return b;
}

/**
 * Opens the panel. While it is open the keyboard belongs to the panel, so the game under it does
 * not also act on the keys; the caller still has to stop its own gamepad handling until `onClose`.
 * On a gamepad, A plays what is in the box and B closes.
 */
export function openCustomPanel(opts: CustomPanelOptions): CustomPanel {
  const before = document.activeElement;
  const canPaste = typeof navigator.clipboard?.readText === 'function';

  const backdrop = document.createElement('div');
  backdrop.className = 'crates-custom-backdrop';
  const panel = document.createElement('div');
  panel.className = 'crates-custom';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', 'Play a custom level');

  const title = document.createElement('strong');
  title.textContent = 'Custom level';
  const help = document.createElement('p');
  help.textContent = 'Paste a level in box-pushing notation: # wall, $ crate, . target, @ robot, * crate on a target, + robot on a target.';
  const field = document.createElement('textarea');
  field.className = 'crates-custom-text';
  field.rows = 9;
  field.maxLength = CUSTOM_MAX_CHARS;
  field.spellcheck = false;
  field.wrap = 'off';
  field.setAttribute('autocomplete', 'off');
  field.setAttribute('autocapitalize', 'off');
  field.setAttribute('autocorrect', 'off');
  field.setAttribute('aria-label', 'The level, one row per line');
  field.value = opts.text.slice(0, CUSTOM_MAX_CHARS);
  const status = document.createElement('p');
  status.className = 'crates-custom-status';
  status.setAttribute('role', 'status');
  const say = (message: string, bad = false) => {
    status.textContent = message;
    status.classList.toggle('bad', bad);
  };
  say(opts.text ? 'This is the level you played last. PLAY starts it again.' : 'Custom levels have no par and earn no trophies.');
  const playButton = button('PLAY');
  const pasteButton = button('PASTE');
  const closeButton = button('CLOSE');
  const row = document.createElement('div');
  row.className = 'crates-custom-buttons';
  row.append(playButton, ...(canPaste ? [pasteButton] : []), closeButton);
  panel.append(title, help, field, status, row);
  backdrop.append(panel);

  let open = true;
  let frame = 0;
  const close = () => {
    if (!open) return;
    open = false;
    cancelAnimationFrame(frame);
    window.removeEventListener('keydown', onKey, true);
    backdrop.remove();
    (before as HTMLElement | null)?.focus?.();
    opts.onClose();
  };

  const play = () => {
    if (!open) return;
    const problem = opts.onPlay(field.value);
    if (problem === null) close();
    else say(problem, true);
  };

  // Caught on the way down, before the game's own key handling: the keys still do their normal job
  // in the panel (typing and Ctrl+V in the box, Enter on a button) but go no further.
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      play();
    } else if (e.key === 'Tab') {
      // Tab stays among the panel's stops rather than reaching the page under it.
      e.preventDefault();
      const stops: Element[] = [field, playButton, ...(canPaste ? [pasteButton] : []), closeButton];
      const at = Math.max(0, stops.indexOf(document.activeElement ?? field));
      (stops[(at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length] as HTMLElement).focus();
    }
  };
  window.addEventListener('keydown', onKey, true);

  playButton.addEventListener('click', play);
  closeButton.addEventListener('click', close);
  pasteButton.addEventListener('click', () => {
    void (async () => {
      let text: string | null = null;
      try {
        text = await navigator.clipboard.readText();
      } catch {
        // No clipboard here, or the player or the browser said no: the box still takes a paste.
      }
      if (!open) return;
      if (text === null) {
        say('The browser kept the clipboard to itself. Paste into the box instead.', true);
        field.focus();
        return;
      }
      field.value = text.slice(0, CUSTOM_MAX_CHARS);
      say('Pasted. PLAY starts it.');
    })();
  });

  // A plays and B closes. A button already held as the panel opens has to be let go first.
  const wasDown = { [PAD.a]: true, [PAD.b]: true };
  const poll = () => {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    for (const [pad, act] of [[PAD.b, close], [PAD.a, play]] as const) {
      const down = padButtonDown(pads, pad);
      if (down && !wasDown[pad]) act();
      wasDown[pad] = down;
      if (!open) return;
    }
    frame = requestAnimationFrame(poll);
  };
  frame = requestAnimationFrame(poll);

  document.body.append(backdrop);
  field.focus();
  return { close };
}
