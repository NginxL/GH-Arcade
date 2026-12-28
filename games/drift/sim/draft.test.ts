import { beforeEach, describe, expect, it } from 'vitest';
import { UPGRADES } from '../content/upgrades';
import { considerDraft, pickDraft } from './draft';
import { createMods, FIRST_THRESHOLD, type RunMods, THRESHOLD_SCALE } from './mods';
import { createRun, type GameWorld } from './world';

let ctx: GameWorld;
beforeEach(() => void (ctx = createRun(1)));

/** Fits one upgrade as the draft would. */
function fit(id: string): void {
  ctx.run.draft = { offers: [id], cursor: 0 };
  pickDraft(ctx, 0);
}

/** What each upgrade changes, and which way its description says it goes. */
const EFFECTS: Record<string, Partial<Record<keyof RunMods, 'up' | 'down'>>> = {
  hardpoint: { fireIntervalMul: 'down' },
  bore: { miningDpsMul: 'up' },
  plating: { hullMaxAdd: 'up' },
  scoop: { magnetRadiusMul: 'up' },
  counterweight: { rigMassMul: 'up', ramDamageMul: 'up' },
  blowback: { recoilMul: 'up', fireIntervalMul: 'up' },
  governor: { linearDampingMul: 'up' },
  shear: { fragmentImpulseMul: 'up' },
  slipstream: { miningCutoffMul: 'up' },
  'kinetic-feed': { kineticFeed: 'up' },
  'sympathetic-charge': { sympatheticCharge: 'up' },
  overburden: { overburden: 'up' },
};

describe('fitting an upgrade', () => {
  it.each(UPGRADES.map((u) => u.id))('%s changes what its description names, and nothing else', (id) => {
    const before = createMods();
    fit(id);
    const changed = (Object.keys(before) as (keyof RunMods)[]).filter((key) => ctx.run.mods[key] !== before[key]);
    expect(Object.fromEntries(changed.map((key) => [key, ctx.run.mods[key] > before[key] ? 'up' : 'down']))).toEqual(EFFECTS[id]);
    expect(ctx.run.stacks).toEqual({ [id]: 1 });
    expect(ctx.run.draft).toBeNull();
  });

  it('plating thickens the hull and heals by as much, never past the new maximum', () => {
    ctx.run.hull = 50;
    fit('plating');
    expect(ctx.run).toMatchObject({ hull: 75, hullMax: 125 });
    ctx.run.hull = 125;
    fit('plating');
    expect(ctx.run).toMatchObject({ hull: 150, hullMax: 150 });
  });
});

describe('considerDraft', () => {
  it('opens at the threshold, which then moves up', () => {
    ctx.run.oreLifetime = FIRST_THRESHOLD - 1;
    expect(considerDraft(ctx)).toBe(false);
    ctx.run.oreLifetime = FIRST_THRESHOLD;
    expect(considerDraft(ctx)).toBe(true);
    expect(ctx.run.draft?.offers).toHaveLength(3);
    pickDraft(ctx, 1);
    expect(ctx.run.nextThreshold).toBe(Math.round(FIRST_THRESHOLD * THRESHOLD_SCALE));
    expect(considerDraft(ctx)).toBe(false);
  });
});
