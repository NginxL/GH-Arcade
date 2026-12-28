import { UPGRADES, upgradeById } from '../content/upgrades';
import { HULL_BASE, THRESHOLD_SCALE } from './mods';
import type { GameWorld } from './world';

function eligible(ctx: GameWorld) {
  return UPGRADES.filter((u) => (ctx.run.stacks[u.id] ?? 0) < u.maxStacks);
}

/** Weighted draw without replacement, from the run's own dice for drafts. */
export function drawOffers(ctx: GameWorld, count = 3): string[] {
  const remaining = eligible(ctx);
  const picked: string[] = [];
  while (picked.length < count && remaining.length > 0) {
    let total = 0;
    for (const u of remaining) total += u.weight;
    let roll = ctx.draftDice() * total;
    let idx = remaining.length - 1;
    for (let i = 0; i < remaining.length; i++) {
      roll -= remaining[i].weight;
      if (roll <= 0) {
        idx = i;
        break;
      }
    }
    picked.push(remaining[idx].id);
    remaining.splice(idx, 1);
  }
  return picked;
}

function advanceThreshold(ctx: GameWorld): void {
  ctx.run.nextThreshold = Math.round(ctx.run.nextThreshold * THRESHOLD_SCALE);
}

/**
 * Opens a draft if the lifetime-ore threshold is met.
 * Returns true when the sim must freeze this frame.
 */
export function considerDraft(ctx: GameWorld): boolean {
  if (ctx.run.draft || ctx.run.oreLifetime < ctx.run.nextThreshold) return false;
  const offers = drawOffers(ctx);
  if (offers.length === 0) {
    advanceThreshold(ctx);
    return false;
  }
  ctx.run.draft = { offers, cursor: 0 };
  return true;
}

/** Open a draft regardless of ore. Returns the offer count. */
export function forceDraft(ctx: GameWorld): number {
  const offers = drawOffers(ctx);
  if (offers.length === 0) {
    ctx.run.draft = null;
    return 0;
  }
  ctx.run.draft = { offers, cursor: 0 };
  return offers.length;
}

export function pickDraft(ctx: GameWorld, index: number): void {
  const draft = ctx.run.draft;
  if (!draft) return;
  const id = draft.offers[index];
  if (!id) return;
  const upgrade = upgradeById(id);
  if (!upgrade) return;

  upgrade.apply(ctx.run.mods);
  ctx.run.stacks[id] = (ctx.run.stacks[id] ?? 0) + 1;
  ctx.run.hullMax = HULL_BASE + ctx.run.mods.hullMaxAdd;
  if (ctx.run.mods.pendingHullHeal !== 0) {
    ctx.run.hull = Math.min(ctx.run.hull + ctx.run.mods.pendingHullHeal, ctx.run.hullMax);
    ctx.run.mods.pendingHullHeal = 0;
  }
  ctx.run.draft = null;
  advanceThreshold(ctx);
}
