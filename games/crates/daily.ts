import type { DailyRun, Rng } from '../../shared/rng';
import { DAILY_HINT_COST } from './config';
import { DIRS, type Dir, type Level, levelScore, parseLevel, step } from './rules';
import { beginSearch, type Solution } from './solver';

/**
 * The daily level: made from the date alone, so everyone gets the same one without a server. No
 * Phaser here.
 *
 * It is made by playing backward. A small room is built, its targets are picked, every crate starts
 * on a target and is pulled away from it, which can only lead to positions that can be solved. The
 * most tangled position found becomes the level, and the solver the hints use then solves it from
 * the front: that is the proof, and its fewest moves are the par. A level that turns out too short,
 * too long or mostly walking is thrown away, and the next best draft gets its turn.
 *
 * Everything here is whole numbers, and the work is limited by counting positions, never by the
 * clock. A slow phone therefore makes the same level as a fast PC, only later. Any change here, in the
 * rules or in the solver that changes a level changes it for past days too; the tests pin a few.
 */

export interface DailyLevel {
  map: string[];
  level: Level;
  /** The fewest moves that solve it, as the solver proved. */
  par: number;
  /** The pushes in that solution. */
  pushes: number;
  /** How often that solution goes from pushing one crate to another, plus one. */
  turns: number;
}

/** What a level must be to become a daily. */
export const DAILY_RULES = {
  crates: [3, 4],
  moves: [22, 50],
  pushes: [10, 26],
  /** At least this many times a crate is taken up, so the crates get in each other's way. */
  minTurns: 6,
  /** At most this many moves for every push: more is a walk, not a puzzle. */
  maxMovesPerPush: 3,
} as const;

/** This many levels are drafted, and the best of them that passes is the day's. */
const DRAFTS = 4;
/** Positions looked at while pulling the crates of one room apart, */
const PULL_LIMIT = 2500;
/** and while solving what came of it. Far under what a hint may use. */
const SOLVE_LIMIT = 5000;
const SOLVE_MAX_NODES = 12_000;
/** The generator hands back control after this many positions. */
const REST_EVERY = 10;

/** Outer size of the room, walls included. */
const WIDTHS = [7, 9] as const;
const HEIGHTS = [6, 8] as const;
/** Cells of floor. No more than 32, so a cell fits in five bits (see Pulls). */
const FLOOR = [17, 30] as const;
/** Pieces of wall put into the room, as [x, y] cells. */
const PIECES: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 0]],
  [[0, 0], [1, 0]],
  [[0, 0], [0, 1]],
  [[0, 0], [1, 0], [0, 1]],
  [[0, 0], [1, 0], [1, 1]],
  [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [0, 1], [0, 2]],
];

interface Room {
  width: number;
  height: number;
  /** Grid cells of the floor, in reading order. The rest of this file counts cells by their place in this list. */
  floor: number[];
  /** The floor cell next to each one, by direction (cell * 4 + direction), or -1 for a wall. */
  next: Int8Array;
}

/** A closed room with some walls inside, or null when the dice gave one that is too small, too big or too open. */
function buildRoom(rng: Rng): Room | null {
  const width = rng.between(...WIDTHS);
  const height = rng.between(...HEIGHTS);
  const open: boolean[] = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) open.push(x > 0 && y > 0 && x < width - 1 && y < height - 1);
  for (let n = rng.between(3, 6); n > 0; n--) {
    const piece = rng.pick(PIECES);
    const px = rng.between(1, width - 2);
    const py = rng.between(1, height - 2);
    for (const [dx, dy] of piece) if (px + dx < width && py + dy < height) open[(py + dy) * width + px + dx] = false;
  }
  const grid = { width, height };
  const sides = (c: number) => DIRS.filter((d) => open[step(grid, c, d)]).length;
  // A dead end one cell wide is no use to anyone: wall it up, and whatever that turns into one.
  for (let again = true; again; ) {
    again = false;
    open.forEach((is, c) => {
      if (is && sides(c) < 2) {
        open[c] = false;
        again = true;
      }
    });
  }
  const floor = open.flatMap((is, c) => (is ? [c] : []));
  if (floor.length < FLOOR[0] || floor.length > FLOOR[1]) return null;
  // A big empty hall makes a dull level.
  for (const [w, h] of [[4, 3], [3, 4]]) {
    for (let y = 1; y + h < height; y++) {
      for (let x = 1; x + w < width; x++) {
        let all = true;
        for (let i = 0; i < w * h && all; i++) all = open[(y + Math.floor(i / w)) * width + x + (i % w)];
        if (all) return null;
      }
    }
  }
  const place = new Map(floor.map((c, i) => [c, i]));
  const next = new Int8Array(floor.length * 4);
  floor.forEach((c, i) => DIRS.forEach((d, k) => (next[i * 4 + k] = place.get(step(grid, c, d)) ?? -1)));
  const room = { width, height, floor, next };
  return walkable(room, 0, 0).size === floor.length ? room : null;
}

/** The cells the robot can walk to from `from` around the crates (a bit per cell), and the first of them, which names the area. */
function walkable(room: Room, from: number, crates: number): { cells: number; first: number; size: number } {
  const stack = [from];
  let cells = 1 << from;
  let first = from;
  let size = 1;
  while (stack.length) {
    const c = stack.pop()!;
    for (let k = 0; k < 4; k++) {
      const n = room.next[c * 4 + k];
      if (n < 0 || ((cells | crates) >>> n) & 1) continue;
      cells |= 1 << n;
      if (n < first) first = n;
      size++;
      stack.push(n);
    }
  }
  return { cells, first, size };
}

/** A position reached by pulling: the crates, the first cell of the area the robot is in, and how it came about. */
interface Pulled {
  crates: number[];
  robot: number;
  pulls: number;
  /** How often the pulls went from one crate to another, plus one. */
  turns: number;
  /** The crate pulled last. */
  last: number;
}

/** Cells as one number, a bit for each. */
const bits = (cells: readonly number[]) => cells.reduce((m, c) => m | (1 << c), 0);

/** Position to number: five bits a cell, the crates in order. */
const nameOf = (robot: number, crates: readonly number[]) => crates.reduce((n, c) => n * 32 + c, robot);

/** How good a start a position would make: many changes of crate, and not many pushes for their own sake. */
const tangle = (p: Pulled) => p.turns * 3 + Math.min(p.pulls, 16);

/** Pulls the crates away from the targets in every way there is, nearest first, and returns the most tangled position. */
function* pullApart(room: Room, targets: readonly number[]): Generator<void, Pulled | null> {
  const home = bits(targets);
  const seen = new Set<number>();
  const queue: Pulled[] = [];
  // The robot may end up on any side of the finished crates.
  room.floor.forEach((_, c) => {
    if ((home >>> c) & 1) return;
    const { first } = walkable(room, c, home);
    const name = nameOf(first, targets);
    if (seen.has(name)) return;
    seen.add(name);
    queue.push({ crates: [...targets], robot: first, pulls: 0, turns: 0, last: -1 });
  });
  let best: Pulled | null = null;
  for (let head = 0; head < queue.length && head < PULL_LIMIT; head++) {
    if (head % REST_EVERY === 0) yield;
    const at = queue[head];
    const crates = bits(at.crates);
    if (at.pulls >= DAILY_RULES.pushes[0] && (crates & home) === 0 && (!best || tangle(at) > tangle(best))) best = at;
    if (at.pulls >= DAILY_RULES.pushes[1]) continue;
    const { cells } = walkable(room, at.robot, crates);
    for (const crate of at.crates) {
      for (let k = 0; k < 4; k++) {
        // The robot stands beside the crate and steps back, and the crate follows.
        const to = room.next[crate * 4 + k];
        if (to < 0 || !((cells >>> to) & 1)) continue;
        const back = room.next[to * 4 + k];
        if (back < 0 || (crates >>> back) & 1) continue;
        const moved = at.crates.map((c) => (c === crate ? to : c)).sort((a, b) => a - b);
        const { first } = walkable(room, back, bits(moved));
        const name = nameOf(first, moved);
        if (seen.has(name)) continue;
        seen.add(name);
        queue.push({ crates: moved, robot: first, pulls: at.pulls + 1, turns: at.turns + (crate === at.last ? 0 : 1), last: to });
      }
    }
  }
  return best;
}

/** The level as text, in the notation of rules.ts. */
function draw(room: Room, targets: readonly number[], crates: readonly number[], robot: number): string[] {
  const cells = new Array<string>(room.width * room.height).fill('#');
  room.floor.forEach((c, i) => {
    const target = targets.includes(i);
    cells[c] = crates.includes(i) ? (target ? '*' : '$') : i === robot ? (target ? '+' : '@') : target ? '.' : ' ';
  });
  return Array.from({ length: room.height }, (_, y) => cells.slice(y * room.width, (y + 1) * room.width).join(''));
}

/** Plays a solution: how often it takes up a crate, and how many crates it moves at all. */
export function handling(level: Level, path: readonly Dir[]): { turns: number; moved: number } {
  let player = level.start.player;
  // Crates by where they started, so each can be told from the others.
  const at = [...level.start.crates];
  const moved = new Set<number>();
  let last = -1;
  let turns = 0;
  for (const dir of path) {
    player = step(level, player, dir);
    const crate = at.indexOf(player);
    if (crate < 0) continue;
    at[crate] = step(level, player, dir);
    moved.add(crate);
    if (crate !== last) turns++;
    last = crate;
  }
  return { turns, moved: moved.size };
}

const within = (n: number, [min, max]: readonly [number, number]) => n >= min && n <= max;

/** Whether a solved level is one to give everybody. */
function isFair(level: Level, { moves, pushes }: Solution, how: { turns: number; moved: number }): boolean {
  const { moves: moveRange, pushes: pushRange, minTurns, maxMovesPerPush } = DAILY_RULES;
  return within(moves, moveRange) && within(pushes, pushRange) && how.turns >= minTurns && how.moved === level.start.crates.length && moves <= pushes * maxMovesPerPush;
}

/** A level that has been made but not solved from the front yet. */
interface Draft {
  map: string[];
  tangle: number;
}

/** Builds a room and pulls its crates apart, or null when nothing worth solving came of it. */
function* draft(rng: Rng): Generator<void, Draft | null> {
  const room = buildRoom(rng);
  if (!room) return null;
  const spots = rng.shuffle(room.floor.map((_, i) => i));
  const targets = spots.slice(0, rng.between(...DAILY_RULES.crates)).sort((a, b) => a - b);
  const start = yield* pullApart(room, targets);
  if (!start || start.turns < DAILY_RULES.minTurns) return null;
  const { cells } = walkable(room, start.robot, bits(start.crates));
  const robot = rng.pick(room.floor.flatMap((_, i) => ((cells >>> i) & 1 ? [i] : [])));
  return { map: draw(room, targets, start.crates, robot), tangle: tangle(start) };
}

/** Solves a draft with the hints' own solver. Returns it as a level if that worked and it is a good one, or null. */
function* prove(map: string[]): Generator<void, DailyLevel | null> {
  const level = parseLevel(map);
  const search = beginSearch(level, level.start, SOLVE_LIMIT, SOLVE_MAX_NODES);
  let looked = 0;
  const rest = () => ++looked % REST_EVERY === 0;
  let result = search.run(rest);
  while (!result) {
    yield;
    result = search.run(rest);
  }
  if (result.status !== 'solved') return null;
  const { solution } = result;
  const how = handling(level, solution.path);
  return isFair(level, solution, how) ? { map, level, par: solution.moves, pushes: solution.pushes, turns: how.turns } : null;
}

/**
 * Makes the level for `rng`, a little at a time: every `next()` looks at a few positions, and the
 * last one returns the level. The dice are rolled in the same order whoever runs it.
 */
export function* makeLevel(rng: Rng): Generator<void, DailyLevel> {
  for (;;) {
    const drafts: Draft[] = [];
    while (drafts.length < DRAFTS) {
      yield;
      const made = yield* draft(rng);
      if (made) drafts.push(made);
    }
    // The most tangled first. Equal ones stay in the order they were made (sort is stable everywhere).
    drafts.sort((a, b) => b.tangle - a.tangle);
    for (const { map } of drafts) {
      const level = yield* prove(map);
      if (level) return level;
    }
  }
}

/** The last level made, so a restart does not make it again. */
let made: { day: string; level: DailyLevel } | null = null;

/** The level of `day` if it has been made already, or null. */
export function readyDaily(day: string): DailyLevel | null {
  return made?.day === day ? made.level : null;
}

/** Starts making the level of a daily run. Each call of the result works on it a little, and returns the level once it is done. */
export function startDaily(run: DailyRun): () => DailyLevel | null {
  const work = makeLevel(run.rng('level'));
  let level: DailyLevel | null = null;
  return () => {
    // Asked again after it is done, it gives the same level.
    if (level) return level;
    const { done, value } = work.next();
    if (!done) return null;
    level = value;
    made = { day: run.day, level };
    return level;
  };
}

/** Points for the day's level: 1000 at par and fewer for longer solutions, less a little for every hint, never under 100. */
export function dailyScore(moves: number, par: number, hints: number): number {
  return Math.max(100, levelScore(moves, par) - hints * DAILY_HINT_COST);
}
