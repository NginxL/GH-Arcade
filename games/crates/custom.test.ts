import { describe, expect, it } from 'vitest';
import { BOARD } from './config';
import {
  cleanCustomBests,
  CUSTOM_MAX_BESTS,
  CUSTOM_MAX_CHARS,
  CUSTOM_MAX_HEIGHT,
  CUSTOM_MAX_WIDTH,
  customId,
  readCustom,
  recordCustomSolve,
} from './custom';
import { Puzzle } from './rules';
import { solve } from './solver';

const SMALL = ['#####', '#@$.#', '#####'];
const NBSP = String.fromCharCode(160);
const text = (rows: readonly string[]) => rows.join('\n');
const reason = (input: unknown): string => {
  const read = readCustom(input);
  return read.ok ? 'accepted' : read.reason;
};

/** A closed room `width` by `height` with one crate to push onto one target. */
function room(width: number, height: number): string[] {
  const rows = Array.from({ length: height }, (_, y) => (y === 0 || y === height - 1 ? '#'.repeat(width) : `#${' '.repeat(width - 2)}#`));
  rows[1] = `#@$.${' '.repeat(width - 5)}#`;
  return rows;
}

describe('readCustom', () => {
  it('reads a level that can then be played to the end', () => {
    const read = readCustom(text(SMALL));
    expect(read).toMatchObject({ ok: true, rows: SMALL, more: false });
    if (!read.ok) return;
    const puzzle = new Puzzle(read.level);
    expect(puzzle.move('right')).not.toBeNull();
    expect(puzzle.solved).toBe(true);
  });

  it('takes every character of the notation, with - and _ as floor', () => {
    const read = readCustom('#######\n#+_$-*#\n#  $ .#\n#######');
    expect(read).toMatchObject({ ok: true, rows: ['#######', '#+ $ *#', '#  $ .#', '#######'] });
    if (read.ok) expect(solve(read.level)).not.toBeNull();
  });

  it('copes with Windows line ends, an indent, trailing spaces and non-breaking spaces', () => {
    const read = readCustom('\r\n   #####  \r\n   #@$.#\r\n   #' + NBSP.repeat(3) + '#\r\n   #####\r\n\r\n');
    expect(read).toMatchObject({ ok: true, rows: ['#####', '#@$.#', '#   #', '#####'] });
  });

  it('keeps the shape of a level whose rows start at different columns', () => {
    const rows = ['  ####', '###  #', '#@$ .#', '######'];
    expect(readCustom(text(rows.map((row) => `    ${row}`)))).toMatchObject({ ok: true, rows });
  });

  it('plays the first level of a collection and says there were more', () => {
    const collection = `; 1 Warm up\n\n${text(SMALL)}\n; 2 Next\n${text(room(7, 4))}\n`;
    expect(readCustom(collection)).toMatchObject({ ok: true, rows: SMALL, more: true });
    expect(readCustom(`; only one\n${text(SMALL)}\n; the end\n`)).toMatchObject({ ok: true, more: false });
  });

  it('turns away anything that is not text, or is empty', () => {
    expect(reason(undefined)).toBe('Paste a level as text.');
    expect(reason(['#####'])).toBe('Paste a level as text.');
    expect(reason('')).toBe('There is no level in that text.');
    expect(reason(' \n\t\n; just a title\n')).toBe('There is no level in that text.');
    expect(reason('---\n___')).toBe('There is no level in that text.');
  });

  it('turns away text over the length limit before reading it', () => {
    expect(reason(`${text(SMALL)}\n${';'.repeat(CUSTOM_MAX_CHARS)}`)).toMatch(/^That is too long/);
    expect(reason(`${text(SMALL)}\n\n${';'.repeat(CUSTOM_MAX_CHARS - 30)}`)).toBe('accepted');
  });

  it('says where a character that is not part of a level is', () => {
    expect(reason('#####\n#@$x#\n#####')).toMatch(/^Line 2, column 4 is not part of a level/);
    expect(reason('; title\n\n#####\n#@$.#\n#####\nTitle: Mine')).toMatch(/^Line 6, column 1 /);
    expect(reason('#####\n#@\t$.#\n#####')).toMatch(/^Line 2, column 3 /);
    expect(reason('<img src=x onerror=alert(1)>')).toMatch(/^Line 1, column 1 /);
  });

  it('never repeats the pasted text in the reason', () => {
    expect(reason('#####\n#@$<b>#\n#####')).not.toMatch(/[<>]/);
  });

  it('holds a level to the size that fits the board', () => {
    expect(reason(text(room(CUSTOM_MAX_WIDTH, CUSTOM_MAX_HEIGHT)))).toBe('accepted');
    expect(reason(text(room(CUSTOM_MAX_WIDTH + 1, 5)))).toBe(`That level is ${CUSTOM_MAX_WIDTH + 1} wide and 5 tall. The largest that fits is ${CUSTOM_MAX_WIDTH} wide and ${CUSTOM_MAX_HEIGHT} tall.`);
    expect(reason(text(room(6, CUSTOM_MAX_HEIGHT + 1)))).toMatch(/^That level is 6 wide and 18 tall/);
    // The largest level still draws with cells big enough to see and to swipe.
    expect(Math.floor(Math.min(BOARD.width / CUSTOM_MAX_WIDTH, BOARD.height / CUSTOM_MAX_HEIGHT))).toBeGreaterThanOrEqual(24);
  });

  it('wants exactly one robot', () => {
    expect(reason('#####\n# $.#\n#####')).toBe('There is no robot (@) in the level.');
    expect(reason('######\n#@$.+#\n######')).toBe('There are 2 robots (@). A level has exactly one.');
  });

  it('wants crates, and a target for each', () => {
    expect(reason('#####\n#@  #\n#####')).toBe('There are no crates ($) to push.');
    expect(reason('#####\n#@ .#\n#####')).toBe('There are no crates ($) to push.');
    expect(reason('######\n#@$$.#\n######')).toBe('There are 2 crates and 1 targets. There has to be one target for each crate.');
    expect(reason('######\n#@$..#\n######')).toBe('There are 1 crates and 2 targets. There has to be one target for each crate.');
    // The robot's own target counts.
    expect(reason('######\n#+$$.#\n######')).toBe('accepted');
  });

  it('wants walls all the way round the robot', () => {
    expect(reason('#####\n#@$. \n#####')).toBe('The walls are not closed: the robot could walk out at row 2, column 5.');
    // A missing corner lets nothing out.
    expect(reason('####\n#@$.#\n#####')).toBe('accepted');
    expect(reason('## ##\n#@$.#\n#####')).toBe('The walls are not closed: the robot could walk out at row 1, column 3.');
    expect(reason('# ###\n#@$.#\n#####')).toBe('The walls are not closed: the robot could walk out at row 1, column 2.');
    expect(reason('@$.')).toMatch(/^The walls are not closed/);
  });

  it('wants every crate and target inside the room', () => {
    expect(reason('#########\n#@$.#$ .#\n#########')).toBe('A crate or a target is outside the room the robot is in.');
    expect(reason('#####  \n#@$.# $\n##### .')).toBe('A crate or a target is outside the room the robot is in.');
  });

  it('turns away a level that is already solved', () => {
    expect(reason('#####\n#@ *#\n#####')).toBe('Every crate is already on a target.');
  });
});

describe('customId', () => {
  it('is the same for the same level and differs for another', () => {
    expect(customId(SMALL)).toBe(customId([...SMALL]));
    expect(customId(SMALL)).toMatch(/^[0-9a-f]{16}$/);
    expect(customId(SMALL)).not.toBe(customId(['#####', '#.$@#', '#####']));
    expect(customId(['##', '##'])).not.toBe(customId(['####']));
  });
});

describe('custom bests', () => {
  const id = customId(SMALL);
  const other = customId(room(7, 4));

  it('keep whole positive move counts under level ids', () => {
    expect(cleanCustomBests({ [id]: 12, [other]: 30.7 })).toEqual({ [id]: 12, [other]: 30 });
  });

  it('drop anything else', () => {
    expect(cleanCustomBests(null)).toEqual({});
    expect(cleanCustomBests([5])).toEqual({});
    expect(cleanCustomBests({ [id]: -3, [other]: 'ten', 'First Push': 9, __proto__: 4, ABCDEF0123456789: 5 })).toEqual({});
    expect(cleanCustomBests({ [id]: Infinity })).toEqual({});
  });

  it('are capped in number', () => {
    const many = Object.fromEntries(Array.from({ length: CUSTOM_MAX_BESTS + 20 }, (_, i) => [i.toString(16).padStart(16, '0'), i + 1]));
    expect(Object.keys(cleanCustomBests(many))).toHaveLength(CUSTOM_MAX_BESTS);
  });

  it('record a first solve and any better one, but not a worse one', () => {
    let r = recordCustomSolve({}, id, 20);
    expect(r).toEqual({ bests: { [id]: 20 }, improved: true });
    r = recordCustomSolve(r.bests, id, 25);
    expect(r.improved).toBe(false);
    r = recordCustomSolve(r.bests, id, 15);
    expect(r).toEqual({ bests: { [id]: 15 }, improved: true });
  });

  it('make room for a new level when the list is full, and never change what they were given', () => {
    const full = Object.fromEntries(Array.from({ length: CUSTOM_MAX_BESTS }, (_, i) => [`a${i.toString(16).padStart(15, '0')}`, 9]));
    const before = { ...full };
    const { bests } = recordCustomSolve(full, id, 7);
    expect(full).toEqual(before);
    expect(Object.keys(bests)).toHaveLength(CUSTOM_MAX_BESTS);
    expect(bests[id]).toBe(7);
    expect(bests[Object.keys(full)[0]]).toBeUndefined();
    // Improving a level already in a full list drops nothing.
    expect(Object.keys(recordCustomSolve(bests, id, 5).bests)).toHaveLength(CUSTOM_MAX_BESTS);
  });
});
