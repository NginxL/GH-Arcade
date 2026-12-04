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
  MAX_SLOPE,
  MAX_SPEED,
  MAX_VY,
  MIN_GAP,
  MIN_OBSTACLE,
  NARROW_DISTANCE,
  OBSTACLE_CHANCE_END,
  OBSTACLE_CHANCE_START,
  ORB_SPACING,
  PATH_FOLLOW,
  PLAYER_X,
  RUNWAY_NODES,
  SEGMENT,
  SPIKES_FROM,
  START_GAP,
  START_SPEED,
  WALL_FOLLOW,
} from './config';

/**
 * The Neon Glide cavern generator. No Phaser here, so it can be tested.
 *
 * The cavern is a row of nodes SEGMENT pixels apart. Each node has a centre and a half height;
 * the ceiling and floor run straight from node to node. Nodes come in chunks of CHUNK_NODES, and
 * everything in a chunk (walls, obstacles, orbs) follows from the state the chunk before it ended
 * in and the numbers `random` hands out, so the same seed always builds the same cavern. Nothing
 * depends on how the player flies or on the frame rate: difficulty is worked out from the
 * distance alone.
 *
 * Three promises hold everywhere, and the tests check them:
 *   - the tunnel is at least MIN_GAP tall and stays between CAVE_TOP and CAVE_BOTTOM;
 *   - no wall is steeper than the glider can follow at the scroll speed there (maxWallStep);
 *   - every obstacle leaves a lane at least CLEAR_LANE tall, and the orb line threads those lanes
 *     without ever asking for more climb or sink than the glider has (maxPathStep).
 */

export interface CaveNode {
  /** Centre of the tunnel. */
  c: number;
  /** Half the tunnel's height: the ceiling is at c - h, the floor at c + h. */
  h: number;
  /** How far the orb line sits from the centre here; not zero only around an obstacle. */
  off: number;
}

/** The vertical span next to an obstacle that is always free, over the obstacle's whole width. */
export interface Lane {
  top: number;
  bottom: number;
}

interface ObstacleBase {
  /** World x of the obstacle's middle. */
  x: number;
  halfW: number;
  lane: Lane;
}

/** A stalactite or stalagmite: a triangle with its base on a wall. */
export interface Spike extends ObstacleBase {
  kind: 'spike';
  leftY: number;
  rightY: number;
  tipY: number;
}

/** A block floating in the tunnel. */
export interface Block extends ObstacleBase {
  kind: 'block';
  top: number;
  bottom: number;
}

/** A bar that slides up and down between minTop and maxTop as the player flies (see gateTop). */
export interface Gate extends ObstacleBase {
  kind: 'gate';
  height: number;
  minTop: number;
  maxTop: number;
  phase: number;
}

export type Obstacle = Spike | Block | Gate;

export interface Orb {
  x: number;
  y: number;
  /** 'live' until the glider takes it or flies past it. */
  state: 'live' | 'taken' | 'missed';
}

/** What the wandering tunnel carries from one node to the next. */
export interface WalkState {
  c: number;
  h: number;
  /** Where the centre is heading. */
  target: number;
  /** How far the centre moved on the last step. */
  drift: number;
}

export interface Chunk {
  index: number;
  nodes: CaveNode[];
  obstacles: Obstacle[];
  orbs: Orb[];
  /** The state after the chunk's last node, which the next chunk starts from. */
  end: WalkState;
}

/** The height the glider starts at: the middle of the runway. */
export const START_Y = (CAVE_TOP + CAVE_BOTTOM) / 2;

/** Slots (node positions within a chunk) where an obstacle may stand. Each needs two nodes of ramp on both sides. */
export const OBSTACLE_SLOTS = [2, 7] as const;

/** The clear lane beside an obstacle is promised this far to either side of the obstacle's middle. */
export const LANE_REACH = 60;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * The scroll speed after flying `distance` pixels: steady acceleration up to MAX_SPEED, worked out
 * from the distance alone so that a Daily cavern plays the same at any frame rate.
 */
export function speedAtDistance(distance: number): number {
  return Math.min(MAX_SPEED, Math.sqrt(START_SPEED ** 2 + 2 * ACCELERATION * Math.max(0, distance)));
}

/** The tunnel height aimed for at world x: START_GAP at the start, narrowing to MIN_GAP. */
export function gapAt(x: number): number {
  return START_GAP + (MIN_GAP - START_GAP) * clamp(x / NARROW_DISTANCE, 0, 1);
}

/** The most a wall may rise or fall over one segment at world x. */
export function maxWallStep(x: number): number {
  return Math.min(MAX_SLOPE, (WALL_FOLLOW * MAX_VY) / speedAtDistance(x)) * SEGMENT;
}

/** The most the orb line may rise or fall over one segment at world x. */
export function maxPathStep(x: number): number {
  return ((PATH_FOLLOW * MAX_VY) / speedAtDistance(x)) * SEGMENT;
}

/** How likely an obstacle slot at world x is to be used. */
export function obstacleChance(x: number): number {
  if (x < SPIKES_FROM) return 0;
  const t = clamp((x - SPIKES_FROM) / (NARROW_DISTANCE - SPIKES_FROM), 0, 1);
  return OBSTACLE_CHANCE_START + (OBSTACLE_CHANCE_END - OBSTACLE_CHANCE_START) * t;
}

/** The top of a gate once the player has flown `distance` pixels. It moves with distance, not time, so it is the same for everyone. */
export function gateTop(gate: Gate, distance: number): number {
  const t = 0.5 - 0.5 * Math.cos(gate.phase + (distance / GATE_CYCLE) * Math.PI * 2);
  return gate.minTop + (gate.maxTop - gate.minTop) * t;
}

export function startState(): WalkState {
  return { c: START_Y, h: START_GAP / 2, target: START_Y, drift: 0 };
}

/** The walk's next node, at node number `i`. Runway nodes stay level. */
function stepNode(i: number, s: WalkState, random: () => number): WalkState {
  if (i < RUNWAY_NODES) return s;
  const x = i * SEGMENT;
  const maxStep = maxWallStep(x);
  // The height closes in on the height for this distance (plus a wobble), a little per node.
  const hTarget = gapAt(x) / 2 + (random() * GAP_WOBBLE) / 2;
  const dh = clamp(hTarget - s.h, -maxStep * 0.3, maxStep * 0.3);
  const h = s.h + dh;
  // A wall moves by the centre's step plus or minus the height's, so the centre gets what is left.
  const room = maxStep - Math.abs(dh);
  const want = clamp((s.target - s.c) * 0.3, -room, room);
  const drift = clamp(s.drift + clamp(want - s.drift, -maxStep * 0.4, maxStep * 0.4), -room, room);
  const lo = Math.max(CAVE_TOP + h, s.c - room);
  const hi = Math.min(CAVE_BOTTOM - h, s.c + room);
  const c = clamp(s.c + drift, lo, hi);
  return { c, h, target: s.target, drift: c - s.c };
}

/** A wall's height at `x`, between the nodes `a` (at world x `ax`) and `b` one segment on. */
function between(a: number, b: number, ax: number, x: number): number {
  return a + ((b - a) * (x - ax)) / SEGMENT;
}

/**
 * Tries to stand an obstacle at local node `k` of `nodes`, with its clear lane below (dir 1) or
 * above (dir -1). Returns null when no obstacle worth placing fits there. On success the orb line
 * offsets of the nodes around it are set so that the line ramps into the lane and back.
 */
function placeObstacle(nodes: CaveNode[], k: number, x: number, dir: 1 | -1, random: () => number): Obstacle | null {
  const n = nodes[k];
  const kinds: Obstacle['kind'][] = ['spike'];
  if (x >= BLOCKS_FROM) kinds.push('block');
  if (x >= GATES_FROM) kinds.push('gate');
  let kind = kinds[Math.floor(random() * kinds.length)];
  const halfW = kind === 'spike' ? 0 : kind === 'block' ? 18 + Math.floor(random() * 13) : 13;

  // The orb line shifts by a quarter of the obstacle's depth on each of the four segments around
  // it; it may not get steeper than the glider can follow.
  const p = maxPathStep(x + 2 * SEGMENT);
  const a1 = nodes[k - 1].c - nodes[k - 2].c;
  const a2 = n.c - nodes[k - 1].c;
  const e1 = nodes[k + 1].c - n.c;
  const e2 = nodes[k + 2].c - nodes[k + 1].c;
  const byPath = 4 * Math.min(p - dir * a1, p - dir * a2, p + dir * e1, p + dir * e2);

  // The lane's far wall, at its closest over the widest an obstacle gets plus the glider's width.
  const reach = LANE_REACH;
  const wall = (m: CaveNode): number => m.c + dir * m.h;
  const farLeft = between(wall(nodes[k - 1]), wall(n), x - SEGMENT, x - reach);
  const farRight = between(wall(n), wall(nodes[k + 1]), x, x + reach);
  const far = dir === 1 ? Math.min(farLeft, wall(n), farRight) : Math.max(farLeft, wall(n), farRight);
  // The wall the obstacle hangs from (or floats near), at the node.
  const near = n.c - dir * n.h;
  const byLane = Math.abs(far - near) - CLEAR_LANE;

  const most = Math.min(byPath, byLane, n.h);
  if (most < MIN_OBSTACLE) return null;
  const depth = MIN_OBSTACLE + (most - MIN_OBSTACLE) * (0.5 + 0.5 * random());
  // The edge of the obstacle that faces the lane.
  const edge = near + dir * depth;
  const lane: Lane = dir === 1 ? { top: edge, bottom: far } : { top: far, bottom: edge };

  nodes[k - 1].off = (dir * depth) / 4;
  n.off = (dir * depth) / 2;
  nodes[k + 1].off = (dir * depth) / 4;

  // A gate needs room to slide; without it, a block stands there instead.
  if (kind === 'gate' && depth < 64) kind = 'block';
  if (kind === 'spike') {
    const half = Math.min(38, 16 + depth * 0.22);
    const nearAt = (m: CaveNode): number => m.c - dir * m.h;
    return {
      kind,
      x,
      halfW: half,
      lane,
      leftY: between(nearAt(nodes[k - 1]), near, x - SEGMENT, x - half),
      rightY: between(near, nearAt(nodes[k + 1]), x, x + half),
      tipY: edge,
    };
  }
  const height = clamp(depth * 0.55, 24, 62);
  if (kind === 'block') {
    // Flush with the lane's edge, leaving a slot (sometimes a risky shortcut) behind it.
    return dir === 1 ? { kind, x, halfW, lane, top: edge - height, bottom: edge } : { kind, x, halfW, lane, top: edge, bottom: edge + height };
  }
  const a = dir === 1 ? near : edge;
  return { kind, x, halfW, lane, height, minTop: a, maxTop: a + depth - height, phase: random() * Math.PI * 2 };
}

/** Builds chunk number `index` from the state the chunk before it ended in. */
export function generateChunk(index: number, prev: WalkState, random: () => number): Chunk {
  const base = index * CHUNK_NODES;
  const nodes: CaveNode[] = [];
  let s = prev;
  for (let k = 0; k < CHUNK_NODES; k++) {
    const i = base + k;
    // A new place to head for twice a chunk keeps the tunnel sweeping across the whole screen.
    if (i >= RUNWAY_NODES && k % 5 === 0) {
      const span = CAVE_BOTTOM - CAVE_TOP - 2 * s.h;
      s = { ...s, target: CAVE_TOP + s.h + random() * span };
    }
    s = stepNode(i, s, random);
    nodes.push({ c: s.c, h: s.h, off: 0 });
  }

  const obstacles: Obstacle[] = [];
  for (const k of OBSTACLE_SLOTS) {
    const x = (base + k) * SEGMENT;
    const chance = obstacleChance(x);
    if (chance <= 0 || random() >= chance) continue;
    const dir = random() < 0.5 ? 1 : -1;
    const made = placeObstacle(nodes, k, x, dir, random) ?? placeObstacle(nodes, k, x, dir === 1 ? -1 : 1, random);
    if (made) obstacles.push(made);
  }

  // One row of orbs along the orb line, somewhere in the chunk.
  const orbs: Orb[] = [];
  if (random() < 0.9) {
    const from = Math.floor(random() * 4);
    const to = Math.min(CHUNK_NODES - 1, from + 2 + Math.floor(random() * 5));
    for (let x = (base + from) * SEGMENT; x <= (base + to) * SEGMENT; x += ORB_SPACING) {
      // Nothing where the glider starts, or behind it.
      if (x < PLAYER_X + 240) continue;
      const k = Math.min(CHUNK_NODES - 2, Math.floor(x / SEGMENT) - base);
      const ax = (base + k) * SEGMENT;
      const y = between(nodes[k].c + nodes[k].off, nodes[k + 1].c + nodes[k + 1].off, ax, x);
      orbs.push({ x, y, state: 'live' });
    }
  }
  return { index, nodes, obstacles, orbs, end: s };
}

/** The first `count` chunks of the cavern `random` builds, for tests and previews. */
export function generateChunks(count: number, random: () => number): Chunk[] {
  const chunks: Chunk[] = [];
  let state = startState();
  for (let i = 0; i < count; i++) {
    const chunk = generateChunk(i, state, random);
    chunks.push(chunk);
    state = chunk.end;
  }
  return chunks;
}

/**
 * The stretch of cavern around the player: built ahead with extendTo, dropped behind with
 * trimBefore, and asked for wall heights in between. World x 0 is the first node.
 */
export class Cave {
  /** Obstacles and orbs in the stretch, in order of x. */
  readonly obstacles: Obstacle[] = [];
  readonly orbs: Orb[] = [];
  private readonly nodes: CaveNode[] = [];
  /** Node number of nodes[0]. */
  private first = 0;
  private nextChunk = 0;
  private state = startState();

  constructor(private readonly random: () => number) {
    this.extendTo(0);
  }

  /** World x of the last node built. */
  get builtTo(): number {
    return (this.first + this.nodes.length - 1) * SEGMENT;
  }

  /** Builds chunks until the cavern reaches past world x. */
  extendTo(x: number): void {
    while (this.nodes.length === 0 || this.builtTo <= x) {
      const chunk = generateChunk(this.nextChunk++, this.state, this.random);
      this.state = chunk.end;
      for (const n of chunk.nodes) this.nodes.push(n);
      for (const o of chunk.obstacles) this.obstacles.push(o);
      for (const o of chunk.orbs) this.orbs.push(o);
    }
  }

  /** Forgets whole chunks, obstacles and orbs that lie entirely before world x. */
  trimBefore(x: number): void {
    while (this.nodes.length > CHUNK_NODES * 2 && (this.first + CHUNK_NODES) * SEGMENT < x) {
      this.nodes.splice(0, CHUNK_NODES);
      this.first += CHUNK_NODES;
    }
    while (this.obstacles.length > 0 && this.obstacles[0].x + SEGMENT < x) this.obstacles.shift();
    while (this.orbs.length > 0 && this.orbs[0].x + SEGMENT < x) this.orbs.shift();
  }

  /** The node with number `i`, or the nearest one still held. */
  nodeAt(i: number): CaveNode {
    return this.nodes[clamp(i - this.first, 0, this.nodes.length - 1)];
  }

  ceilingAt(x: number): number {
    const i = Math.floor(x / SEGMENT);
    const a = this.nodeAt(i);
    const b = this.nodeAt(i + 1);
    return between(a.c - a.h, b.c - b.h, i * SEGMENT, x);
  }

  floorAt(x: number): number {
    const i = Math.floor(x / SEGMENT);
    const a = this.nodeAt(i);
    const b = this.nodeAt(i + 1);
    return between(a.c + a.h, b.c + b.h, i * SEGMENT, x);
  }

  /** The orb line: the tunnel's centre, bent through the clear lane beside each obstacle. */
  pathAt(x: number): number {
    const i = Math.floor(x / SEGMENT);
    const a = this.nodeAt(i);
    const b = this.nodeAt(i + 1);
    return between(a.c + a.off, b.c + b.off, i * SEGMENT, x);
  }
}
