import { describe, expect, it } from 'vitest';
import { ASTEROID_TIERS } from './asteroids';
import { ENEMY_TYPES } from './enemies';
import { UPGRADES } from './upgrades';

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

describe('content', () => {
  it.each([
    ['enemies', ENEMY_TYPES],
    ['asteroids', ASTEROID_TIERS],
    ['upgrades', UPGRADES],
  ])('%s have unique ids and a label', (_name, items) => {
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
    for (const item of items) {
      expect(item.id).toMatch(ID);
      expect(item.label.trim()).not.toBe('');
    }
  });

  it('gives every enemy usable numbers, and one of them from the start', () => {
    for (const type of ENEMY_TYPES) for (const value of [type.hp, type.radius, type.speedMul]) expect(value, type.id).toBeGreaterThan(0);
    expect(ENEMY_TYPES.some((type) => type.unlockAt === 0)).toBe(true);
  });

  it('breaks every rock into a smaller one or into ore', () => {
    for (const tier of ASTEROID_TIERS) {
      expect(tier.hp).toBeGreaterThan(0);
      expect(tier.spawnWeight).toBeGreaterThan(0);
      const pays = tier.fragmentsInto === null ? tier.oreDrop : tier.fragmentCount;
      expect(pays[0], tier.id).toBeGreaterThan(0);
      expect(pays[1], tier.id).toBeGreaterThanOrEqual(pays[0]);
      if (tier.fragmentsInto === null) continue;
      const next = ASTEROID_TIERS.find((other) => other.id === tier.fragmentsInto);
      expect(next?.radius, tier.id).toBeLessThan(tier.radius);
    }
  });

  it('gives every upgrade a description, a weight and a limit', () => {
    for (const upgrade of UPGRADES) {
      expect(upgrade.description.trim(), upgrade.id).not.toBe('');
      expect(upgrade.weight, upgrade.id).toBeGreaterThan(0);
      expect(Number.isInteger(upgrade.maxStacks) && upgrade.maxStacks > 0, upgrade.id).toBe(true);
    }
  });
});
