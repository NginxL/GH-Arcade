import { extraButtonUses, extraKeyUses, extraUsesText, GAME_EXTRAS, type GameExtras, keyCodeOf } from '../../shared/extra-controls';
import { ownControls } from '../../shared/own-controls';
import {
  ACTION_NAMES,
  DEFAULT_KEY_LABELS,
  getSettings,
  isSharedAction,
  keyClash,
  keyCodesFor,
  type KeyBinding,
  padButtonLabel,
  padButtonFor,
  padClash,
  REBINDABLE,
  type RebindableAction,
  type Seat,
  type SeatAction,
  seatKeyClash,
  seatKeyUse,
  type SeatKeyUse,
} from '../../shared/settings';

/** Keys that cannot be bound: Tab moves focus, and these modifiers and system keys belong to the browser or OS. */
const UNBINDABLE = new Set(['Tab', 'Control', 'Alt', 'AltGraph', 'Meta', 'OS', 'CapsLock', 'ContextMenu', 'Unidentified', 'Dead', 'Process']);

/** What a key is used for in two-player modes, for a message: "Player 1's Move left", or "Pause". */
export const seatUseName = (use: SeatKeyUse): string => (use.seat ? `Player ${use.seat}'s ${ACTION_NAMES[use.action]}` : ACTION_NAMES[use.action]);


type BindingDecision = { save: boolean; note: string };

export function nextPadPress(held: ReadonlySet<string>, down: ReadonlySet<string>): { held: Set<string>; button: number | null } {
  const stillHeld = new Set([...held].filter((id) => down.has(id)));
  const fresh = [...down].find((id) => !stillHeld.has(id));
  return { held: stillHeld, button: fresh === undefined ? null : Number(fresh.split(':')[1]) };
}

/** Every game's own controls that have a key (or button) the player chose. */
const chosenExtras = (kind: 'ownKeys' | 'ownButtons'): GameExtras[] =>
  GAME_EXTRAS.map((extras) => ({ ...extras, controls: Object.fromEntries(Object.entries(extras.controls).filter(([name]) => getSettings()[kind][extras.slug]?.[name])) }));

export function padAssignMessage(action: RebindableAction, button: number): BindingDecision {
  const clash = padClash(action, button);
  const label = padButtonLabel(button);
  if (clash) return { save: false, note: `${label} is already used for ${ACTION_NAMES[clash]}. Pick another button, or change that one first.` };
  // The defaults of a game's own controls are only a clash for Pause and Mute, which work in every game.
  const uses = extraButtonUses(button, isSharedAction(action) ? GAME_EXTRAS : chosenExtras('ownButtons'));
  return { save: true, note: uses.length ? `${label} is also used by ${extraUsesText(uses)}. One press will do both there.` : '' };
}

const unbindable = (key: string, binding: KeyBinding): BindingDecision | undefined =>
  UNBINDABLE.has(key) ? { save: false, note: `${binding.label} can't be used for controls.` } : undefined;

export function keyAssignMessage(action: RebindableAction, binding: KeyBinding, key: string): BindingDecision {
  const blocked = unbindable(key, binding);
  if (blocked) return blocked;
  const clash = keyClash(action, binding.code);
  if (clash) return { save: false, note: `${binding.label} is already used for ${ACTION_NAMES[clash]}. Pick another key, or change that one first.` };
  const uses = extraKeyUses(binding.code, isSharedAction(action) ? GAME_EXTRAS : chosenExtras('ownKeys'));
  if (uses.length) return { save: true, note: `${binding.label} is also used by ${extraUsesText(uses)}. One press will do both there.` };
  if (!isSharedAction(action)) return { save: true, note: '' };
  const seatUse = seatKeyUse(binding.code);
  return { save: true, note: seatUse ? `${seatUseName(seatUse)} uses ${binding.label} in two-player modes, so ${ACTION_NAMES[action]} stays on ${DEFAULT_KEY_LABELS[action]} there.` : '' };
}

export function seatKeyAssignMessage(seat: Seat, action: SeatAction, binding: KeyBinding, key: string): BindingDecision {
  const blocked = unbindable(key, binding);
  if (blocked) return blocked;
  const clash = seatKeyClash(seat, action, binding.code);
  return {
    save: !clash,
    note: clash ? `${binding.label} is already used for ${seatUseName(clash)}. Pick another key, or change that one first.` : '',
  };
}

/**
 * Whether one of a game's own controls can take a key or button (`label`) that `uses` finds on
 * others: not one that another control of that game has, nor Pause's or Mute's. The other shared
 * actions only get a note, since no game uses them all (Stack has no use for Up but its own Rotate).
 */
function ownAssignMessage(extras: GameExtras, name: string, label: string, what: string, ownUse: (control: GameExtras['controls'][string]) => boolean, sharedUse: (action: RebindableAction) => boolean): BindingDecision {
  const taken = Object.entries(ownControls(extras.slug, extras.controls)).find(([other, control]) => other !== name && ownUse(control))?.[1].label;
  const action = REBINDABLE.find(sharedUse);
  const blocker = taken ?? (action && isSharedAction(action) ? ACTION_NAMES[action] : undefined);
  if (blocker) return { save: false, note: `${label} is already used for ${blocker}. Pick another ${what}, or change that one first.` };
  return { save: true, note: action ? `${label} is also ${ACTION_NAMES[action]}. One press will do both if ${extras.game} uses that too.` : '' };
}

export function ownKeyAssignMessage(extras: GameExtras, name: string, binding: KeyBinding, key: string): BindingDecision {
  return (
    unbindable(key, binding) ??
    ownAssignMessage(extras, name, binding.label, 'key', (control) => (control.keys ?? []).some((k) => keyCodeOf(k) === binding.code), (action) => keyCodesFor(action).includes(binding.code))
  );
}

export function ownButtonAssignMessage(extras: GameExtras, name: string, button: number): BindingDecision {
  return ownAssignMessage(extras, name, padButtonLabel(button), 'button', (control) => (control.buttons ?? []).includes(button), (action) => padButtonFor(action) === button);
}

/** The control of the same game, if any, that stops one going back to its defaults: one that has since been given one of them. */
export function ownRestoreBlocker({ slug, controls }: GameExtras, name: string, kind: 'ownKeys' | 'ownButtons'): string | undefined {
  const { ownKeys, ownButtons } = getSettings();
  const { keys = [], buttons = [] } = controls[name];
  const taken = (other: string) => {
    const key = ownKeys[slug]?.[other]?.code;
    const button = ownButtons[slug]?.[other]?.button;
    return kind === 'ownKeys' ? key !== undefined && keys.some((k) => keyCodeOf(k) === key) : button !== undefined && buttons.includes(button);
  };
  const other = Object.keys(controls).find((each) => each !== name && taken(each));
  return other && controls[other].label;
}
