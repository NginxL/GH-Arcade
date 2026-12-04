import { describe, expect, it } from 'vitest';
import type { Block, Gate, Orb, Spike } from './cave';
import { GATE_CYCLE, GRAVITY, MAX_MULTIPLIER, MAX_VY, ORB_MISS_BEHIND, ORB_POINTS, ORB_REACH, ORBS_PER_STEP, PX_PER_METRE, THRUST } from './config';
import {
  circleHitsRect,
  circleHitsTriangle,
  distanceSqToSegment,
  hitsAnyObstacle,
  hitsObstacle,
  hitsTunnel,
  metresFlown,
  missOrb,
  multiplierFor,
  newTally,
  orbOutcome,
  pointInTriangle,
  runScore,
  stepGlider,
  takeOrb,
  type Tunnel,
} from './rules';

const lane = { top: 0, bottom: 0 };

describe('glide flight', () => {
  it('sinks when the button is up and climbs when it is held', () => {
    const sinking = { y: 300, vy: 0 };
    stepGlider(sinking, false, 0.1);
    expect(sinking.vy).toBeCloseTo(GRAVITY * 0.1);
    expect(sinking.y).toBeGreaterThan(300);

    const climbing = { y: 300, vy: 0 };
    stepGlider(climbing, true, 0.1);
    expect(climbing.vy).toBeCloseTo((GRAVITY - THRUST) * 0.1);
    expect(climbing.y).toBeLessThan(300);
  });

  it('thrust beats gravity, so the glider can always climb', () => {
    expect(THRUST).toBeGreaterThan(GRAVITY);
  });

  it('accelerates smoothly instead of jumping to a speed', () => {
    const g = { y: 300, vy: 120 };
    stepGlider(g, true, 1 / 60);
    // Still sinking a moment after thrust starts: it eases the fall rather than snapping upward.
    expect(g.vy).toBeGreaterThan(0);
    expect(g.vy).toBeLessThan(120);
  });

  it('caps the vertical speed both ways', () => {
    const down = { y: 0, vy: 0 };
    const up = { y: 0, vy: 0 };
    for (let i = 0; i < 300; i++) {
      stepGlider(down, false, 1 / 60);
      stepGlider(up, true, 1 / 60);
    }
    expect(down.vy).toBe(MAX_VY);
    expect(up.vy).toBe(-MAX_VY);
  });

  it('does not move in a frame of no time', () => {
    const g = { y: 250, vy: 80 };
    stepGlider(g, true, 0);
    expect(g).toEqual({ y: 250, vy: 80 });
  });
});

describe('glide tunnel collision', () => {
  const flat: Tunnel = { ceilingAt: () => 100, floorAt: () => 300 };
  /** A floor that rises to the right, one pixel per pixel, reaching y 300 at x 0. */
  const ramp: Tunnel = { ceilingAt: () => 0, floorAt: (x) => 300 - x };

  it('is clear in the middle of the tunnel', () => {
    expect(hitsTunnel(flat, 0, 200, 8)).toBe(false);
  });

  it('hits when the circle reaches the ceiling or the floor, touching included', () => {
    expect(hitsTunnel(flat, 0, 109, 8)).toBe(false);
    expect(hitsTunnel(flat, 0, 108, 8)).toBe(true);
    expect(hitsTunnel(flat, 0, 291, 8)).toBe(false);
    expect(hitsTunnel(flat, 0, 292, 8)).toBe(true);
    expect(hitsTunnel(flat, 0, 50, 8)).toBe(true);
    expect(hitsTunnel(flat, 0, 400, 8)).toBe(true);
  });

  it('notices a slope under the leading edge before the middle reaches it', () => {
    // Under the middle (x 0) the floor is at 300, but under the front edge (x 8) it is at 292.
    expect(hitsTunnel(ramp, 0, 285, 8)).toBe(true);
    expect(hitsTunnel(ramp, 0, 283, 8)).toBe(false);
  });

  it('treats a point (radius 0) as a point', () => {
    expect(hitsTunnel(flat, 0, 101, 0)).toBe(false);
    expect(hitsTunnel(flat, 0, 100, 0)).toBe(true);
  });
});

describe('glide shape collision', () => {
  it('finds the distance from a point to a segment, ends included', () => {
    expect(distanceSqToSegment(5, 3, 0, 0, 10, 0)).toBeCloseTo(9);
    expect(distanceSqToSegment(-3, 4, 0, 0, 10, 0)).toBeCloseTo(25);
    expect(distanceSqToSegment(13, 4, 0, 0, 10, 0)).toBeCloseTo(25);
    // A segment of no length is a point.
    expect(distanceSqToSegment(3, 4, 0, 0, 0, 0)).toBeCloseTo(25);
  });

  it('hits a rectangle on its sides, corners and inside', () => {
    const rect = [10, 10, 30, 20] as const;
    expect(circleHitsRect(20, 15, 1, ...rect)).toBe(true);
    expect(circleHitsRect(20, 5, 5, ...rect)).toBe(true);
    expect(circleHitsRect(20, 4, 5, ...rect)).toBe(false);
    expect(circleHitsRect(36, 15, 5, ...rect)).toBe(false);
    // Off a corner: 3-4-5 away touches, a little further does not.
    expect(circleHitsRect(33, 24, 5, ...rect)).toBe(true);
    expect(circleHitsRect(34, 24, 5, ...rect)).toBe(false);
    // A circle diagonal to the corner is clear even though both of its extents overlap the box's.
    expect(circleHitsRect(34, 24, 5.5, ...rect)).toBe(false);
  });

  it('knows a point inside a triangle from one outside, whichever way it is wound', () => {
    expect(pointInTriangle(5, 2, 0, 0, 10, 0, 5, 10)).toBe(true);
    expect(pointInTriangle(5, 2, 10, 0, 0, 0, 5, 10)).toBe(true);
    expect(pointInTriangle(5, 0, 0, 0, 10, 0, 5, 10)).toBe(true);
    expect(pointInTriangle(0, 8, 0, 0, 10, 0, 5, 10)).toBe(false);
    expect(pointInTriangle(5, -1, 0, 0, 10, 0, 5, 10)).toBe(false);
  });

  it('hits a triangle on its edges and tip, not beside it', () => {
    // A stalactite: base along y 0 from x 0 to 20, tip at (10, 40).
    const tri = [0, 0, 20, 0, 10, 40] as const;
    expect(circleHitsTriangle(10, 10, 2, ...tri)).toBe(true);
    expect(circleHitsTriangle(10, 44, 5, ...tri)).toBe(true);
    expect(circleHitsTriangle(10, 46, 5, ...tri)).toBe(false);
    // Beside the tip: inside the triangle's bounding box, but clear of its slanted edge.
    expect(circleHitsTriangle(19, 36, 3, ...tri)).toBe(false);
    expect(circleHitsTriangle(14, 36, 3, ...tri)).toBe(true);
    expect(circleHitsTriangle(-6, 0, 5, ...tri)).toBe(false);
    expect(circleHitsTriangle(-4, 0, 5, ...tri)).toBe(true);
  });
});

describe('glide obstacle collision', () => {
  const spike: Spike = { kind: 'spike', x: 400, halfW: 20, lane, leftY: 100, rightY: 110, tipY: 180 };
  const block: Block = { kind: 'block', x: 400, halfW: 20, lane, top: 200, bottom: 240 };
  const gate: Gate = { kind: 'gate', x: 400, halfW: 12, lane, height: 30, minTop: 100, maxTop: 160, phase: 0 };

  it('hits a spike at its tip and body, and clears it below the tip', () => {
    expect(hitsObstacle(spike, 400, 150, 8, 0)).toBe(true);
    expect(hitsObstacle(spike, 400, 187, 8, 0)).toBe(true);
    expect(hitsObstacle(spike, 400, 189, 8, 0)).toBe(false);
    // Level with the tip but off to the side, the slanted edge is further away.
    expect(hitsObstacle(spike, 415, 178, 8, 0)).toBe(false);
  });

  it('hits a spike that points up from the floor too', () => {
    const up: Spike = { kind: 'spike', x: 400, halfW: 20, lane, leftY: 500, rightY: 500, tipY: 430 };
    expect(hitsObstacle(up, 400, 470, 8, 0)).toBe(true);
    expect(hitsObstacle(up, 400, 423, 8, 0)).toBe(true);
    expect(hitsObstacle(up, 400, 421, 8, 0)).toBe(false);
  });

  it('hits a block on any side and clears it above and below', () => {
    expect(hitsObstacle(block, 400, 220, 8, 0)).toBe(true);
    expect(hitsObstacle(block, 372, 220, 8, 0)).toBe(true);
    expect(hitsObstacle(block, 371, 220, 8, 0)).toBe(false);
    expect(hitsObstacle(block, 400, 191, 8, 0)).toBe(false);
    expect(hitsObstacle(block, 400, 192, 8, 0)).toBe(true);
    expect(hitsObstacle(block, 400, 249, 8, 0)).toBe(false);
  });

  it('ignores an obstacle that is not at the glider', () => {
    expect(hitsObstacle(block, 100, 220, 8, 0)).toBe(false);
    expect(hitsObstacle(spike, 700, 150, 8, 0)).toBe(false);
  });

  it('moves a gate with the distance flown', () => {
    // Phase 0: at the top of its travel at distance 0, at the bottom half a cycle later.
    expect(hitsObstacle(gate, 400, 115, 8, 0)).toBe(true);
    expect(hitsObstacle(gate, 400, 175, 8, 0)).toBe(false);
    expect(hitsObstacle(gate, 400, 115, 8, GATE_CYCLE / 2)).toBe(false);
    expect(hitsObstacle(gate, 400, 175, 8, GATE_CYCLE / 2)).toBe(true);
    expect(hitsObstacle(gate, 400, 115, 8, GATE_CYCLE)).toBe(true);
  });

  it('checks a whole list, and an empty one is clear', () => {
    expect(hitsAnyObstacle([], 400, 220, 8, 0)).toBe(false);
    expect(hitsAnyObstacle([spike, block], 400, 220, 8, 0)).toBe(true);
    expect(hitsAnyObstacle([spike, block], 400, 300, 8, 0)).toBe(false);
  });
});

describe('glide orbs', () => {
  const orb = (state: Orb['state'] = 'live'): Orb => ({ x: 500, y: 300, state });

  it('takes an orb within reach, from any side', () => {
    expect(orbOutcome(orb(), 500, 300)).toBe('taken');
    expect(orbOutcome(orb(), 500 - ORB_REACH, 300)).toBe('taken');
    expect(orbOutcome(orb(), 500, 300 + ORB_REACH)).toBe('taken');
    expect(orbOutcome(orb(), 500 + ORB_REACH, 300)).toBe('taken');
  });

  it('leaves an orb that is ahead or only just passed', () => {
    expect(orbOutcome(orb(), 300, 300)).toBe('live');
    expect(orbOutcome(orb(), 500, 300 + ORB_REACH + 1)).toBe('live');
    expect(orbOutcome(orb(), 500 + ORB_MISS_BEHIND, 400)).toBe('live');
  });

  it('counts an orb as missed once it is well behind the glider', () => {
    expect(orbOutcome(orb(), 500 + ORB_MISS_BEHIND + 1, 400)).toBe('missed');
    expect(ORB_MISS_BEHIND).toBeGreaterThan(ORB_REACH);
  });

  it('never changes an orb that is already taken or missed', () => {
    expect(orbOutcome(orb('taken'), 900, 300)).toBe('taken');
    expect(orbOutcome(orb('missed'), 500, 300)).toBe('missed');
  });
});

describe('glide scoring', () => {
  it('starts at x1 and steps up every ORBS_PER_STEP orbs in a row', () => {
    expect(multiplierFor(0)).toBe(1);
    expect(multiplierFor(ORBS_PER_STEP - 1)).toBe(1);
    expect(multiplierFor(ORBS_PER_STEP)).toBe(2);
    expect(multiplierFor(ORBS_PER_STEP * 3 + 1)).toBe(4);
    expect(multiplierFor(-4)).toBe(1);
  });

  it('caps the multiplier', () => {
    expect(multiplierFor(ORBS_PER_STEP * (MAX_MULTIPLIER - 1))).toBe(MAX_MULTIPLIER);
    expect(multiplierFor(100000)).toBe(MAX_MULTIPLIER);
  });

  it('pays each orb at the multiplier its streak has reached', () => {
    const t = newTally();
    const paid: number[] = [];
    for (let i = 0; i < ORBS_PER_STEP * 2; i++) paid.push(takeOrb(t));
    expect(paid.slice(0, ORBS_PER_STEP - 1).every((p) => p === ORB_POINTS)).toBe(true);
    expect(paid[ORBS_PER_STEP - 1]).toBe(ORB_POINTS * 2);
    expect(paid[ORBS_PER_STEP * 2 - 1]).toBe(ORB_POINTS * 3);
    expect(t.bonus).toBe(paid.reduce((a, b) => a + b, 0));
    expect(t.orbs).toBe(ORBS_PER_STEP * 2);
    expect(t.streak).toBe(ORBS_PER_STEP * 2);
    expect(t.bestMultiplier).toBe(3);
  });

  it('drops the multiplier to x1 on a miss but keeps the points and the best multiplier', () => {
    const t = newTally();
    for (let i = 0; i < ORBS_PER_STEP * 2; i++) takeOrb(t);
    const bonus = t.bonus;
    expect(missOrb(t)).toBe(true);
    expect(t.streak).toBe(0);
    expect(multiplierFor(t.streak)).toBe(1);
    expect(t.bonus).toBe(bonus);
    expect(t.orbs).toBe(ORBS_PER_STEP * 2);
    expect(t.bestMultiplier).toBe(3);
    expect(takeOrb(t)).toBe(ORB_POINTS);
  });

  it('reports no loss for a miss at x1', () => {
    const t = newTally();
    expect(missOrb(t)).toBe(false);
    takeOrb(t);
    expect(missOrb(t)).toBe(false);
    expect(t.streak).toBe(0);
  });

  it('never pays more than the cap, however long the streak', () => {
    const t = newTally();
    let most = 0;
    for (let i = 0; i < 200; i++) most = Math.max(most, takeOrb(t));
    expect(most).toBe(ORB_POINTS * MAX_MULTIPLIER);
    expect(t.bestMultiplier).toBe(MAX_MULTIPLIER);
  });

  it('counts whole metres and adds the orb points', () => {
    expect(metresFlown(0)).toBe(0);
    expect(metresFlown(PX_PER_METRE - 0.01)).toBe(0);
    expect(metresFlown(PX_PER_METRE * 12.9)).toBe(12);
    expect(metresFlown(-50)).toBe(0);
    expect(runScore(PX_PER_METRE * 100, 0)).toBe(100);
    expect(runScore(PX_PER_METRE * 100.5, 250)).toBe(350);
  });
});
