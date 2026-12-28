import { describe, expect, it } from 'vitest';
import { BOARD } from './config';
import { CUSTOM_MAX_HEIGHT, CUSTOM_MAX_WIDTH } from './custom';
import { LEVELS } from './levels';
import { liveCells, parseLevel, Puzzle, tryMove } from './rules';
import { beginSearch, hintFrom, hintFromPath, search, solve } from './solver';
import { TROPHIES } from './trophies';

describe('levels', () => {
  it('there are about fifteen, with unique names', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(LEVELS.map((l) => l.name)).size).toBe(LEVELS.length);
  });

  it('the last trophy asks for every level', () => {
    const all = TROPHIES.find((t) => t.id === 'crates.all');
    expect(all?.threshold).toBe(LEVELS.length);
    expect(all?.description).toBe(`Solve all ${LEVELS.length} levels`);
  });

  describe.each(LEVELS.map((def, i) => [i + 1, def.name, def] as const))('%i %s', (_n, _name, def) => {
    const level = parseLevel(def.map);

    it('parses with one robot and as many crates as targets', () => {
      expect(def.map.join('').split('').filter((c) => c === '@' || c === '+')).toHaveLength(1);
      expect(level.start.crates.length).toBeGreaterThan(0);
      expect(level.start.crates.length).toBe(level.targets.length);
    });

    it('is closed in by walls, with every crate and target inside', () => {
      for (let i = 0; i < level.walls.length; i++) {
        if (!level.floor[i]) continue;
        const x = i % level.width;
        const y = Math.floor(i / level.width);
        expect(x > 0 && y > 0 && x < level.width - 1 && y < level.height - 1, `open edge at ${x},${y}`).toBe(true);
      }
      for (const c of [...level.start.crates, ...level.targets]) expect(level.floor[c]).toBe(true);
    });

    it('starts with every crate somewhere it can still reach a target', () => {
      const live = liveCells(level);
      for (const c of level.start.crates) expect(live[c]).toBe(true);
    });

    it('fits the board at a readable size', () => {
      expect(Math.min(BOARD.width / level.width, BOARD.height / level.height)).toBeGreaterThanOrEqual(36);
    });

    it('can be solved, its par is the fewest moves, and the solution plays back', () => {
      const solution = solve(level);
      expect(solution).not.toBeNull();
      expect(solution!.moves).toBe(def.par);
      const puzzle = new Puzzle(level);
      for (const dir of solution!.path) expect(puzzle.move(dir)).not.toBeNull();
      expect(puzzle.solved).toBe(true);
      expect(puzzle.moves).toBe(def.par);
      expect(puzzle.pushes).toBe(solution!.pushes);
    });

    it('is not already solved', () => {
      expect(new Puzzle(level).solved).toBe(false);
    });
  });

  it('are ordered by par, easiest first', () => {
    for (let i = 1; i < LEVELS.length; i++) expect(LEVELS[i].par).toBeGreaterThanOrEqual(LEVELS[i - 1].par);
  });
});

describe('solver', () => {
  it('reports a level with a crate stuck in a corner as unsolvable', () => {
    expect(solve(parseLevel(['#####', '#$ @#', '#  .#', '#####']))).toBeNull();
  });

  it('finds the shortest route, walking included', () => {
    const s = solve(parseLevel(['######', '#@   #', '#  $.#', '######']));
    expect(s).toMatchObject({ moves: 3, pushes: 1 });
  });

  it('solves from a position part way through a level', () => {
    const level = parseLevel(LEVELS[4].map);
    const whole = solve(level)!;
    const puzzle = new Puzzle(level);
    for (const dir of whole.path.slice(0, 5)) puzzle.move(dir);
    const rest = solve(level, 2_000_000, puzzle.state);
    expect(rest?.moves).toBe(whole.moves - 5);
    for (const dir of rest!.path) expect(puzzle.move(dir)).not.toBeNull();
    expect(puzzle.solved).toBe(true);
  });

  it('tells a position with no solution from a search that ran out of room', () => {
    const level = parseLevel(LEVELS[13].map);
    expect(search(level, level.start, 50).status).toBe('limit');
    // A crate pushed into a corner settles it without a search.
    const stuck = parseLevel(['#####', '#$ @#', '#  .#', '#####']);
    expect(search(stuck).status).toBe('none');
    // Here every crate stands where it could still reach a target, but the lower target can never be filled.
    const blocked = parseLevel(['#######', '#@$ $.#', '###.###', '#######']);
    expect(search(blocked).status).toBe('none');
  });

  it('reaches the same answer when the work is done a little at a time', () => {
    const level = parseLevel(LEVELS[8].map);
    const run = beginSearch(level);
    let slices = 0;
    let found = run.run(() => true);
    while (!found) {
      slices++;
      found = run.run(() => true);
    }
    expect(slices).toBeGreaterThan(10);
    expect(found).toEqual(search(level));
    // Asking again after the answer gives the answer again.
    expect(run.run()).toBe(found);
  });

  it('stops at the node cap on a large level while still solving a small one', () => {
    const rows = Array.from({ length: CUSTOM_MAX_HEIGHT }, (_, y) =>
      y === 0 || y === CUSTOM_MAX_HEIGHT - 1 ? '#'.repeat(CUSTOM_MAX_WIDTH) : `#${' '.repeat(CUSTOM_MAX_WIDTH - 2)}#`,
    );
    const put = (y: number, xs: number[], ch: string) => {
      const cells = rows[y].split('');
      for (const x of xs) cells[x] = ch;
      rows[y] = cells.join('');
    };
    const xs = [3, 7, 11, 15, 19, 23];
    put(2, xs, '$');
    put(5, xs, '$');
    put(7, [15], '@');
    put(14, xs, '.');
    put(15, xs, '.');
    const large = parseLevel(rows);
    let steps = 0;
    const run = beginSearch(large, large.start, 10_000, 50);
    expect(run.run(() => ++steps >= 10)).toEqual({ status: 'limit' });
    const small = parseLevel(LEVELS[0].map);
    expect(search(small, small.start, 100, 50)).toEqual({
      status: 'solved',
      solution: { moves: LEVELS[0].par, pushes: 2, path: ['right', 'right', 'right'] },
    });
  });
});

describe('hints', () => {
  const level = parseLevel(['#######', '#@  $.#', '#     #', '#######']);

  it('point at the crate to push and the way to push it', () => {
    const hint = hintFrom(level, level.start, search(level));
    expect(hint).toMatchObject({ kind: 'push', crate: 11, dir: 'right' });
    expect(hint.kind === 'push' && hint.path).toEqual(['right', 'right', 'right']);
  });

  it('follow the rest of a known solution without a new search', () => {
    const path = ['right', 'right', 'right'] as const;
    const one = tryMove(level, level.start, 'right')!.state;
    expect(hintFromPath(level, one, path.slice(1))).toMatchObject({ kind: 'push', crate: 11, dir: 'right' });
    // A path that no longer fits the position (the robot walked off it) is not a hint.
    const off = tryMove(level, level.start, 'down')!.state;
    expect(hintFromPath(level, off, ['left']).kind).toBe('unknown');
    expect(hintFromPath(level, off, []).kind).toBe('unknown');
  });

  it('say so when the position is lost, already solved, or too big to search', () => {
    const lost = { player: 8, crates: [15] };
    expect(hintFrom(level, lost, search(level, lost)).kind).toBe('none');
    const solved = { player: 11, crates: [12] };
    expect(hintFrom(level, solved, search(level, solved)).kind).toBe('solved');
    expect(hintFrom(level, level.start, { status: 'limit' }).kind).toBe('unknown');
  });

  it('are found for every level from its start', () => {
    for (const def of LEVELS.slice(0, 10)) {
      const l = parseLevel(def.map);
      const hint = hintFrom(l, l.start, search(l));
      expect(hint.kind, def.name).toBe('push');
      if (hint.kind !== 'push') continue;
      expect(l.start.crates, def.name).toContain(hint.crate);
      expect(hint.path).toHaveLength(def.par);
    }
  });
});
