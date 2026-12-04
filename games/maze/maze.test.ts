import { describe, expect, it } from 'vitest';
import { BONUS_AT, COLS, ROWS } from './config';
import { BONUS_CELL, DIRS, DOOR, find, HOUSE_EXIT, HOUSE_Y, type Layout, layoutFor, LAYOUTS, open, tile, TUNNEL_ROW, VEC, wrapX } from './maze';

/** Every cell of a maze holding the given character. */
function cells(layout: Layout, ch: string): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  layout.forEach((row, y) => [...row].forEach((c, x) => c === ch && out.push({ x, y })));
  return out;
}

/** The open cells next to a cell, tunnel wrap included. */
function exits(layout: Layout, x: number, y: number): { x: number; y: number }[] {
  return DIRS.map((d) => ({ x: wrapX(x + VEC[d].x), y: y + VEC[d].y })).filter((c) => open(layout, c.x, c.y));
}

/** Cells the runner can walk to from the start, tunnel wrap included. */
function reachable(layout: Layout): Set<string> {
  const start = find(layout, 'P');
  const seen = new Set([`${start.x},${start.y}`]);
  const queue = [start];
  while (queue.length) {
    const { x, y } = queue.pop()!;
    for (const next of exits(layout, x, y)) {
      const key = `${next.x},${next.y}`;
      if (!seen.has(key)) {
        seen.add(key);
        queue.push(next);
      }
    }
  }
  return seen;
}

describe('layouts', () => {
  it('there are at least two', () => {
    expect(LAYOUTS.length).toBeGreaterThanOrEqual(2);
  });

  it('layoutFor picks a layout by level and wraps round after the last', () => {
    expect(layoutFor(0)).toBe(LAYOUTS[0]);
    expect(layoutFor(1)).toBe(LAYOUTS[1]);
    expect(layoutFor(LAYOUTS.length)).toBe(LAYOUTS[0]);
    expect(layoutFor(LAYOUTS.length + 1)).toBe(LAYOUTS[1]);
    expect(layoutFor(-1)).toBe(LAYOUTS[LAYOUTS.length - 1]);
  });

  it('the rules read the layout they are handed, not the last one used', () => {
    // The two mazes differ somewhere; asking about one then the other, then the first again, agrees with each.
    const [a, b] = LAYOUTS;
    const differing = a.flatMap((row, y) => [...row].map((_, x) => ({ x, y }))).filter(({ x, y }) => open(a, x, y) !== open(b, x, y));
    expect(differing.length).toBeGreaterThan(0);
    const { x, y } = differing[0];
    const first = open(a, x, y);
    expect(open(b, x, y)).toBe(!first);
    expect(open(a, x, y)).toBe(first);
    expect(tile(a, x, y)).toBe(a[y][x]);
    expect(tile(b, x, y)).toBe(b[y][x]);
  });

  it('are all different', () => {
    expect(new Set(LAYOUTS.map((rows) => rows.join('\n'))).size).toBe(LAYOUTS.length);
  });

  it('share the middle block (house, door, tunnel, bonus cell) and the runner start', () => {
    const middle = (rows: readonly string[]) => rows.slice(6, 13);
    for (const rows of LAYOUTS) {
      expect(middle(rows)).toEqual(middle(LAYOUTS[0]));
      expect(rows[15][12]).toBe('P');
    }
  });
});

describe('wrapX', () => {
  it('wraps both edges', () => {
    expect(wrapX(-1)).toBe(COLS - 1);
    expect(wrapX(COLS)).toBe(0);
    expect(wrapX(5)).toBe(5);
  });
});

describe.each(LAYOUTS.map((_, i) => i))('layout %i', (index) => {
  const layout = LAYOUTS[index];

  describe('shape', () => {
    it('is ROWS rows of COLS cells', () => {
      expect(layout).toHaveLength(ROWS);
      for (const row of layout) expect(row).toHaveLength(COLS);
    });

    it('is mirrored left to right', () => {
      for (const row of layout) expect([...row].reverse().join('')).toBe(row);
    });

    it('uses only known tiles', () => {
      for (const row of layout) expect(row).toMatch(/^[#.o\-GP ]+$/);
    });

    it('is closed along the top and bottom', () => {
      expect(layout[0]).toMatch(/^#+$/);
      expect(layout[ROWS - 1]).toMatch(/^#+$/);
    });
  });

  describe('tunnel', () => {
    it('is open at both ends of the tunnel row, and only there', () => {
      expect(open(layout, 0, TUNNEL_ROW)).toBe(true);
      expect(open(layout, COLS - 1, TUNNEL_ROW)).toBe(true);
      layout.forEach((row, y) => {
        if (y !== TUNNEL_ROW) expect(row[0], `row ${y}`).toBe('#');
      });
    });

    it('treats rows outside the grid as wall', () => {
      expect(tile(layout, 3, -1)).toBe('#');
      expect(tile(layout, 3, ROWS)).toBe('#');
    });
  });

  describe('special cells', () => {
    it('the door is a door tile and is not open', () => {
      expect(tile(layout, DOOR.x, DOOR.y)).toBe('-');
      expect(open(layout, DOOR.x, DOOR.y)).toBe(false);
    });

    it('the house exit sits just above the door and is open', () => {
      expect(HOUSE_EXIT).toEqual({ x: DOOR.x, y: DOOR.y - 1 });
      expect(open(layout, HOUSE_EXIT.x, HOUSE_EXIT.y)).toBe(true);
    });

    it('the house sits under the door, wide enough for the chasers waiting in it', () => {
      for (const x of [10, 12, 14]) expect(tile(layout, x, HOUSE_Y), `column ${x}`).toBe('G');
    });

    it('the bonus cell is open and holds no dot', () => {
      expect(tile(layout, BONUS_CELL.x, BONUS_CELL.y)).toBe(' ');
    });

    it('has one runner start and four power cells', () => {
      expect(cells(layout, 'P')).toHaveLength(1);
      expect(cells(layout, 'o')).toHaveLength(4);
    });

    it('has more dots than the highest bonus threshold', () => {
      expect(cells(layout, '.').length).toBeGreaterThan(Math.max(...BONUS_AT));
    });
  });

  describe('reachability', () => {
    it('every dot and power cell can be reached from the start', () => {
      const seen = reachable(layout);
      for (const { x, y } of [...cells(layout, '.'), ...cells(layout, 'o')]) expect(seen.has(`${x},${y}`), `${x},${y}`).toBe(true);
    });

    it('the house exit and the bonus cell can be reached', () => {
      const seen = reachable(layout);
      expect(seen.has(`${HOUSE_EXIT.x},${HOUSE_EXIT.y}`)).toBe(true);
      expect(seen.has(`${BONUS_CELL.x},${BONUS_CELL.y}`)).toBe(true);
    });

    it('the house itself is sealed off from the runner', () => {
      const seen = reachable(layout);
      for (const { x, y } of cells(layout, 'G')) expect(seen.has(`${x},${y}`), `${x},${y}`).toBe(false);
    });

    it('has no dead ends, since a chaser never turns back', () => {
      for (const key of reachable(layout)) {
        const [x, y] = key.split(',').map(Number);
        expect(exits(layout, x, y).length, key).toBeGreaterThanOrEqual(2);
      }
    });
  });
});
