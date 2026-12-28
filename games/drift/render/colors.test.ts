import { expect, it } from 'vitest';
import { ENEMY_TYPES } from '../content/enemies';
import { COLORS } from './colors';

it.each(['neon', 'colorblind'] as const)('%s tells every enemy from the others and from ore', (palette) => {
  const { enemies, ore } = COLORS[palette];
  const seen = [ore, ...ENEMY_TYPES.map((type) => enemies[type.mesh])];
  expect(new Set(seen).size).toBe(ENEMY_TYPES.length + 1);
});

it('changes what matters with the colorblind palette', () => {
  const { neon, colorblind } = COLORS;
  expect(colorblind.ore).not.toBe(neon.ore);
  expect(colorblind.warning).not.toBe(neon.warning);
  for (const { mesh } of ENEMY_TYPES) expect(colorblind.enemies[mesh]).not.toBe(neon.enemies[mesh]);
});
