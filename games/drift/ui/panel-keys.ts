import { PAD } from '../../../shared/gamepad';
import { keyCodesFor, padButtonFor, type RebindableAction } from '../../../shared/settings';

/**
 * What walks through a panel and chooses in it: the player's own direction and Action keys and
 * buttons, as in the other games' menus. Enter, Space, the arrow keys, A and the d-pad work as well,
 * unless the player gave one of them another job in a menu.
 */
const ENTER = 13;
const SPACE = 32;
const ARROW = { left: 37, up: 38, right: 39, down: 40 };

const MENU_JOBS: RebindableAction[] = ['pause', 'mute', 'action', 'up', 'down', 'left', 'right'];
const freeKeys = (codes: number[]): number[] => codes.filter((code) => !MENU_JOBS.some((job) => keyCodesFor(job).includes(code)));
const freeButtons = (buttons: number[]): number[] => buttons.filter((button) => !MENU_JOBS.some((job) => padButtonFor(job) === button));

/** The keys that choose the focused item. */
export function selectKeys(): number[] {
  return [...keyCodesFor('action'), ...freeKeys([ENTER, SPACE])];
}

/** The gamepad buttons that choose the focused item. */
export function selectButtons(): number[] {
  return [padButtonFor('action'), ...freeButtons([PAD.a])];
}

/** Which way a key moves through the items: -1, 1, or 0 for a key that does not. */
export function keyStep(code: number): number {
  const goes = (a: 'up' | 'down', b: 'left' | 'right'): boolean => [...keyCodesFor(a), ...keyCodesFor(b), ...freeKeys([ARROW[a], ARROW[b]])].includes(code);
  if (goes('up', 'left')) return -1;
  return goes('down', 'right') ? 1 : 0;
}

/** The gamepad buttons that move back (-1) or on (1) through the items. */
export function stepButtons(step: -1 | 1): number[] {
  return step < 0
    ? [padButtonFor('up'), padButtonFor('left'), ...freeButtons([PAD.up, PAD.left])]
    : [padButtonFor('down'), padButtonFor('right'), ...freeButtons([PAD.down, PAD.right])];
}
