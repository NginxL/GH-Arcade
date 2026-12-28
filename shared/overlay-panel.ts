import { PAD } from './gamepad';
import './overlay-panel.css';

/**
 * A small modal DOM dialog over a game canvas: title, optional help line, text box, status line
 * and action buttons. Built with DOM calls and classes, so it suits the pages'
 * Content-Security-Policy. No Phaser here.
 */

export interface OverlayPanel {
  /** Removes the panel. Safe to call more than once; `onClose` runs the first time only. */
  close(): void;
}

export interface OverlayPanelHandle extends OverlayPanel {
  isOpen(): boolean;
  /** Toggles `bad` only when passed, so callers without error states never touch `classList`. */
  setStatus(message: string, bad?: boolean): void;
  readonly field: HTMLTextAreaElement;
}

export interface OverlayPanelButton {
  label: string;
  onClick(panel: OverlayPanelHandle): void;
}

export interface OverlayPanelOptions {
  /** The panel's own class name, used as the prefix for its child elements. */
  className: string;
  title: string;
  /** Dialog ARIA label when it differs from `title`. */
  ariaLabel?: string;
  help?: string;
  status: string;
  selectOnOpen?: boolean;
  field(el: HTMLTextAreaElement): void;
  buttons: OverlayPanelButton[];
  /** Handles keys other than Escape and Tab, after propagation has already been stopped. */
  onKeyDown?(e: KeyboardEvent, panel: OverlayPanelHandle): void;
  /** Action for gamepad A; B always closes. */
  onPadConfirm?(panel: OverlayPanelHandle): void;
  onClose(): void;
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
 * Opens the panel and calls `onClose` once it is dismissed. While it is open the keyboard belongs
 * to the panel, so the game under it does not also act on the keys; the caller still has to stop
 * its own gamepad handling until `onClose`.
 */
export function openOverlayPanel(opts: OverlayPanelOptions): OverlayPanel {
  const before = document.activeElement;
  const cls = opts.className;

  const backdrop = document.createElement('div');
  backdrop.className = `overlay-panel-backdrop ${cls}-backdrop`;
  const panel = document.createElement('div');
  panel.className = `overlay-panel ${cls}`;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', opts.ariaLabel ?? opts.title);

  const title = document.createElement('strong');
  title.textContent = opts.title;
  const field = document.createElement('textarea');
  field.className = `overlay-panel-text ${cls}-text`;
  opts.field(field);
  const status = document.createElement('p');
  status.className = `overlay-panel-status ${cls}-status`;
  status.setAttribute('role', 'status');
  status.textContent = opts.status;
  const buttonEls = opts.buttons.map((spec) => button(spec.label));
  const row = document.createElement('div');
  row.className = `overlay-panel-buttons ${cls}-buttons`;
  row.append(...buttonEls);
  if (opts.help) {
    const help = document.createElement('p');
    help.textContent = opts.help;
    panel.append(title, help, field, status, row);
  } else {
    panel.append(title, field, status, row);
  }
  backdrop.append(panel);

  let open = true;
  let frame = 0;
  const close = () => {
    if (!open) return;
    open = false;
    cancelAnimationFrame(frame);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKeyUp, true);
    backdrop.remove();
    (before as HTMLElement | null)?.focus?.();
    opts.onClose();
  };

  const handle: OverlayPanelHandle = {
    close,
    isOpen: () => open,
    setStatus: (message, bad) => {
      status.textContent = message;
      if (bad !== undefined) status.classList.toggle('bad', bad);
    },
    field,
  };

  // Caught on the way down, before the game's own key handling: keys keep their normal job inside
  // the panel (Enter on a button, typing or copy/paste in the box) but go no further.
  const stops: Element[] = [field, ...buttonEls];
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const at = Math.max(0, stops.indexOf(document.activeElement ?? field));
      (stops[(at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length] as HTMLElement).focus();
    } else {
      opts.onKeyDown?.(e, handle);
    }
  };
  window.addEventListener('keydown', onKey, true);
  // The release too: a browser presses a button on the keyup of Space, which the game would cancel.
  const onKeyUp = (e: KeyboardEvent) => e.stopPropagation();
  window.addEventListener('keyup', onKeyUp, true);

  opts.buttons.forEach((spec, i) => buttonEls[i].addEventListener('click', () => spec.onClick(handle)));

  // Buttons already held as the panel opens have to be let go first.
  const { onPadConfirm } = opts;
  const actions: ReadonlyArray<readonly [number, () => void]> = onPadConfirm ? [[PAD.b, close], [PAD.a, () => onPadConfirm(handle)]] : [[PAD.b, close]];
  const wasDown: Record<number, boolean> = { [PAD.b]: true, [PAD.a]: true };
  const poll = () => {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    for (const [pad, act] of actions) {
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
  if (opts.selectOnOpen) field.select();
  return { close };
}
