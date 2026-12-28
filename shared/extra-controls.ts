import { GAMES } from '../games/registry';
import type { Binding } from './controls';
import { keyCodeOf, keyNames } from './default-keys';
import { gameModules } from './game-manifests';
import { ownControls } from './own-controls';

export { keyCodeOf, keyNames };

/**
 * The controls a game adds beside the shared actions (Stack's rotate and hold, Pinball's flippers).
 * Each game with extras lists them in games/<slug>/controls.ts as plain data, so the hub can tell a
 * player when a key or button they pick for Pause or Mute already does something in a game. No
 * Phaser here.
 */
export interface ExtraControl extends Binding {
  /** What the control does, as the hub names it: "Hold", "Left flipper". */
  label: string;
}

/** A game control that already uses a key or button. */
export interface ExtraUse {
  /** The game's title. */
  game: string;
  /** The control's label. */
  control: string;
}

/** One game's extras: its title and its controls by name, as the game lists them. */
export interface GameExtras {
  slug: string;
  game: string;
  controls: Record<string, ExtraControl>;
}

const perGame = import.meta.glob<{ EXTRA_CONTROLS: Record<string, ExtraControl> }>('../games/*/controls.ts', { eager: true });
const titles = new Map(GAMES.map((g) => [g.slug, g.title]));

/** Every game's extra controls, in the order of the game folders. */
export const GAME_EXTRAS: GameExtras[] = gameModules(perGame).map(({ slug, mod }) => ({ slug, game: titles.get(slug) ?? slug, controls: mod.EXTRA_CONTROLS }));

function usesOf(matches: (control: ExtraControl) => boolean, extras: GameExtras[]): ExtraUse[] {
  return extras.flatMap(({ slug, game, controls }) =>
    // With the player's own keys and buttons in place of the defaults they replaced.
    Object.values(ownControls(slug, controls))
      .filter(matches)
      .map((control) => ({ game, control: control.label })),
  );
}

/** The game controls that a key (by keyCode) already works. */
export function extraKeyUses(code: number, extras: GameExtras[] = GAME_EXTRAS): ExtraUse[] {
  return usesOf((control) => (control.keys ?? []).some((key) => keyCodeOf(key) === code), extras);
}

/** The game controls that a gamepad button already works. */
export function extraButtonUses(button: number, extras: GameExtras[] = GAME_EXTRAS): ExtraUse[] {
  return usesOf((control) => (control.buttons ?? []).includes(button), extras);
}

/** "Neon Pinball (Left flipper) and Neon Stack (Hold)", for a note on the settings screen. */
export function extraUsesText(uses: ExtraUse[]): string {
  const parts = uses.map((use) => `${use.game} (${use.control})`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? '');
}
