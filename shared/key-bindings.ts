import { DEFAULT_KEYS, keyCodesOf, keyNames, PLAYER_KEYS } from './default-keys';
import { PAD } from './gamepad';

/**
 * Default key and gamepad bindings, action names, and helpers that resolve the player's current
 * bindings and spot clashes. No Phaser here; shared/settings.ts connects its live settings via
 * setKeySettingsReader() and re-exports everything else.
 */

/** The shared actions players can rebind. What only one game has (e.g. Stack's rotate) is under `ownKeys` and `ownButtons`. */
export const REBINDABLE = ['left', 'right', 'up', 'down', 'action', 'alt', 'pause', 'mute'] as const;
export type RebindableAction = (typeof REBINDABLE)[number];

/** The two seats of a local two-player game. */
export const SEATS = [1, 2] as const;
export type Seat = (typeof SEATS)[number];

/** Actions both players share in two-player modes, where every other key belongs to one seat. */
export const SHARED_ACTIONS = ['pause', 'mute'] as const;
export type SharedAction = (typeof SHARED_ACTIONS)[number];
export const isSharedAction = (action: RebindableAction): action is SharedAction => (SHARED_ACTIONS as readonly string[]).includes(action);

/** Actions each seat has keys of its own for. Pause and Mute are shared by both seats instead. */
export const SEAT_ACTIONS = ['left', 'right', 'up', 'down', 'action', 'alt'] as const satisfies readonly Exclude<RebindableAction, SharedAction>[];
export type SeatAction = (typeof SEAT_ACTIONS)[number];

export const ACTION_NAMES: Record<RebindableAction, string> = {
  left: 'Move left',
  right: 'Move right',
  up: 'Up / jump / thrust',
  down: 'Down / slide / soft drop',
  action: 'Action (launch, fire, jump)',
  alt: 'Alternate (warp, slide)',
  pause: 'Pause',
  mute: 'Mute',
};

/** Human-readable default keys per action, for the settings screen. */
export const DEFAULT_KEY_LABELS = Object.fromEntries(REBINDABLE.map((a) => [a, keyNames(DEFAULT_KEYS[a])])) as Record<RebindableAction, string>;

/** keyCodes behind the default keys (DEFAULT_KEYS), for start prompts and for spotting clashes when rebinding. */
export const DEFAULT_KEY_CODES = Object.fromEntries(REBINDABLE.map((a) => [a, keyCodesOf(DEFAULT_KEYS[a])])) as Record<RebindableAction, number[]>;

/** Human-readable default keys per seat in two-player modes, for the settings screen. */
const seatDefaultLabels = (seat: Seat) => Object.fromEntries(SEAT_ACTIONS.map((a) => [a, keyNames(PLAYER_KEYS[seat][a])])) as Record<SeatAction, string>;
export const DEFAULT_SEAT_KEY_LABELS: Record<Seat, Record<SeatAction, string>> = { 1: seatDefaultLabels(1), 2: seatDefaultLabels(2) };

/** keyCodes behind each seat's default keys (PLAYER_KEYS). */
const seatDefaultCodes = (seat: Seat) => Object.fromEntries(SEAT_ACTIONS.map((a) => [a, keyCodesOf(PLAYER_KEYS[seat][a])])) as Record<SeatAction, number[]>;
export const DEFAULT_SEAT_KEY_CODES: Record<Seat, Record<SeatAction, number[]>> = { 1: seatDefaultCodes(1), 2: seatDefaultCodes(2) };

/** The gamepad button behind each action by default (standard mapping). The left stick always moves as well. */
export const DEFAULT_PAD_BUTTONS: Record<RebindableAction, number> = {
  left: PAD.left,
  right: PAD.right,
  up: PAD.up,
  down: PAD.down,
  action: PAD.a,
  alt: PAD.b,
  pause: PAD.start,
  mute: PAD.back,
};

export interface PadBinding {
  /** Button index in the gamepad's `buttons` list. */
  button: number;
}

export interface KeyBinding {
  /** KeyboardEvent.keyCode, which Phaser uses for its keys. */
  code: number;
  /** What to show the player, e.g. "K" or "Space". */
  label: string;
}

interface BindingSettings {
  bindings: Partial<Record<RebindableAction, KeyBinding>>;
  seatBindings: Partial<Record<Seat, Partial<Record<SeatAction, KeyBinding>>>>;
  padBindings: Partial<Record<RebindableAction, PadBinding>>;
}

let readSettings: () => BindingSettings = () => ({ bindings: {}, seatBindings: {}, padBindings: {} });

/** Connects the resolvers below to the live settings without importing shared/settings.ts. */
export function setKeySettingsReader(read: () => BindingSettings): void {
  readSettings = read;
}

/** The keyCodes that currently trigger an action for a solo player: the custom key, or the defaults. */
export function keyCodesFor(action: RebindableAction): number[] {
  const custom = readSettings().bindings[action];
  return custom ? [custom.code] : DEFAULT_KEY_CODES[action];
}

/** The other action, if any, that a key already triggers (through its custom key or its defaults). */
export function keyClash(action: RebindableAction, code: number): RebindableAction | undefined {
  return REBINDABLE.find((other) => other !== action && keyCodesFor(other).includes(code));
}

/**
 * The action, if any, that stops `action` going back to its default keys: one that has since been
 * given one of them.
 */
export function keyRestoreBlocker(action: RebindableAction): RebindableAction | undefined {
  return REBINDABLE.find((other) => {
    const custom = readSettings().bindings[other];
    return other !== action && custom !== undefined && DEFAULT_KEY_CODES[action].includes(custom.code);
  });
}

/**
 * Upper-case key name(s) for on-screen prompts, following the player's bindings: "K" when rebound,
 * otherwise the defaults ("P / ESC"). `first` keeps only the first default key ("SPACE").
 */
export function keyLabel(action: RebindableAction, first = false): string {
  const custom = readSettings().bindings[action];
  const label = custom ? custom.label : DEFAULT_KEY_LABELS[action];
  return (first && !custom ? label.split(' / ')[0] : label).toUpperCase();
}

/** The gamepad button that currently triggers an action: the custom one, or the default. */
export function padButtonFor(action: RebindableAction): number {
  return readSettings().padBindings[action]?.button ?? DEFAULT_PAD_BUTTONS[action];
}

/** The other action, if any, that a gamepad button already triggers (its custom button, or its default). */
export function padClash(action: RebindableAction, button: number): RebindableAction | undefined {
  return REBINDABLE.find((other) => other !== action && padButtonFor(other) === button);
}

/**
 * The action, if any, that stops `action` going back to its default button: one that has since been
 * given it.
 */
export function padRestoreBlocker(action: RebindableAction): RebindableAction | undefined {
  return REBINDABLE.find((other) => other !== action && readSettings().padBindings[other]?.button === DEFAULT_PAD_BUTTONS[action]);
}

const PAD_BUTTON_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'Left stick', 'Right stick', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];

/** What to call a gamepad button, by its index in the standard mapping: "A", "Start", "D-pad up", or "Button 17". */
export function padButtonLabel(button: number): string {
  return PAD_BUTTON_NAMES[button] ?? `Button ${button}`;
}

/**
 * The keyCodes that trigger an action for one seat of a two-player game: the seat's custom key, or
 * its default half of the keyboard (W A S D Space Shift, or the arrows Enter Ctrl).
 */
export function seatKeyCodesFor(seat: Seat, action: SeatAction): number[] {
  const custom = readSettings().seatBindings[seat]?.[action];
  return custom ? [custom.code] : DEFAULT_SEAT_KEY_CODES[seat][action];
}

/** What a key does in two-player modes: an action of one seat, or (with no seat) one both players share. */
export interface SeatKeyUse {
  seat?: Seat;
  action: RebindableAction;
}

/** The seat and action a key currently belongs to in two-player modes, if any. `except` leaves one seat's action out. */
export function seatKeyUse(code: number, except?: { seat: Seat; action: SeatAction }): SeatKeyUse | undefined {
  for (const seat of SEATS) {
    for (const action of SEAT_ACTIONS) {
      if (except?.seat === seat && except.action === action) continue;
      if (seatKeyCodesFor(seat, action).includes(code)) return { seat, action };
    }
  }
  return undefined;
}

/**
 * What stops a seat's action taking a key: another seat action (of either player) that already uses
 * it, or Pause or Mute. The default Pause and Mute keys stay off limits even while those are rebound,
 * because two-player modes fall back to them when a seat takes the rebound key (sharedKeyCodes).
 */
export function seatKeyClash(seat: Seat, action: SeatAction, code: number): SeatKeyUse | undefined {
  const taken = seatKeyUse(code, { seat, action });
  if (taken) return taken;
  const shared = SHARED_ACTIONS.find((other) => DEFAULT_KEY_CODES[other].includes(code) || readSettings().bindings[other]?.code === code);
  return shared && { action: shared };
}

/**
 * The seat action, if any, that stops a seat's action going back to its default key: one (of either
 * player) that has since been given that key.
 */
export function seatKeyRestoreBlocker(seat: Seat, action: SeatAction): SeatKeyUse | undefined {
  const codes = DEFAULT_SEAT_KEY_CODES[seat][action];
  for (const otherSeat of SEATS) {
    for (const other of SEAT_ACTIONS) {
      const custom = readSettings().seatBindings[otherSeat]?.[other];
      if ((otherSeat !== seat || other !== action) && custom && codes.includes(custom.code)) return { seat: otherSeat, action: other };
    }
  }
  return undefined;
}

/**
 * Key names of one seat for a two-player game's help text, like helpKeys(): `written` is returned as
 * is while the seat has none of the actions rebound, and each action's current key is listed once
 * one is ("J, D").
 */
export function seatHelpKeys(seat: Seat, actions: SeatAction | readonly SeatAction[], written: string): string {
  const list = typeof actions === 'string' ? [actions] : actions;
  const custom = readSettings().seatBindings[seat] ?? {};
  if (!list.some((action) => custom[action])) return written;
  return list.map((action) => custom[action]?.label ?? DEFAULT_SEAT_KEY_LABELS[seat][action]).join(', ');
}

/** The player's own key for a shared action, unless one of the two-player seats already uses that key. */
function sharedBinding(action: SharedAction): KeyBinding | undefined {
  const custom = readSettings().bindings[action];
  return custom && !seatKeyUse(custom.code) ? custom : undefined;
}

/** The keyCodes that trigger Pause or Mute in two-player modes: the custom key if no seat uses it, or the defaults. */
export function sharedKeyCodes(action: SharedAction): number[] {
  const custom = sharedBinding(action);
  return custom ? [custom.code] : DEFAULT_KEY_CODES[action];
}

/** Like keyLabel(), for Pause or Mute in two-player modes. */
export function sharedKeyLabel(action: SharedAction): string {
  return (sharedBinding(action)?.label ?? DEFAULT_KEY_LABELS[action]).toUpperCase();
}

/**
 * Key names for a game's help text. `written` is how the help words the default keys ("P", "← →",
 * "arrows / WASD") and is returned as is while none of the actions is rebound. Once one is, each
 * action's current keys are listed instead ("K", or "J, → / D"), so the help never names a key that
 * no longer works.
 */
export function helpKeys(actions: RebindableAction | readonly RebindableAction[], written: string): string {
  const list = typeof actions === 'string' ? [actions] : actions;
  if (!list.some((action) => readSettings().bindings[action])) return written;
  return list.map((action) => readSettings().bindings[action]?.label ?? DEFAULT_KEY_LABELS[action]).join(', ');
}
