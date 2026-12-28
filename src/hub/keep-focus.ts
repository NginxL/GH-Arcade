/** What can hold the focus inside a card or a table row. */
const FOCUSABLE = 'a, button';

/**
 * Replaces a list's cards or rows without losing the keyboard's place: when one of them had the
 * focus, the same button or link of its replacement gets it, or the first one when that button is
 * gone (Default, once a key is back on its default). Each child is told apart by its `data-key`.
 */
export function replaceKeepingFocus(list: HTMLElement, children: HTMLElement[]): void {
  const focused = document.activeElement;
  const old = [...list.children].find((child) => child.contains(focused)) as HTMLElement | undefined;
  const at = old ? [...old.querySelectorAll(FOCUSABLE)].indexOf(focused as Element) : -1;
  list.replaceChildren(...children);
  if (!old || at < 0) return;
  const targets = children.find((child) => child.dataset.key === old.dataset.key)?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [];
  // The page must not jump: the new one is where the old one was, or moved because the order changed.
  (targets[at] ?? targets[0])?.focus({ preventScroll: true });
}
