import { announce } from '../../../shared/announce';
import { keyStep, selectKeys } from './panel-keys';

/** One choice in a panel: a button, or a link when it has an address. */
export interface PanelItem {
  /** A function for a label that shows a setting: refresh() asks it again. */
  label: string | (() => string);
  /** A second line under the label. */
  detail?: string;
  /** A small note in the corner: the key that picks it, how many are fitted. */
  note?: string;
  href?: string;
  /** Runs when the item is chosen. */
  onSelect?: () => void;
}

export interface PanelContent {
  title: string;
  /** Paragraphs under the title. */
  lines?: string[];
  items: PanelItem[];
  /** 'cards' lays the items out side by side, for the upgrade draft; 'grid' in two columns, for the settings. */
  layout?: 'list' | 'cards' | 'grid';
  /** The item that starts with the focus, counted from 0 (the first by default). */
  focus?: number;
}

export interface Panel {
  show: (content: PanelContent) => void;
  hide: () => void;
  isOpen: () => boolean;
  /** Updates the labels that show a setting. */
  refresh: () => void;
  /** Moves the focus by `step` items, wrapping at the ends. */
  move: (step: number) => void;
  /** Chooses the focused item, or the one at `index`. */
  select: (index?: number) => void;
}

/** A panel that opens in the middle of a fight must not take the click or key that was meant for the fight. */
const OPEN_GUARD_MS = 250;

/**
 * The one dialog this game uses for its menu, the upgrade draft, the pause and the end of a run.
 * Plain buttons, so they can be reached by Tab, arrow keys, gamepad, mouse and touch alike.
 */
export function createPanel(root: HTMLElement): Panel {
  let openedAt = 0;
  let refreshers: (() => void)[] = [];
  const items = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.panel-item')];

  const text = (tag: string, className: string, content: string): HTMLElement => {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = content;
    return el;
  };

  const build = (item: PanelItem): HTMLElement => {
    const el = document.createElement(item.href ? 'a' : 'button');
    el.className = 'panel-item';
    const { label: name } = item;
    const label = text('span', 'panel-label', typeof name === 'string' ? name : name());
    if (typeof name !== 'string') refreshers.push(() => void (label.textContent = name()));
    if (el instanceof HTMLAnchorElement) el.href = item.href ?? '';
    else {
      el.type = 'button';
      el.addEventListener('click', () => {
        if (performance.now() - openedAt < OPEN_GUARD_MS) return;
        item.onSelect?.();
        panel.refresh();
      });
    }
    if (item.note) el.append(text('span', 'panel-note', item.note));
    el.append(label);
    if (item.detail) el.append(text('span', 'panel-detail', item.detail));
    return el;
  };

  const panel: Panel = {
    show(content) {
      const title = text('h2', 'panel-title', content.title);
      title.id = 'panel-title';
      const list = document.createElement('div');
      list.className = 'panel-items';
      refreshers = [];
      list.append(...content.items.map(build));
      root.className = content.layout ?? 'list';
      root.replaceChildren(title, ...(content.lines ?? []).map((line) => text('p', 'panel-line', line)), list);
      root.hidden = false;
      // The dialog's name and the focused item are read out by themselves; the text between them is not.
      for (const line of content.lines ?? []) announce(line);
      openedAt = performance.now();
      items()[content.focus ?? 0]?.focus();
    },
    hide() {
      refreshers = [];
      root.hidden = true;
      root.replaceChildren();
    },
    isOpen: () => !root.hidden,
    refresh: () => refreshers.forEach((update) => update()),
    move(step) {
      const all = items();
      if (all.length === 0) return;
      const at = all.indexOf(document.activeElement as HTMLElement);
      all[at < 0 ? 0 : (at + step + all.length) % all.length].focus();
    },
    select(index) {
      const all = items();
      const el = index === undefined ? all.find((item) => item === document.activeElement) : all[index];
      el?.click();
    },
  };

  // Keys are handled here rather than left to the browser, which would press a focused button again
  // and again for a key still held from the fight.
  window.addEventListener('keydown', (e) => {
    if (!panel.isOpen()) return;
    const step = keyStep(e.keyCode);
    if (step !== 0) {
      // A direction still held from the fight must not spin through the cards.
      if (!e.repeat) panel.move(step);
    } else if (selectKeys().includes(e.keyCode)) {
      if (!e.repeat && root.contains(document.activeElement)) panel.select();
      else if (!root.contains(document.activeElement)) return;
    } else return;
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ' && root.contains(document.activeElement)) e.preventDefault();
  });

  return panel;
}
