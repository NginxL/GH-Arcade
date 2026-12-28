/**
 * Couch-friendly hub navigation: arrow keys or a gamepad move between cabinet cards.
 *
 * Gamepad: d-pad / left stick move, A opens the game, B closes an open panel,
 * LB / RB go along the buttons above the cards (sharing today's results, the filters, Surprise me), where A presses the one in focus, Y opens Trophies, Start opens Settings.
 *
 * Inside an open panel the gamepad works its controls: up / down move between them (scrolling the
 * panel on the way), left / right change a slider or a list, A presses a button or ticks a box.
 */

import { PAD, STICK_PRESS } from '../../shared/gamepad';

const REPEAT_DELAY_MS = 380;
const REPEAT_RATE_MS = 140;

function cards(): HTMLAnchorElement[] {
  return [...document.querySelectorAll<HTMLAnchorElement>('#game-grid .card-link')];
}

function columns(grid: HTMLElement): number {
  return Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);
}

/** Whether the share panel is open over the hub. It has its own buttons and keys (shared/overlay-panel.ts). */
function overlayOpen(): boolean {
  return document.querySelector('.overlay-panel') !== null;
}

function openDialog(): HTMLDialogElement | null {
  // The last one open is on top: the confirmation step opens over a panel (src/hub/confirm.ts).
  return [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1) ?? null;
}

/**
 * The card to focus after a move of (dx, dy) in a grid of `count` cards laid out in `columns`:
 * the first card when none is focused yet (`current` below 0), otherwise the card that many
 * columns and rows away, stopping at the first and last card. -1 if there are no cards.
 */
export function gridStep(count: number, current: number, dx: number, dy: number, columns: number): number {
  if (count <= 0) return -1;
  if (current < 0) return 0;
  return Math.max(0, Math.min(count - 1, current + dx + dy * columns));
}

/** Moves focus between cards like a grid; returns false if there was nothing to move. */
function moveFocus(dx: number, dy: number): boolean {
  const list = cards();
  if (!list.length) return false;
  const grid = document.querySelector<HTMLElement>('#game-grid')!;
  const current = list.indexOf(document.activeElement as HTMLAnchorElement);
  focusCard(list[gridStep(list.length, current, dx, dy, columns(grid))]);
  return true;
}

function focusCard(card: HTMLAnchorElement): void {
  clearGridFocus();
  // A class as well as :focus-visible, because focus moved by a gamepad isn't always "visible" to the browser.
  card.classList.add('nav-focus');
  card.focus({ preventScroll: true });
  card.scrollIntoView({ block: 'nearest', behavior: document.documentElement.classList.contains('reduced-motion') ? 'auto' : 'smooth' });
}

/** The next position in a list of `count` controls, stopping at either end; -1 if there are none. */
export function stepIndex(count: number, current: number, dir: number): number {
  // Nothing chosen yet: start at the top, whichever way was pressed.
  if (count <= 0) return -1;
  if (current < 0) return 0;
  return Math.max(0, Math.min(count - 1, current + dir));
}

/** A slider's value one step up or down, kept on its step grid and inside its range. */
export function steppedValue(value: number, min: number, max: number, step: number, dir: number): number {
  const size = step > 0 ? step : 1;
  const next = min + Math.round((value - min) / size + dir) * size;
  return Math.max(min, Math.min(max, next));
}

/** The visible, enabled controls that a gamepad can reach inside a panel. */
function panelControls(dialog: HTMLElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>('a[href], button, input, select')].filter(
    (el) => !(el as HTMLButtonElement).disabled && el.getAttribute('type') !== 'file' && el.getClientRects().length > 0,
  );
}

/** Where the gamepad last was in the open panel, for when the focused control is redrawn and loses focus. */
let panelIndex = -1;

function clearPanelFocus(): void {
  document.querySelectorAll('.panel .nav-focus').forEach((el) => el.classList.remove('nav-focus'));
}

/** Node.DOCUMENT_POSITION_FOLLOWING, which is also set for a node inside the other one. */
const FOLLOWING = 4;

/** The first link or button inside or after the section that Jump to went to, or null without a jump. */
export function afterJump(dialog: HTMLElement): HTMLElement | null {
  const section = dialog.querySelector('[data-jumped]');
  return (section && panelControls(dialog).find((el) => section.compareDocumentPosition(el) & FOLLOWING)) ?? null;
}

/**
 * Moves the gamepad's focus up or down a panel. A control that is off screen is scrolled toward
 * first, a screenful at a time, so long panels (the trophy list) can be read on the way. Under a
 * sticky header counts as off screen. Exported for its test.
 */
export function movePanelFocus(dialog: HTMLDialogElement, dir: number): void {
  const controls = panelControls(dialog);
  const header = dialog.querySelector<HTMLElement>('.trophy-nav');
  const active = controls.indexOf(document.activeElement as HTMLElement);
  const from = active >= 0 ? active : Math.min(panelIndex, controls.length - 1);
  let next = stepIndex(controls.length, from, dir);
  // Down from the header goes on from the game that Jump to showed, not from the top of the list.
  if (dir > 0 && header?.contains(controls[from] ?? null) && !header.contains(controls[next])) {
    const start = afterJump(dialog);
    if (start) next = controls.indexOf(start);
  }
  const target = controls[next];
  const view = dialog.getBoundingClientRect();
  const top = header ? Math.max(view.top, header.getBoundingClientRect().bottom) : view.top;
  const box = target && !header?.contains(target) ? target.getBoundingClientRect() : undefined;
  const above = box ? top - box.top : 0;
  const below = box ? box.bottom - view.bottom : 0;
  if (!target || next === from || above > 0 || below > 0) {
    const before = dialog.scrollTop;
    const screenful = dialog.clientHeight * 0.6;
    const by = !target || next === from ? dir * screenful : above > 0 ? -Math.min(above, screenful) : Math.min(below, screenful);
    dialog.scrollBy({ top: by, behavior: 'auto' });
    // Still more to read (or nowhere left to go): the focus stays where it is.
    if (dialog.scrollTop !== before || !target || next === from) return;
  }
  clearPanelFocus();
  panelIndex = next;
  // A class as well as :focus-visible, because focus moved by a gamepad isn't always "visible" to the browser.
  target.classList.add('nav-focus');
  target.focus({ preventScroll: true });
  // The Trophies panel's scroll padding keeps this clear of its header.
  target.scrollIntoView({ block: 'nearest' });
}

/** Left / right on the focused control: one step of a slider, or the previous / next entry of a list. */
function adjustPanelControl(dir: number): void {
  const el = document.activeElement;
  if (el instanceof HTMLInputElement && el.type === 'range') {
    const next = steppedValue(Number(el.value), Number(el.min || 0), Number(el.max || 100), Number(el.step || 1), dir);
    if (next === Number(el.value)) return;
    el.value = String(next);
  } else if (el instanceof HTMLSelectElement) {
    const next = stepIndex(el.options.length, el.selectedIndex, dir);
    if (next === el.selectedIndex) return;
    el.selectedIndex = next;
  } else return;
  // The panels listen for these, exactly as when the control is changed by hand.
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

/** A activates the focused button, link or toggle; with no focused control, move focus into the panel. */
function activatePanelControl(dialog: HTMLDialogElement): void {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || !dialog.contains(el) || !panelControls(dialog).includes(el)) {
    movePanelFocus(dialog, 1);
    return;
  }
  if (
    el instanceof HTMLAnchorElement ||
    el instanceof HTMLButtonElement ||
    (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio'))
  ) el.click();
}

/** The buttons above the grid that a gamepad can reach. */
const ABOVE_GRID = '#share-dailies, #filters button, #surprise';

/** Moves the focus along the buttons above the grid, around the ends. */
function moveAboveGrid(dir: number): void {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>(ABOVE_GRID)].filter((b) => b.getClientRects().length > 0);
  if (!buttons.length) return;
  const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
  clearGridFocus();
  const next = buttons[current < 0 ? (dir > 0 ? 0 : buttons.length - 1) : (current + dir + buttons.length) % buttons.length];
  next.classList.add('nav-focus');
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: 'nearest' });
}

/** Takes the gamepad's highlight off the page behind the panels. */
function clearGridFocus(): void {
  document.querySelectorAll('main .nav-focus').forEach((el) => el.classList.remove('nav-focus'));
}

function openFocusedTrophies(): void {
  const button = document.activeElement?.closest('.card')?.querySelector<HTMLButtonElement>('.card-trophies');
  (button ?? document.querySelector<HTMLButtonElement>('#open-trophies'))?.click();
}

export function initHubNavigation(): void {
  document.addEventListener('keydown', (e) => {
    if (openDialog() || e.altKey || e.ctrlKey || e.metaKey) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select')) return;
    if (e.key.toLowerCase() === 'y' && target.closest('.card')) {
      e.preventDefault();
      openFocusedTrophies();
      return;
    }
    const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const move = moves[e.key];
    if (move && moveFocus(...move)) e.preventDefault();
  });
  // Mouse or touch use drops the gamepad highlight so it doesn't linger.
  document.addEventListener('pointerdown', () => {
    clearGridFocus();
    clearPanelFocus();
  });
  // Each panel starts from its first control again the next time it opens.
  document.querySelectorAll('dialog').forEach((d) =>
    d.addEventListener('close', () => {
      panelIndex = -1;
      clearPanelFocus();
    }),
  );

  // Gamepad polling. Buttons fire once per press; directions repeat while held, like a menu.
  const prev = new Set<string>();
  let heldDir = '';
  let heldSince = 0;
  let lastRepeat = 0;
  /** Whether a row of the settings was waiting for a button or key in the last frame. */
  let wasWaiting = false;

  // The loop only runs while a gamepad is connected, so a hub without one goes idle.
  let polling = false;
  const connectedPad = () => navigator.getGamepads?.().find((p) => p && p.connected) ?? null;
  const poll = (now: number) => {
    const pad = connectedPad();
    if (!pad) {
      polling = false;
      prev.clear();
      heldDir = '';
      return;
    }
    {
      const down = new Set<string>();
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      const [ax, ay] = [pad.axes[0] ?? 0, pad.axes[1] ?? 0];
      if (b(PAD.left) || ax < -STICK_PRESS) down.add('left');
      if (b(PAD.right) || ax > STICK_PRESS) down.add('right');
      if (b(PAD.up) || ay < -STICK_PRESS) down.add('up');
      if (b(PAD.down) || ay > STICK_PRESS) down.add('down');
      if (b(PAD.a)) down.add('a');
      if (b(PAD.b)) down.add('b');
      if (b(PAD.y)) down.add('y');
      if (b(PAD.lb)) down.add('lb');
      if (b(PAD.rb)) down.add('rb');
      if (b(PAD.start)) down.add('start');
      const dialog = openDialog();
      const waiting = dialog?.querySelector<HTMLElement>('.rebind.listening') ?? null;
      // The press that answers a waiting row may have been taken earlier in this frame, so the row no
      // longer waits: that press is spent, and must not also close the dialog or press something in it.
      // Nor does a press meant for the share panel move or press anything on the page under it.
      const answered = (wasWaiting && !waiting) || overlayOpen();
      wasWaiting = waiting !== null;
      const pressed = (k: string) => !answered && down.has(k) && !prev.has(k);

      if (dialog && waiting) {
        // While Settings waits for a gamepad button to bind (src/hub/pad-press.ts), every press is
        // an answer. A key binding waits for a key instead, so B stands in for Escape and cancels it.
        if (pressed('b') && !waiting.closest('#pad-bindings, #own-buttons')) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        heldDir = '';
      } else if (dialog) {
        if (pressed('b')) dialog.close();
        else if (pressed('a')) activatePanelControl(dialog);
      }
      if (!dialog) {
        if (pressed('a')) {
          const active = document.activeElement as HTMLElement | null;
          if (active?.matches(`.card-link, ${ABOVE_GRID}`)) active.click();
          else moveFocus(0, 0);
        }
        if (pressed('lb')) moveAboveGrid(-1);
        if (pressed('rb')) moveAboveGrid(1);
        if (pressed('y')) openFocusedTrophies();
        if (pressed('start')) document.querySelector<HTMLButtonElement>('#open-settings')?.click();
      }
      // Directions move between cards, or between the controls of an open panel.
      if (!waiting && !answered) {
        const dir = ['left', 'right', 'up', 'down'].find((d) => down.has(d)) ?? '';
        if (dir && dir !== heldDir) {
          heldDir = dir;
          heldSince = now;
          lastRepeat = now;
          step(dir);
        } else if (dir && now - heldSince > REPEAT_DELAY_MS && now - lastRepeat > REPEAT_RATE_MS) {
          lastRepeat = now;
          step(dir);
        } else if (!dir) {
          heldDir = '';
        }
      }
      prev.clear();
      down.forEach((k) => prev.add(k));
    }
    requestAnimationFrame(poll);
  };
  const step = (dir: string) => {
    const d: Record<string, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
    const [dx, dy] = d[dir];
    const dialog = openDialog();
    if (!dialog && dx && document.activeElement?.matches(ABOVE_GRID)) moveAboveGrid(dx);
    else if (!dialog) moveFocus(dx, dy);
    else if (dy) movePanelFocus(dialog, dy);
    else adjustPanelControl(dx);
  };
  const startPolling = () => {
    if (polling) return;
    polling = true;
    requestAnimationFrame(poll);
  };
  // Browsers announce a gamepad on its first button press; one that is already known is picked up at once.
  window.addEventListener('gamepadconnected', startPolling);
  if (connectedPad()) startPolling();
}
