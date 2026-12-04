import { describe, expect, it } from 'vitest';
import { TROPHIES } from '../../shared/achievements';
import { BALL_R } from './config';
import { type Circle, type Point, type Segment, type Table, tableFor, TABLES } from './table';

const same = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;
const key = (s: Segment) => [s.a.x, s.a.y, s.b.x, s.b.y].join(',');
const centre = (t: Table) => (t.leftWallX + t.laneInner) / 2;

describe('pinball tables', () => {
  it('offers at least two tables, each with its own id and menu label', () => {
    expect(TABLES.length).toBeGreaterThanOrEqual(2);
    expect(new Set(TABLES.map((t) => t.id)).size).toBe(TABLES.length);
    expect(new Set(TABLES.map((t) => t.label)).size).toBe(TABLES.length);
    for (const t of TABLES) expect(t.label).toMatch(/^[A-Z0-9 ]+$/);
  });

  it('finds a table by its id and falls back to the first', () => {
    for (const t of TABLES) expect(tableFor(t.id)).toBe(t);
    for (const unknown of [undefined, null, 'nowhere', 7, {}]) expect(tableFor(unknown)).toBe(TABLES[0]);
  });

  it('no two tables share a layout', () => {
    const layout = (t: Table) => JSON.stringify([t.walls, t.slings, t.bumpers, t.posts, t.lanes, t.targets, t.standups]);
    expect(new Set(TABLES.map(layout)).size).toBe(TABLES.length);
  });

  it('every table has the same number of each scoring part, so one best score is fair to all', () => {
    const parts = (t: Table) => [t.slings.length, t.bumpers.length, t.lanes.length, t.targets.length, t.standups.length];
    for (const t of TABLES) expect(parts(t), t.id).toEqual(parts(TABLES[0]));
  });
});

describe.each(TABLES.map((t) => [t.id, t] as const))('pinball table %s', (_id, table) => {
  const segments: [string, Segment[]][] = [
    ['walls', table.walls],
    ['slings', table.slings],
    ['targets', table.targets],
    ['standups', table.standups],
  ];
  const circles: [string, Circle[]][] = [
    ['bumpers', table.bumpers],
    ['posts', table.posts],
    ['lanes', table.lanes],
  ];

  describe('data', () => {
    it.each(segments)('%s has finite coordinates and no zero-length segment', (_name, list) => {
      expect(list.length).toBeGreaterThan(0);
      for (const s of list) {
        for (const v of [s.a.x, s.a.y, s.b.x, s.b.y]) expect(Number.isFinite(v)).toBe(true);
        expect(same(s.a, s.b)).toBe(false);
      }
    });

    it.each(circles)('%s has finite coordinates and a positive radius', (_name, list) => {
      expect(list.length).toBeGreaterThan(0);
      for (const c of list) {
        for (const v of [c.x, c.y, c.r]) expect(Number.isFinite(v)).toBe(true);
        expect(c.r).toBeGreaterThan(0);
      }
    });

    it('the plunger and lane constants are finite and the lane lies right of its divider', () => {
      for (const v of [table.laneX, table.laneInner, table.plungerY, table.leftWallX]) expect(Number.isFinite(v)).toBe(true);
      expect(table.laneX).toBeGreaterThan(table.laneInner);
      expect(table.laneInner).toBeGreaterThan(table.leftWallX);
    });

    it('no wall, slingshot or target is listed twice', () => {
      const all = [...table.walls, ...table.slings, ...table.targets, ...table.standups].map(key);
      expect(new Set(all).size).toBe(all.length);
    });
  });

  describe('outline', () => {
    // The walls start with the left wall, then the arch, then the outer wall of the launch lane.
    const leftWall = table.walls[0];
    const archStart = 1;
    const archEnd = table.walls.findIndex((s, i) => i > archStart && s.a.x === s.b.x);
    const arch = table.walls.slice(archStart, archEnd);
    const rightWall = table.walls[archEnd];

    it('the left wall stands on the left edge of the playfield', () => {
      expect(leftWall.a.x).toBe(table.leftWallX);
      expect(leftWall.b.x).toBe(table.leftWallX);
    });

    it('the arch is a chain of segments that share endpoints', () => {
      expect(arch.length).toBeGreaterThan(4);
      for (let i = 1; i < arch.length; i++) expect(same(arch[i - 1].b, arch[i].a), `arch segment ${i}`).toBe(true);
    });

    it('the arch joins the side walls without a gap', () => {
      expect(same(leftWall.b, arch[0].a)).toBe(true);
      expect(same(arch[arch.length - 1].b, rightWall.a)).toBe(true);
    });

    it('the arch rises above the points where it meets the walls', () => {
      const top = Math.min(...arch.map((s) => s.b.y));
      expect(top).toBeLessThan(leftWall.b.y);
      expect(top).toBeLessThan(rightWall.a.y);
    });

    it('the arch covers the launch lane, whose outer wall and divider reach below the plunger', () => {
      expect(rightWall.a.x).toBeGreaterThan(table.laneX);
      expect(Math.max(rightWall.a.y, rightWall.b.y)).toBeGreaterThan(table.plungerY);
      const divider = table.walls.find((s) => s.a.x === table.laneInner && s.b.x === table.laneInner);
      expect(divider).toBeDefined();
      expect(Math.max(divider!.a.y, divider!.b.y)).toBeGreaterThan(table.plungerY);
      // The lane opens into the playfield below the arch's right shoulder.
      expect(Math.min(divider!.a.y, divider!.b.y)).toBeGreaterThan(rightWall.a.y);
    });
  });

  describe('features', () => {
    it('flipper pivots mirror each other across the playfield centre', () => {
      const [left, right] = table.flipperPivots;
      expect(table.flipperPivots).toHaveLength(2);
      expect(left.y).toBe(right.y);
      expect(left.x).toBeLessThan(right.x);
      expect((left.x + right.x) / 2).toBe(centre(table));
    });

    it('slingshots mirror each other', () => {
      const xs = table.slings
        .flatMap((s) => [s.a.x, s.b.x])
        .map((x) => Math.abs(x - centre(table)))
        .sort((a, b) => a - b);
      expect(xs[0]).toBe(xs[1]);
      expect(xs[2]).toBe(xs[3]);
    });

    it('has the three top lanes the Lane Lighter trophy describes', () => {
      const trophy = TROPHIES.find((t) => t.id === 'pinball.lanes')!;
      expect(trophy.description).toMatch(/three/i);
      expect(table.lanes).toHaveLength(3);
      // "Top" lanes: above every bumper.
      const highestBumper = Math.min(...table.bumpers.map((b) => b.y - b.r));
      for (const lane of table.lanes) expect(lane.y + lane.r).toBeLessThan(highestBumper);
    });

    it('has a drop-target bank on the left wall and standups on the right', () => {
      expect(table.targets.length).toBeGreaterThanOrEqual(2);
      for (const t of table.targets) expect(t.a.x).toBeLessThan(centre(table));
      for (const s of table.standups) expect(s.a.x).toBeGreaterThan(centre(table));
    });

    it('keeps bumpers, posts and lanes inside the playfield', () => {
      for (const c of [...table.bumpers, ...table.posts, ...table.lanes]) {
        expect(c.x - c.r).toBeGreaterThan(table.leftWallX);
        expect(c.x + c.r).toBeLessThan(table.laneInner);
      }
    });

    it('leaves the ball room to pass between any two bumpers or posts', () => {
      // A gap narrower than the ball would wedge it.
      const solid = [...table.bumpers, ...table.posts];
      for (let i = 0; i < solid.length; i++) {
        for (let j = i + 1; j < solid.length; j++) {
          const gap = Math.hypot(solid[i].x - solid[j].x, solid[i].y - solid[j].y) - solid[i].r - solid[j].r;
          expect(gap, `${i} and ${j}`).toBeGreaterThan(BALL_R * 2);
        }
      }
    });
  });
});
