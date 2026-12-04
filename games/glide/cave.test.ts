import { describe, expect, it } from 'vitest';
import {
  Cave,
  type Chunk,
  type CaveNode,
  gapAt,
  gateTop,
  generateChunk,
  generateChunks,
  maxPathStep,
  maxWallStep,
  OBSTACLE_SLOTS,
  obstacleChance,
  speedAtDistance,
  START_Y,
  startState,
} from './cave';
import {
  ACCELERATION,
  BLOCKS_FROM,
  CAVE_BOTTOM,
  CAVE_TOP,
  CHUNK_NODES,
  CLEAR_LANE,
  GAP_WOBBLE,
  GATE_CYCLE,
  GATES_FROM,
  GLIDER_RADIUS,
  MAX_SLOPE,
  MAX_SPEED,
  MAX_VY,
  MIN_GAP,
  MIN_OBSTACLE,
  NARROW_DISTANCE,
  ORB_SPACING,
  PLAYER_X,
  RUNWAY_NODES,
  SEGMENT,
  SPIKES_FROM,
  START_GAP,
  START_SPEED,
} from './config';
import { hitsAnyObstacle, hitsObstacle, hitsTunnel, orbOutcome, stepGlider } from './rules';
import { createRng, dailyRng } from '../../shared/rng';

const SEEDS = ['a', 'b', 'c', 'neon', 'glide', 1, 2, 3, 99, 2026, '2026-12-03', 'deep'] as const;
/** 120 chunks is 96,000 pixels: well past the point where the tunnel is at its narrowest and fastest. */
const CHUNKS = 120;
const EPS = 1e-6;

const build = (seed: number | string, count = CHUNKS): Chunk[] => generateChunks(count, createRng(seed).next);
const allNodes = (chunks: Chunk[]): CaveNode[] => chunks.flatMap((c) => c.nodes);

describe('glide speed and difficulty curves', () => {
  it('starts at START_SPEED, climbs steadily and stops at MAX_SPEED', () => {
    expect(speedAtDistance(0)).toBe(START_SPEED);
    expect(speedAtDistance(-50)).toBe(START_SPEED);
    let last = START_SPEED;
    for (let d = 0; d <= 60000; d += 500) {
      const s = speedAtDistance(d);
      expect(s).toBeGreaterThanOrEqual(last);
      expect(s).toBeLessThanOrEqual(MAX_SPEED);
      last = s;
    }
    const capAt = (MAX_SPEED ** 2 - START_SPEED ** 2) / (2 * ACCELERATION);
    expect(speedAtDistance(capAt + 1)).toBe(MAX_SPEED);
    expect(speedAtDistance(capAt - 2000)).toBeLessThan(MAX_SPEED);
  });

  it('narrows the tunnel from START_GAP to MIN_GAP and no further', () => {
    expect(gapAt(0)).toBe(START_GAP);
    expect(gapAt(NARROW_DISTANCE / 2)).toBeCloseTo((START_GAP + MIN_GAP) / 2);
    expect(gapAt(NARROW_DISTANCE)).toBe(MIN_GAP);
    expect(gapAt(NARROW_DISTANCE * 5)).toBe(MIN_GAP);
  });

  it('never lets a wall ask for more vertical speed than the glider has', () => {
    for (let x = 0; x <= 80000; x += 400) {
      const slope = maxWallStep(x) / SEGMENT;
      expect(slope).toBeLessThanOrEqual(MAX_SLOPE);
      expect(slope * speedAtDistance(x)).toBeLessThan(MAX_VY * 0.5);
      expect(maxPathStep(x)).toBeGreaterThan(maxWallStep(x));
      expect((maxPathStep(x) / SEGMENT) * speedAtDistance(x)).toBeLessThan(MAX_VY);
    }
  });

  it('brings obstacles in after a clear opening stretch and makes them more common', () => {
    expect(obstacleChance(0)).toBe(0);
    expect(obstacleChance(SPIKES_FROM - 1)).toBe(0);
    expect(obstacleChance(SPIKES_FROM)).toBeGreaterThan(0);
    expect(obstacleChance(NARROW_DISTANCE)).toBeGreaterThan(obstacleChance(SPIKES_FROM));
    expect(obstacleChance(NARROW_DISTANCE * 3)).toBeLessThanOrEqual(1);
  });
});

describe('glide cave generator', () => {
  it('builds the same cavern from the same seed', () => {
    expect(build('same', 40)).toEqual(build('same', 40));
    expect(build(7, 40)).toEqual(build(7, 40));
  });

  it('builds different caverns from different seeds', () => {
    expect(allNodes(build('one', 10))).not.toEqual(allNodes(build('two', 10)));
  });

  it('gives every player the same Daily cavern for a day, and another one the next day', () => {
    const day = (d: string): Chunk[] => generateChunks(30, dailyRng('glide', d, 'cave').next);
    expect(day('2026-12-03')).toEqual(day('2026-12-03'));
    expect(allNodes(day('2026-12-03'))).not.toEqual(allNodes(day('2026-12-04')));
  });

  it('builds a chunk from nothing but the state before it and the random numbers', () => {
    const chunks = build('chain', 6);
    const rng = createRng('chain');
    let state = startState();
    for (const chunk of chunks) {
      const again = generateChunk(chunk.index, state, rng.next);
      expect(again).toEqual(chunk);
      state = again.end;
    }
  });

  it('opens with a level, wide runway and nothing in the way', () => {
    const chunks = build('runway', 3);
    const nodes = allNodes(chunks);
    for (let i = 0; i < RUNWAY_NODES; i++) {
      expect(nodes[i]).toEqual({ c: START_Y, h: START_GAP / 2, off: 0 });
    }
    for (const chunk of chunks) {
      for (const o of chunk.obstacles) expect(o.x).toBeGreaterThanOrEqual(SPIKES_FROM);
      for (const orb of chunk.orbs) expect(orb.x).toBeGreaterThan(PLAYER_X + 200);
    }
  });

  it.each(SEEDS)('seed %s: the tunnel stays on screen and at least MIN_GAP tall', (seed) => {
    for (const n of allNodes(build(seed))) {
      expect(n.h * 2).toBeGreaterThanOrEqual(MIN_GAP - EPS);
      expect(n.h * 2).toBeLessThanOrEqual(START_GAP + GAP_WOBBLE + EPS);
      expect(n.c - n.h).toBeGreaterThanOrEqual(CAVE_TOP - EPS);
      expect(n.c + n.h).toBeLessThanOrEqual(CAVE_BOTTOM + EPS);
    }
  });

  it.each(SEEDS)('seed %s: the tunnel ends up near its narrowest', (seed) => {
    const nodes = allNodes(build(seed));
    const late = nodes.slice(-200);
    const widest = Math.max(...late.map((n) => n.h * 2));
    expect(widest).toBeLessThan(MIN_GAP + 60);
  });

  it.each(SEEDS)('seed %s: no wall is steeper than the limit for its distance', (seed) => {
    const nodes = allNodes(build(seed));
    for (let i = 1; i < nodes.length; i++) {
      const limit = maxWallStep(i * SEGMENT) + EPS;
      const a = nodes[i - 1];
      const b = nodes[i];
      expect(Math.abs(b.c - b.h - (a.c - a.h)), `ceiling at node ${i}`).toBeLessThanOrEqual(limit);
      expect(Math.abs(b.c + b.h - (a.c + a.h)), `floor at node ${i}`).toBeLessThanOrEqual(limit);
      expect(Math.abs(b.c - a.c), `centre at node ${i}`).toBeLessThanOrEqual(limit);
    }
  });

  it.each(SEEDS)('seed %s: the orb line stays flyable and inside the tunnel', (seed) => {
    const nodes = allNodes(build(seed));
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1];
      const b = nodes[i];
      const step = Math.abs(b.c + b.off - (a.c + a.off));
      expect(step, `orb line at node ${i}`).toBeLessThanOrEqual(maxPathStep(i * SEGMENT) + EPS);
      // Vertical speed the line asks for, against what the glider has.
      expect((step / SEGMENT) * speedAtDistance(i * SEGMENT)).toBeLessThan(MAX_VY * 0.85);
      expect(Math.abs(b.off)).toBeLessThanOrEqual(b.h - CLEAR_LANE / 2 + EPS);
    }
  });

  it.each(SEEDS)('seed %s: the tunnel wanders across the screen instead of staying level', (seed) => {
    const centres = allNodes(build(seed)).map((n) => n.c);
    expect(Math.max(...centres) - Math.min(...centres)).toBeGreaterThan(150);
  });
});

describe('glide obstacles', () => {
  const obstaclesOf = (chunks: Chunk[]) => chunks.flatMap((c) => c.obstacles);

  it('places every kind of obstacle in a long run, each after its starting distance', () => {
    const kinds = new Set<string>();
    for (const seed of SEEDS) {
      for (const o of obstaclesOf(build(seed))) {
        kinds.add(o.kind);
        expect(o.x).toBeGreaterThanOrEqual(SPIKES_FROM);
        if (o.kind === 'block') expect(o.x).toBeGreaterThanOrEqual(BLOCKS_FROM);
        if (o.kind === 'gate') expect(o.x).toBeGreaterThanOrEqual(GATES_FROM);
      }
    }
    expect([...kinds].sort()).toEqual(['block', 'gate', 'spike']);
  });

  it('stands obstacles only on the slots of a chunk, in order of x', () => {
    for (const seed of SEEDS) {
      let last = -Infinity;
      for (const o of obstaclesOf(build(seed))) {
        const node = o.x / SEGMENT;
        expect(Number.isInteger(node)).toBe(true);
        expect(OBSTACLE_SLOTS).toContain(node % CHUNK_NODES);
        expect(o.x).toBeGreaterThan(last);
        expect(o.halfW).toBeLessThanOrEqual(SEGMENT / 2);
        last = o.x;
      }
    }
  });

  it.each(SEEDS)('seed %s: every obstacle leaves a lane at least CLEAR_LANE tall', (seed) => {
    const cave = new Cave(createRng(seed).next);
    cave.extendTo(CHUNKS * CHUNK_NODES * SEGMENT);
    expect(cave.obstacles.length).toBeGreaterThan(40);
    for (const o of cave.obstacles) {
      expect(o.lane.bottom - o.lane.top, `${o.kind} at ${o.x}`).toBeGreaterThanOrEqual(CLEAR_LANE - EPS);
      // The lane is really empty: a glider anywhere in it, at any x across the obstacle and at any
      // moment of a gate's cycle, touches neither the walls nor the obstacle.
      const r = GLIDER_RADIUS;
      let wall = false;
      let self = false;
      for (let x = o.x - o.halfW - r; x <= o.x + o.halfW + r; x += 4) {
        for (let y = o.lane.top + r + 1; y <= o.lane.bottom - r - 1; y += 6) {
          wall ||= hitsTunnel(cave, x, y, r);
          for (let d = 0; d < GATE_CYCLE; d += GATE_CYCLE / 8) self ||= hitsObstacle(o, x, y, r, d);
        }
      }
      expect(wall, `wall in the lane of ${o.kind} at ${o.x}`).toBe(false);
      expect(self, `${o.kind} at ${o.x} in its own lane`).toBe(false);
    }
  });

  it.each(SEEDS)('seed %s: every obstacle is big enough to matter and really blocks its side', (seed) => {
    for (const o of obstaclesOf(build(seed))) {
      if (o.kind === 'spike') {
        const base = (o.leftY + o.rightY) / 2;
        expect(Math.abs(o.tipY - base)).toBeGreaterThan(MIN_OBSTACLE * 0.6);
        // The tip points at the lane.
        expect(o.tipY === o.lane.top || o.tipY === o.lane.bottom).toBe(true);
        expect(hitsObstacle(o, o.x, o.tipY + Math.sign(base - o.tipY) * 3, 1, 0)).toBe(true);
      } else if (o.kind === 'block') {
        expect(o.bottom - o.top).toBeGreaterThanOrEqual(24);
        expect(o.top === o.lane.bottom || o.bottom === o.lane.top).toBe(true);
        expect(hitsObstacle(o, o.x, (o.top + o.bottom) / 2, 1, 0)).toBe(true);
      } else {
        expect(o.maxTop - o.minTop).toBeGreaterThan(0);
        expect(o.height).toBeGreaterThanOrEqual(24);
        for (let d = 0; d <= GATE_CYCLE; d += GATE_CYCLE / 16) {
          const top = gateTop(o, d);
          expect(top).toBeGreaterThanOrEqual(o.minTop - EPS);
          expect(top).toBeLessThanOrEqual(o.maxTop + EPS);
          // The whole of its travel stays out of the lane.
          expect(top + o.height <= o.lane.top + EPS || top >= o.lane.bottom - EPS).toBe(true);
        }
      }
    }
  });

  it('moves a gate through its whole travel once per GATE_CYCLE of distance', () => {
    const gate = obstaclesOf(build('gates')).find((o) => o.kind === 'gate');
    expect(gate).toBeDefined();
    if (gate?.kind !== 'gate') return;
    const tops = Array.from({ length: 200 }, (_, i) => gateTop(gate, (i / 200) * GATE_CYCLE));
    expect(Math.min(...tops)).toBeCloseTo(gate.minTop, 0);
    expect(Math.max(...tops)).toBeCloseTo(gate.maxTop, 0);
    expect(gateTop(gate, 1234)).toBeCloseTo(gateTop(gate, 1234 + GATE_CYCLE));
  });
});

describe('glide orbs', () => {
  it.each(SEEDS)('seed %s: orbs sit on the orb line, clear of walls and obstacles', (seed) => {
    const cave = new Cave(createRng(seed).next);
    cave.extendTo(CHUNKS * CHUNK_NODES * SEGMENT);
    expect(cave.orbs.length).toBeGreaterThan(300);
    let last = -Infinity;
    for (const orb of cave.orbs) {
      expect(orb.state).toBe('live');
      expect(orb.x).toBeGreaterThan(last);
      expect(orb.x % ORB_SPACING).toBe(0);
      last = orb.x;
      expect(orb.y).toBeCloseTo(cave.pathAt(orb.x));
      // A glider centred on the orb is safe there.
      expect(hitsTunnel(cave, orb.x, orb.y, GLIDER_RADIUS * 2)).toBe(false);
      for (let d = 0; d < GATE_CYCLE; d += GATE_CYCLE / 8) {
        expect(hitsAnyObstacle(cave.obstacles, orb.x, orb.y, GLIDER_RADIUS * 2, d)).toBe(false);
      }
    }
  });
});

describe('glide Cave window', () => {
  it('matches the chunks it is built from', () => {
    const chunks = build('window', 12);
    const nodes = allNodes(chunks);
    const cave = new Cave(createRng('window').next);
    cave.extendTo(11 * CHUNK_NODES * SEGMENT);
    for (let i = 0; i < nodes.length - 1; i++) {
      const x = i * SEGMENT;
      expect(cave.ceilingAt(x)).toBeCloseTo(nodes[i].c - nodes[i].h);
      expect(cave.floorAt(x)).toBeCloseTo(nodes[i].c + nodes[i].h);
      expect(cave.pathAt(x)).toBeCloseTo(nodes[i].c + nodes[i].off);
      // Halfway along a segment the walls are halfway between its nodes.
      const mid = (nodes[i].c + nodes[i].h + nodes[i + 1].c + nodes[i + 1].h) / 2;
      expect(cave.floorAt(x + SEGMENT / 2)).toBeCloseTo(mid);
    }
    expect(cave.obstacles).toEqual(chunks.flatMap((c) => c.obstacles));
  });

  it('builds ahead only as far as asked', () => {
    const cave = new Cave(createRng('ahead').next);
    expect(cave.builtTo).toBe((CHUNK_NODES - 1) * SEGMENT);
    cave.extendTo(cave.builtTo - 1);
    expect(cave.builtTo).toBe((CHUNK_NODES - 1) * SEGMENT);
    cave.extendTo(5000);
    expect(cave.builtTo).toBeGreaterThan(5000);
    expect(cave.builtTo).toBeLessThanOrEqual(5000 + CHUNK_NODES * SEGMENT);
  });

  it('keeps the same walls ahead after trimming what is behind', () => {
    const whole = new Cave(createRng('trim').next);
    const trimmed = new Cave(createRng('trim').next);
    whole.extendTo(40000);
    for (let x = 0; x < 38000; x += 700) {
      trimmed.extendTo(x + 1200);
      trimmed.trimBefore(x - 300);
      for (let ahead = 0; ahead <= 1000; ahead += 130) {
        expect(trimmed.ceilingAt(x + ahead)).toBeCloseTo(whole.ceilingAt(x + ahead));
        expect(trimmed.floorAt(x + ahead)).toBeCloseTo(whole.floorAt(x + ahead));
      }
      // Nothing still on screen has been dropped, and nothing far behind is kept.
      expect(trimmed.obstacles.filter((o) => o.x >= x - 300)).toEqual(whole.obstacles.filter((o) => o.x >= x - 300 && o.x <= trimmed.builtTo));
      expect(trimmed.obstacles.every((o) => o.x >= x - 300 - SEGMENT)).toBe(true);
      expect(trimmed.orbs.every((o) => o.x >= x - 300 - SEGMENT)).toBe(true);
    }
  });
});

describe('glide autopilot', () => {
  /**
   * A simple pilot that matches the orb line's slope a moment ahead. If it can fly the cavern with the
   * real flight rules, a player can: this is the end-to-end check that the cavern is passable.
   */
  function fly(seed: number | string, distance: number, fps: number): { crashedAt: number | null; taken: number; missed: number } {
    const cave = new Cave(createRng(seed).next);
    const glider = { y: START_Y, vy: 0 };
    const dt = 1 / fps;
    let scroll = 0;
    let taken = 0;
    let missed = 0;
    while (scroll < distance) {
      const speed = speedAtDistance(scroll);
      scroll += speed * dt;
      cave.extendTo(scroll + 1200);
      cave.trimBefore(scroll - 200);
      const x = scroll + PLAYER_X;
      // Aim for the vertical speed that follows the line just ahead, plus a pull back onto it.
      const near = cave.pathAt(x + speed * 0.04);
      const slope = (cave.pathAt(x + speed * 0.22) - near) / 0.18;
      const wanted = slope + (near - glider.y) * 7;
      stepGlider(glider, glider.vy > wanted, dt);
      if (hitsTunnel(cave, x, glider.y, GLIDER_RADIUS) || hitsAnyObstacle(cave.obstacles, x, glider.y, GLIDER_RADIUS, scroll)) {
        return { crashedAt: scroll, taken, missed };
      }
      for (const orb of cave.orbs) {
        const outcome = orbOutcome(orb, x, glider.y);
        if (outcome === orb.state) continue;
        orb.state = outcome;
        if (outcome === 'taken') taken++;
        else missed++;
      }
    }
    return { crashedAt: null, taken, missed };
  }

  it.each(SEEDS)('seed %s: flies 80,000 pixels along the orb line without crashing', (seed) => {
    const run = fly(seed, 80000, 60);
    expect(run.crashedAt).toBeNull();
    expect(run.taken).toBeGreaterThan(200);
    // The orb line is flyable, so nearly every orb on it can be taken.
    expect(run.missed).toBeLessThanOrEqual(run.taken * 0.05);
  });

  it.each([30, 144])('survives at %i frames a second too', (fps) => {
    expect(fly('frames', 50000, fps).crashedAt).toBeNull();
  });

  it('crashes a glider that never thrusts, and one that always does', () => {
    for (const thrust of [false, true]) {
      const cave = new Cave(createRng('fall').next);
      const glider = { y: START_Y, vy: 0 };
      let crashed = false;
      for (let step = 0; step < 600 && !crashed; step++) {
        stepGlider(glider, thrust, 1 / 60);
        const x = step * 4 + PLAYER_X;
        cave.extendTo(x + 400);
        crashed = hitsTunnel(cave, x, glider.y, GLIDER_RADIUS);
      }
      expect(crashed).toBe(true);
    }
  });
});
