import { type KeyBinding, type PadBinding, REBINDABLE, type RebindableAction, type Seat, SEAT_ACTIONS, type SeatAction, SEATS, setKeySettingsReader } from './key-bindings';
import { isRecord, loadJSON, onExternalChange, saveJSON } from './storage';

export {
  ACTION_NAMES,
  DEFAULT_KEY_CODES,
  DEFAULT_KEY_LABELS,
  DEFAULT_PAD_BUTTONS,
  DEFAULT_SEAT_KEY_CODES,
  DEFAULT_SEAT_KEY_LABELS,
  helpKeys,
  isSharedAction,
  keyClash,
  keyCodesFor,
  keyLabel,
  keyRestoreBlocker,
  padButtonFor,
  padButtonLabel,
  padClash,
  padRestoreBlocker,
  REBINDABLE,
  SEAT_ACTIONS,
  SEATS,
  seatHelpKeys,
  seatKeyClash,
  seatKeyCodesFor,
  seatKeyRestoreBlocker,
  seatKeyUse,
  SHARED_ACTIONS,
  sharedKeyCodes,
  sharedKeyLabel,
  type KeyBinding,
  type PadBinding,
  type RebindableAction,
  type Seat,
  type SeatAction,
  type SeatKeyUse,
  type SharedAction,
} from './key-bindings';

/**
 * Arcade-wide player settings, shared by the hub and every game (saved on this device).
 * No Phaser here, so the hub can use it without loading the game engine.
 */

/** Highest gamepad button index a binding may use; standard pads have 17 buttons. */
const MAX_PAD_BUTTON = 31;
/** The highest `KeyboardEvent.keyCode` a key can have, and room for the longest key name shown for it. */
const MAX_KEY_CODE = 255;
const MAX_KEY_LABEL = 24;

export type Palette = 'neon' | 'colorblind';

/** Options for the on-screen controls shown on touch screens. */
export interface TouchSettings {
  /** A short vibration when an on-screen button is pressed (where the device supports it). */
  haptics: boolean;
  /** Size multiplier for the on-screen stick and buttons. */
  scale: number;
  /** Left-handed layout: the stick and buttons swap sides. */
  mirrored: boolean;
}

export const TOUCH_SCALE_MIN = 0.8;
export const TOUCH_SCALE_MAX = 1.5;

/** The next on-screen button size for a menu that steps through them: 10% bigger, wrapping from the largest back to the smallest. */
export function nextTouchScale(scale: number): number {
  const next = Math.round(scale * 10) + 1;
  return next > Math.round(TOUCH_SCALE_MAX * 10) ? TOUCH_SCALE_MIN : next / 10;
}

/**
 * How fast games run, as a share of full speed. Anything below 1 is an assist for players who need
 * more time to react, and a run played that way is kept off the records (shared/frame.ts).
 */
export const GAME_SPEEDS = [1, 0.85, 0.7] as const;
export type GameSpeed = (typeof GAME_SPEEDS)[number];

/** The game speed on offer that is closest to `value`, so a saved or typed number can never run a game faster than full speed or slower than the slowest. */
export function toGameSpeed(value: number): GameSpeed {
  return GAME_SPEEDS.reduce((best, speed) => (Math.abs(speed - value) < Math.abs(best - value) ? speed : best));
}

/** The next game speed for a menu that steps through them: one step slower, wrapping from the slowest back to full speed. */
export function nextGameSpeed(speed: number): GameSpeed {
  return GAME_SPEEDS[(GAME_SPEEDS.indexOf(toGameSpeed(speed)) + 1) % GAME_SPEEDS.length];
}

export interface Settings {
  /** Master volume, 0 to 1. */
  volume: number;
  muted: boolean;
  /** Turns off screen shake, flashes and decorative animation. */
  reducedMotion: boolean;
  /** 'colorblind' swaps the neon colors for a color-vision-deficiency-safe set (Okabe-Ito based). */
  palette: Palette;
  /** Custom keyboard keys per action, replacing that action's default keys. */
  bindings: Partial<Record<RebindableAction, KeyBinding>>;
  /** Custom keyboard keys per seat for two-player modes, replacing that seat's default key for the action. */
  seatBindings: Partial<Record<Seat, Partial<Record<SeatAction, KeyBinding>>>>;
  /** Custom gamepad button per action, replacing that action's default button on every player's pad. */
  padBindings: Partial<Record<RebindableAction, PadBinding>>;
  /**
   * Custom keys for the controls only one game has, by game slug and control name (the names in
   * games/<slug>/controls.ts). A custom key replaces that control's default keys (shared/own-controls.ts).
   */
  ownKeys: Record<string, Record<string, KeyBinding>>;
  /** The same for gamepad buttons. */
  ownButtons: Record<string, Record<string, PadBinding>>;
  /** Gamepads rumble on impacts (where the gamepad and the browser support it). */
  rumble: boolean;
  touch: TouchSettings;
  /** Game speed assist: 1 is full speed, lower values slow every game down. */
  gameSpeed: GameSpeed;
}

const KEY = 'settings';
/** Bumped when the saved shape changes, so a later version can tell old saves apart. */
const SAVE_VERSION = 1;

/** A saved key binding, if it is well formed. A key code is a small whole number; anything else (a hand-edited save, a damaged backup) keeps the default key. */
function savedKeyBinding(b: unknown): KeyBinding | undefined {
  if (isRecord(b) && Number.isInteger(b.code) && (b.code as number) > 0 && (b.code as number) <= MAX_KEY_CODE && typeof b.label === 'string') {
    return { code: b.code as number, label: b.label.slice(0, MAX_KEY_LABEL) };
  }
  return undefined;
}

/** A saved gamepad button, if it is one a pad can have. */
function savedPadBinding(b: unknown): PadBinding | undefined {
  return isRecord(b) && Number.isInteger(b.button) && (b.button as number) >= 0 && (b.button as number) <= MAX_PAD_BUTTON ? { button: b.button as number } : undefined;
}

/** A name a game or a control can have. */
const NAME = /^[a-z][\w-]*$/i;

/** Saved bindings by game and control, keeping only the well-formed ones. */
function savedByGame<T>(raw: Record<string, unknown>, read: (value: unknown) => T | undefined): Record<string, Record<string, T>> {
  const named = <V>(from: Record<string, unknown>, value: (v: unknown) => V | undefined) =>
    Object.fromEntries(Object.entries(from).flatMap(([name, v]) => (NAME.test(name) && value(v) !== undefined ? [[name, value(v) as V]] : [])));
  return named(raw, (game) => (isRecord(game) ? named(game, read) : undefined));
}

/** Keeps only the well-formed fields of a saved value; anything missing or malformed falls back to its default. */
function sanitize(raw: unknown): Partial<Settings> {
  if (!isRecord(raw)) return {};
  const out: Partial<Settings> = {};
  if (typeof raw.volume === 'number' && Number.isFinite(raw.volume)) out.volume = Math.min(1, Math.max(0, raw.volume));
  if (typeof raw.muted === 'boolean') out.muted = raw.muted;
  if (typeof raw.reducedMotion === 'boolean') out.reducedMotion = raw.reducedMotion;
  if (typeof raw.rumble === 'boolean') out.rumble = raw.rumble;
  if (raw.palette === 'neon' || raw.palette === 'colorblind') out.palette = raw.palette;
  if (typeof raw.gameSpeed === 'number' && Number.isFinite(raw.gameSpeed)) out.gameSpeed = toGameSpeed(raw.gameSpeed);
  if (isRecord(raw.bindings)) {
    const bindings: Settings['bindings'] = {};
    for (const action of REBINDABLE) {
      const b = savedKeyBinding(raw.bindings[action]);
      if (b) bindings[action] = b;
    }
    out.bindings = bindings;
  }
  if (isRecord(raw.seatBindings)) {
    const seatBindings: Settings['seatBindings'] = {};
    for (const seat of SEATS) {
      const saved = raw.seatBindings[seat];
      if (!isRecord(saved)) continue;
      const keys: Partial<Record<SeatAction, KeyBinding>> = {};
      for (const action of SEAT_ACTIONS) {
        const b = savedKeyBinding(saved[action]);
        if (b) keys[action] = b;
      }
      seatBindings[seat] = keys;
    }
    out.seatBindings = seatBindings;
  }
  if (isRecord(raw.padBindings)) {
    const padBindings: Settings['padBindings'] = {};
    for (const action of REBINDABLE) {
      const b = savedPadBinding(raw.padBindings[action]);
      if (b) padBindings[action] = b;
    }
    out.padBindings = padBindings;
  }
  if (isRecord(raw.ownKeys)) out.ownKeys = savedByGame(raw.ownKeys, savedKeyBinding);
  if (isRecord(raw.ownButtons)) out.ownButtons = savedByGame(raw.ownButtons, savedPadBinding);
  if (isRecord(raw.touch)) {
    const t = raw.touch;
    const base = defaults().touch;
    out.touch = {
      haptics: typeof t.haptics === 'boolean' ? t.haptics : base.haptics,
      scale: typeof t.scale === 'number' && Number.isFinite(t.scale) ? Math.min(TOUCH_SCALE_MAX, Math.max(TOUCH_SCALE_MIN, t.scale)) : base.scale,
      mirrored: typeof t.mirrored === 'boolean' ? t.mirrored : base.mirrored,
    };
  }
  return out;
}

function save(overrides: Partial<Settings>): void {
  saveJSON(KEY, { version: SAVE_VERSION, ...overrides });
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function defaults(): Settings {
  return {
    volume: 0.8,
    muted: false,
    reducedMotion: prefersReducedMotion(),
    palette: 'neon',
    bindings: {},
    seatBindings: {},
    padBindings: {},
    ownKeys: {},
    ownButtons: {},
    rumble: true,
    touch: { haptics: true, scale: 1, mirrored: false },
    gameSpeed: 1,
  };
}

/**
 * Only what the player has explicitly changed is saved. Everything else resolves from defaults()
 * on each load, so an option the player never touched (reduced motion) keeps following the OS.
 */
function readOverrides(): Partial<Settings> {
  return sanitize(loadJSON<unknown>(KEY, {}));
}

let overrides: Partial<Settings> = readOverrides();
let current: Settings = { ...defaults(), ...overrides };
setKeySettingsReader(getSettings);
const listeners = new Set<(s: Settings) => void>();
// Settings changed in another tab (e.g. on the hub while a game is open): adopt them, so a later
// write from this tab, such as toggling mute, does not put the old values back.
onExternalChange(KEY, () => {
  overrides = readOverrides();
  current = { ...defaults(), ...overrides };
  listeners.forEach((fn) => fn(current));
});

export function getSettings(): Readonly<Settings> {
  return current;
}

export function updateSettings(patch: Partial<Settings>): Settings {
  overrides = { ...overrides, ...patch };
  current = { ...defaults(), ...overrides };
  save(overrides);
  listeners.forEach((fn) => fn(current));
  return current;
}

export function resetSettings(): Settings {
  overrides = {};
  current = defaults();
  save(overrides);
  listeners.forEach((fn) => fn(current));
  return current;
}

/** Calls `fn` whenever settings change. Returns an unsubscribe function. */
export function onSettingsChange(fn: (s: Settings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
