import { CUSTOM_BEST_KEY, CUSTOM_KEY } from './config';
import { type Level, parseLevel } from './rules';
import { isRecord, loadJSON, savedNumber, saveJSON } from '../../shared/storage';

/**
 * Custom levels: a player pastes one as text in the common box-pushing notation (the characters in
 * rules.ts, with `_` also read as floor) and plays it. The text comes from outside, so it is checked
 * in full here before it reaches the rules or the screen, and so is everything read back from
 * storage. No Phaser and no DOM here.
 */

/** Longest text that is looked at, in characters. */
export const CUSTOM_MAX_CHARS = 4000;
/** Largest level, in cells: it still draws at 24 pixels a cell. */
export const CUSTOM_MAX_WIDTH = 30;
export const CUSTOM_MAX_HEIGHT = 17;
/** How many custom levels keep a best. */
export const CUSTOM_MAX_BESTS = 100;

export type CustomResult =
  | {
      ok: true;
      /** The level's rows, trimmed to the level itself and with every floor written as a space. */
      rows: string[];
      level: Level;
      /** True when the text held more than one level: only the first is played. */
      more: boolean;
    }
  | { ok: false; reason: string };

const ROW = /^[#.$*@+ ]*$/;
/** A non-breaking space (character 160). */
const NBSP = String.fromCharCode(160);
const count = (rows: readonly string[], chars: string): number => rows.join('').split('').filter((c) => chars.includes(c)).length;
const no = (reason: string): CustomResult => ({ ok: false, reason });

/**
 * Reads pasted text as one level. Blank lines and lines starting with `;` (the titles and comments
 * of level collections) separate levels, and the first level is the one that is read. Says why when
 * the text is not a level that can be played.
 */
export function readCustom(text: unknown): CustomResult {
  if (typeof text !== 'string') return no('Paste a level as text.');
  if (text.length > CUSTOM_MAX_CHARS) return no(`That is too long. A level is at most ${CUSTOM_MAX_CHARS.toLocaleString('en-US')} characters.`);

  // A level copied from a web page often carries non-breaking spaces.
  const lines = text.split(/\r\n|\r|\n/).map((line) => line.replaceAll(NBSP, ' ').replace(/\s+$/, ''));
  const isGap = (line: string) => line.trim() === '' || line.trimStart().startsWith(';');
  const first = lines.findIndex((line) => !isGap(line));
  if (first === -1) return no('There is no level in that text.');
  let end = first;
  while (end < lines.length && !isGap(lines[end])) end++;
  const more = lines.slice(end).some((line) => !isGap(line));

  let rows: string[] = [];
  for (let i = first; i < end; i++) {
    const row = lines[i].replace(/[_-]/g, ' ');
    if (!ROW.test(row)) {
      const column = row.split('').findIndex((c) => !ROW.test(c)) + 1;
      return no(`Line ${i + 1}, column ${column} is not part of a level. Use # for walls, $ for crates, . for targets and @ for the robot.`);
    }
    rows.push(row);
  }
  // Down to the level itself: no empty rows above or below it, and no shared indent.
  while (rows.length && rows[0].trim() === '') rows.shift();
  while (rows.length && rows[rows.length - 1].trim() === '') rows.pop();
  if (rows.length === 0) return no('There is no level in that text.');
  const indent = Math.min(...rows.filter((row) => row.trim() !== '').map((row) => row.length - row.trimStart().length));
  rows = rows.map((row) => row.slice(indent));

  const height = rows.length;
  const width = Math.max(...rows.map((row) => row.length));
  if (width > CUSTOM_MAX_WIDTH || height > CUSTOM_MAX_HEIGHT) {
    return no(`That level is ${width} wide and ${height} tall. The largest that fits is ${CUSTOM_MAX_WIDTH} wide and ${CUSTOM_MAX_HEIGHT} tall.`);
  }
  const robots = count(rows, '@+');
  if (robots === 0) return no('There is no robot (@) in the level.');
  if (robots > 1) return no(`There are ${robots} robots (@). A level has exactly one.`);
  const crates = count(rows, '$*');
  const targets = count(rows, '.*+');
  if (crates === 0) return no('There are no crates ($) to push.');
  if (crates !== targets) return no(`There are ${crates} crates and ${targets} targets. There has to be one target for each crate.`);

  let level: Level;
  try {
    level = parseLevel(rows);
  } catch {
    return no('That text is not a level.');
  }
  for (let i = 0; i < level.floor.length; i++) {
    if (!level.floor[i]) continue;
    const x = i % level.width;
    const y = Math.floor(i / level.width);
    if (x === 0 || y === 0 || x === level.width - 1 || y === level.height - 1) {
      return no(`The walls are not closed: the robot could walk out at row ${y + 1}, column ${x + 1}.`);
    }
  }
  if ([...level.start.crates, ...level.targets].some((cell) => !level.floor[cell])) return no('A crate or a target is outside the room the robot is in.');
  if (level.start.crates.every((cell) => level.targets.includes(cell))) return no('Every crate is already on a target.');
  return { ok: true, rows, level, more };
}

// ---------------------------------------------------------------- saved

/** The level pasted last, so it can be played again without the text. Null when there is none that still passes the checks. */
export function loadCustom(): string[] | null {
  const raw = loadJSON<unknown>(CUSTOM_KEY, null);
  if (!isRecord(raw) || !Array.isArray(raw.rows) || raw.rows.length > CUSTOM_MAX_HEIGHT) return null;
  if (!raw.rows.every((row): row is string => typeof row === 'string' && row.length <= CUSTOM_MAX_WIDTH)) return null;
  const read = readCustom(raw.rows.join('\n'));
  return read.ok ? read.rows : null;
}

/** Saves rows that readCustom accepted. */
export function saveCustom(rows: readonly string[]): void {
  saveJSON(CUSTOM_KEY, { rows });
}

/** Best (fewest) moves for custom levels, by level id (see customId). */
export type CustomBests = Record<string, number>;

const ID = /^[0-9a-f]{16}$/;

/** A short name for a level made from its rows, so a level pasted again finds its best. */
export function customId(rows: readonly string[]): string {
  const text = rows.join('\n');
  // Two 32-bit FNV-1a hashes from different starts.
  return [0x811c9dc5, 0x01000193]
    .map((seed) => {
      let h = seed;
      for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
      return (h >>> 0).toString(16).padStart(8, '0');
    })
    .join('');
}

/** Checks the shape of saved custom bests: whole move counts above zero under level ids, and not too many. */
export function cleanCustomBests(raw: unknown): CustomBests {
  const out: CustomBests = {};
  if (!isRecord(raw)) return out;
  let kept = 0;
  for (const [id, value] of Object.entries(raw)) {
    const moves = Math.floor(savedNumber(value));
    if (!ID.test(id) || !(moves > 0) || kept >= CUSTOM_MAX_BESTS) continue;
    out[id] = moves;
    kept++;
  }
  return out;
}

export function loadCustomBests(): CustomBests {
  return cleanCustomBests(loadJSON<unknown>(CUSTOM_BEST_KEY, {}));
}

/**
 * Records a solve of a custom level. Returns the updated bests and whether this solve set a new
 * best (a first solve counts). The oldest entry makes room when the list is full. Never changes `bests`.
 */
export function recordCustomSolve(bests: CustomBests, id: string, moves: number): { bests: CustomBests; improved: boolean } {
  const best = bests[id];
  if (best !== undefined && best <= moves) return { bests, improved: false };
  const next = { ...bests };
  const ids = Object.keys(next);
  if (best === undefined && ids.length >= CUSTOM_MAX_BESTS) delete next[ids[0]];
  next[id] = moves;
  return { bests: next, improved: true };
}

export function saveCustomBests(bests: CustomBests): void {
  saveJSON(CUSTOM_BEST_KEY, bests);
}
