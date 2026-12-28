import { describe, expect, it } from 'vitest';
import { GAMES } from '../games/registry';
import { extraButtonUses, extraKeyUses, extraUsesText, GAME_EXTRAS, type GameExtras, keyCodeOf, keyNames } from './extra-controls';
import { resetSettings, updateSettings } from './settings';

const EXTRAS: GameExtras[] = [
  { slug: 'pinball', game: 'Neon Pinball', controls: { flipL: { label: 'Left flipper', keys: ['Z'], buttons: [4, 6] } } },
  { slug: 'stack', game: 'Neon Stack', controls: { hold: { label: 'Hold', keys: ['C', 'SHIFT'], buttons: [3, 4, 5] }, drop: { label: 'Hard drop', keys: ['SPACE'], buttons: [12] } } },
];

describe('keyCodeOf', () => {
  it('reads numbers, letters, digits and named keys', () => {
    expect(keyCodeOf(191)).toBe(191);
    expect(keyCodeOf('Z')).toBe(90);
    expect(keyCodeOf('7')).toBe(55);
    expect(keyCodeOf('SHIFT')).toBe(16);
    expect(keyCodeOf('FORWARD_SLASH')).toBe(191);
    expect(keyCodeOf('NOT_A_KEY')).toBeUndefined();
  });
});

describe('extra control uses', () => {
  it('lists the game controls a key already works', () => {
    expect(extraKeyUses(67, EXTRAS)).toEqual([{ game: 'Neon Stack', control: 'Hold' }]);
    expect(extraKeyUses(90, EXTRAS)).toEqual([{ game: 'Neon Pinball', control: 'Left flipper' }]);
    expect(extraKeyUses(75, EXTRAS)).toEqual([]);
  });

  it('lists the game controls a gamepad button already works', () => {
    expect(extraButtonUses(4, EXTRAS)).toEqual([
      { game: 'Neon Pinball', control: 'Left flipper' },
      { game: 'Neon Stack', control: 'Hold' },
    ]);
    expect(extraButtonUses(9, EXTRAS)).toEqual([]);
  });

  it('goes by the keys and buttons the player has chosen', () => {
    updateSettings({ ownKeys: { stack: { hold: { code: 75, label: 'K' } } }, ownButtons: { stack: { hold: { button: 11 } } } });
    expect(extraKeyUses(67, EXTRAS)).toEqual([]);
    expect(extraKeyUses(75, EXTRAS)).toEqual([{ game: 'Neon Stack', control: 'Hold' }]);
    expect(extraButtonUses(4, EXTRAS)).toEqual([{ game: 'Neon Pinball', control: 'Left flipper' }]);
    resetSettings();
  });

  it('names default keys as the settings do', () => {
    expect(keyNames(['UP', 'X', 'SHIFT', 'FORWARD_SLASH', 'BACKSPACE'])).toBe('↑ / X / Shift / / / Backspace');
  });

  it('words the list for a note', () => {
    expect(extraUsesText([])).toBe('');
    expect(extraUsesText(extraButtonUses(12, EXTRAS))).toBe('Neon Stack (Hard drop)');
    expect(extraUsesText(extraButtonUses(4, EXTRAS))).toBe('Neon Pinball (Left flipper) and Neon Stack (Hold)');
  });
});

describe('the extras of the games', () => {
  it('are collected from every game that has a controls.ts, under the title of the game', () => {
    // One entry per games/<slug>/controls.ts, in folder order, so a new game needs no edit here.
    const slugs = Object.keys(import.meta.glob(['../games/*/controls.ts', '!../games/_*/**']))
      .map((path) => path.split('/')[2])
      .sort((a, b) => a.localeCompare(b));
    expect(slugs).toEqual(expect.arrayContaining(['pinball', 'stack']));
    expect(GAME_EXTRAS.map((g) => g.game)).toEqual(slugs.map((slug) => GAMES.find((g) => g.slug === slug)?.title));
  });

  it('only name keys the hub can match against a pressed key', () => {
    for (const { game, controls } of GAME_EXTRAS) {
      for (const [name, control] of Object.entries(controls)) {
        for (const key of control.keys ?? []) expect(keyCodeOf(key), `${game} ${name}: ${key}`).toBeTypeOf('number');
        expect(control.label, `${game} ${name}`).not.toBe('');
      }
    }
  });

  it('flag the cases from the report: Pause on LB or Y, Mute on C', () => {
    // LB (4) flips in Pinball and holds in Stack; Y (3) restarts in Crates, flags in Mines and holds in Stack; C holds in Stack.
    // Checked with arrayContaining, so a later game that also uses one of these does not fail the test.
    expect(extraButtonUses(4).map((u) => u.game)).toEqual(expect.arrayContaining(['Neon Pinball', 'Neon Stack']));
    expect(extraButtonUses(3)).toEqual(
      expect.arrayContaining([
        { game: 'Neon Crates', control: 'Restart level' },
        { game: 'Neon Mines', control: 'Flag' },
        { game: 'Neon Stack', control: 'Hold' },
      ]),
    );
    expect(extraKeyUses(67)).toContainEqual({ game: 'Neon Stack', control: 'Hold' });
    // Start and M are nobody's extra.
    expect(extraButtonUses(9)).toEqual([]);
    expect(extraKeyUses(77)).toEqual([]);
  });
});
