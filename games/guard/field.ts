import { DOME_COUNT, DOME_HIT_RADIUS, DOME_XS, GROUND_Y, TOWER_HEAD_Y, TOWER_HIT_RADIUS, TOWER_TARGET, TOWER_X } from './config';

/** The layout rules of the field: where targets are and what a landing threat hits. No Phaser here. */

export interface Point {
  x: number;
  y: number;
}

/** True for a dome index or the spire. */
export function isTarget(target: number): boolean {
  return Number.isInteger(target) && target >= 0 && target <= TOWER_TARGET;
}

/** The point a threat aimed at `target` flies to: a dome's base on the ground, or the spire's emitter. */
export function targetPoint(target: number): Point {
  if (target === TOWER_TARGET) return { x: TOWER_X, y: TOWER_HEAD_Y };
  return { x: DOME_XS[target], y: GROUND_Y };
}

/**
 * Where a threat scheduled for `target` really goes, given which domes still stand: a lost dome's
 * threats turn on the nearest standing one (the left one on a tie), so a thinned-out field is not a
 * quiet one. The spire is always a target. With no dome standing the target is left alone.
 */
export function retarget(target: number, alive: readonly boolean[]): number {
  if (target === TOWER_TARGET || alive[target]) return target;
  let best = target;
  let bestGap = Infinity;
  for (let i = 0; i < DOME_COUNT; i++) {
    if (!alive[i]) continue;
    const gap = Math.abs(DOME_XS[i] - DOME_XS[target]);
    if (gap < bestGap) {
      best = i;
      bestGap = gap;
    }
  }
  return best;
}

/** The standing dome a threat landing at `x` destroys, or -1 if it lands on open ground or rubble. */
export function domeAt(x: number, alive: readonly boolean[]): number {
  for (let i = 0; i < DOME_COUNT; i++) {
    if (alive[i] && Math.abs(DOME_XS[i] - x) <= DOME_HIT_RADIUS) return i;
  }
  return -1;
}

/** True when a threat of radius `r` at (x, y) touches the spire's emitter. */
export function hitsTower(x: number, y: number, r: number): boolean {
  const dx = x - TOWER_X;
  const dy = y - TOWER_HEAD_Y;
  const reach = TOWER_HIT_RADIUS + r;
  return dx * dx + dy * dy <= reach * reach;
}

/** The lost dome a spare rebuilds: the one nearest the middle (the left one on a tie), or -1 if none is lost. */
export function rebuildIndex(alive: readonly boolean[]): number {
  const mid = (DOME_COUNT - 1) / 2;
  let best = -1;
  for (let i = 0; i < DOME_COUNT; i++) {
    if (alive[i]) continue;
    if (best < 0 || Math.abs(i - mid) < Math.abs(best - mid)) best = i;
  }
  return best;
}

export function standing(alive: readonly boolean[]): number {
  let n = 0;
  for (const a of alive) if (a) n++;
  return n;
}
