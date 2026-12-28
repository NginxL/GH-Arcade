import type { UpgradeDef } from './schema';

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'hardpoint',
    label: 'Hardpoint',
    description: 'The gun cycles faster.',
    maxStacks: 4,
    weight: 3,
    apply: (mods) => {
      mods.fireIntervalMul *= 0.85;
    },
  },
  {
    id: 'bore',
    label: 'Bore',
    description: 'The drill bites harder.',
    maxStacks: 4,
    weight: 3,
    apply: (mods) => {
      mods.miningDpsMul *= 1.3;
    },
  },
  {
    id: 'plating',
    label: 'Plating',
    description: 'Thicker hull. You heal as it goes on.',
    maxStacks: 4,
    weight: 3,
    apply: (mods) => {
      mods.hullMaxAdd += 25;
      mods.pendingHullHeal += 25;
    },
  },
  {
    id: 'scoop',
    label: 'Scoop',
    description: 'Ore pulls in from farther out.',
    maxStacks: 3,
    weight: 3,
    apply: (mods) => {
      mods.magnetRadiusMul *= 1.4;
    },
  },
  {
    id: 'counterweight',
    label: 'Counterweight',
    description: 'Rocks shove you less. Ramming hits harder.',
    maxStacks: 3,
    weight: 2,
    apply: (mods) => {
      mods.rigMassMul *= 1.5;
      mods.ramDamageMul *= 1.3;
    },
  },
  {
    id: 'blowback',
    label: 'Blowback',
    description: 'Recoil hits harder, fire rate suffers.',
    maxStacks: 2,
    weight: 2,
    apply: (mods) => {
      mods.recoilMul *= 1.8;
      mods.fireIntervalMul *= 1.15;
    },
  },
  {
    id: 'governor',
    label: 'Governor',
    description: 'Tighter handling. Less drift to spend.',
    maxStacks: 2,
    weight: 2,
    apply: (mods) => {
      mods.linearDampingMul *= 1.6;
    },
  },
  {
    id: 'shear',
    label: 'Shear',
    description: 'Broken rocks spray twice as hard.',
    maxStacks: 2,
    weight: 2,
    apply: (mods) => {
      mods.fragmentImpulseMul *= 2;
    },
  },
  {
    id: 'slipstream',
    label: 'Slipstream',
    description: 'The drill still cuts while you slide.',
    maxStacks: 3,
    weight: 2,
    apply: (mods) => {
      mods.miningCutoffMul *= 1.6;
    },
  },
  {
    id: 'kinetic-feed',
    label: 'Kinetic feed',
    description: 'Ramming an enemy pays ore for its tier.',
    maxStacks: 1,
    weight: 1,
    apply: (mods) => {
      mods.kineticFeed += 1;
    },
  },
  {
    id: 'sympathetic-charge',
    label: 'Sympathetic charge',
    description: 'A dying rock shocks enemies near it.',
    maxStacks: 2,
    weight: 2,
    apply: (mods) => {
      mods.sympatheticCharge += 1;
    },
  },
  {
    id: 'overburden',
    label: 'Overburden',
    description: 'Every rock you break raises the drill a percent, forever.',
    maxStacks: 1,
    weight: 1,
    apply: (mods) => {
      mods.overburden += 1;
    },
  },
];

export function upgradeById(id: string): UpgradeDef | undefined {
  return UPGRADES.find((u) => u.id === id);
}
