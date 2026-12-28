import { describe, expect, it } from 'vitest';
import { createRng, type DailyRun, dailyRng } from '../../shared/rng';
import { readCustom } from './custom';
import { DAILY_RULES, type DailyLevel, dailyScore, handling, makeLevel, readyDaily, startDaily } from './daily';
import { isSolved, tryMove } from './rules';
import { solve } from './solver';

function finish(work: Generator<void, DailyLevel>): DailyLevel {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
const levelOf = (day: string) => finish(makeLevel(dailyRng('crates', day, 'level')));
const dayAfter = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe('the daily level', () => {
  // Written down on purpose. If one of these changes, so has the level of every day, past days
  // included, and players on an old and a new page would get different ones. The solver and the
  // rules take part in it as much as daily.ts does.
  it.each([
    ['2026-11-13', 48, ['########', '#    @ #', '#$#  $$#', '#  ## .#', '# . $  #', '#..#  ##', '########']],
    ['2026-12-27', 46, ['#######', '## .  #', '#   . #', '# ##  #', '#  #  #', '#$$$$##', '#. + ##', '#######']],
    ['2027-02-28', 33, ['########', '#      #', '#.   . #', '#  ### #', '# $### #', '# $  #$#', '#   $.+#', '########']],
  ])('is always the same on %s', (day, par, map) => {
    const made = levelOf(day);
    expect(made.map).toEqual(map);
    expect(made.par).toBe(par);
  });

  it('can be solved, in par moves, and keeps to the rules, for two months of days', () => {
    const maps = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const day = dayAfter('2026-12-28', i);
      const { map, level, par, pushes, turns } = levelOf(day);
      maps.add(map.join('\n'));
      const solution = solve(level)!;
      expect(solution.moves, day).toBe(par);
      // Played move by move through the game's own rules.
      let state = level.start;
      for (const dir of solution.path) state = tryMove(level, state, dir)!.state;
      expect(isSolved(level, state), day).toBe(true);
      expect(readCustom(map.join('\n')).ok, day).toBe(true);

      const { crates, moves, pushes: pushRange, minTurns, maxMovesPerPush } = DAILY_RULES;
      expect(level.start.crates.length, day).toBeGreaterThanOrEqual(crates[0]);
      expect(level.start.crates.length, day).toBeLessThanOrEqual(crates[1]);
      expect(level.targets.length, day).toBe(level.start.crates.length);
      expect(level.start.crates.some((c) => level.targets.includes(c)), day).toBe(false);
      expect(par, day).toBeGreaterThanOrEqual(moves[0]);
      expect(par, day).toBeLessThanOrEqual(moves[1]);
      expect(pushes, day).toBeGreaterThanOrEqual(pushRange[0]);
      expect(pushes, day).toBeLessThanOrEqual(pushRange[1]);
      expect(par / pushes, day).toBeLessThanOrEqual(maxMovesPerPush);
      expect(turns, day).toBeGreaterThanOrEqual(minTurns);
      expect(handling(level, solution.path).moved, day).toBe(level.start.crates.length);
    }
    expect(maps.size).toBe(60);
  });

  it('is made in small steps, so no frame waits for all of it', () => {
    let steps = 0;
    for (const _ of makeLevel(createRng('steps'))) steps++;
    expect(steps).toBeGreaterThan(50);
  });
});

describe('making the level of a run', () => {
  const run = (day: string): DailyRun => ({ day, past: false, rng: (part) => dailyRng('crates', day, part) });

  it('gives the level once, keeps giving it when asked again, and has it ready for a restart', () => {
    const work = startDaily(run('2027-01-05'));
    expect(readyDaily('2027-01-05')).toBeNull();
    let level = work();
    expect(level).toBeNull();
    while (!level) level = work();
    expect(level.map).toEqual(levelOf('2027-01-05').map);
    expect(work()).toBe(level);
    expect(readyDaily('2027-01-05')).toBe(level);
    expect(readyDaily('2027-01-06')).toBeNull();
  });
});

describe('dailyScore', () => {
  it('is 1000 at par, less for more moves and for hints, and never under 100', () => {
    expect(dailyScore(30, 30, 0)).toBe(1000);
    expect(dailyScore(40, 30, 0)).toBe(750);
    expect(dailyScore(31, 30, 0)).toBeLessThan(1000);
    expect(dailyScore(30, 30, 1)).toBe(950);
    expect(dailyScore(40, 30, 2)).toBe(650);
    expect(dailyScore(500, 30, 0)).toBe(100);
    expect(dailyScore(30, 30, 40)).toBe(100);
  });
});
