import type { Binding } from './controls';
import { getSettings, padButtonLabel } from './settings';

/**
 * The player's own keys and buttons for the controls only one game has (games/<slug>/controls.ts),
 * chosen on the hub under "Game controls". A game passes its list through ownControls() before use
 * and names the keys in its help text with ownHelp(). No Phaser here.
 */

/** A game's own controls as the player has set them: a chosen key or button takes the place of that control's default ones. */
export function ownControls<Name extends string, Control extends Binding>(slug: string, controls: Record<Name, Control>): Record<Name, Control & Binding> {
  const { ownKeys, ownButtons } = getSettings();
  return Object.fromEntries(
    Object.entries<Control>(controls).map(([name, control]) => {
      const key = ownKeys[slug]?.[name];
      const button = ownButtons[slug]?.[name];
      return [name, { ...control, ...(key && { keys: [key.code] }), ...(button && { buttons: [button.button] }) }];
    }),
  ) as Record<Name, Control & Binding>;
}

/**
 * Names for a game's help text. `written` is how the help words the default key or button ("C / Shift")
 * and is returned as is until the player has chosen another. Pass the game's controls, so that only
 * their names are accepted.
 */
export function ownHelp<Name extends string>(slug: string, _controls: Record<Name, Binding>): { key: (name: Name, written: string) => string; button: (name: Name, written: string) => string } {
  return {
    key: (name, written) => getSettings().ownKeys[slug]?.[name]?.label ?? written,
    button: (name, written) => {
      const custom = getSettings().ownButtons[slug]?.[name];
      return custom ? padButtonLabel(custom.button) : written;
    },
  };
}
