import { ALIEN_POINTS, type AlienKind } from './art';
import {
  COL_SPACING,
  COLS,
  ENEMY_BULLET_SPEED,
  ENEMY_FIRE_MS,
  FORMATION_TOP,
  HEIGHT,
  INVASION_Y,
  MAX_ENEMY_BULLETS,
  MAX_WAVE_DROP,
  MOTHERSHIP_MS,
  MOTHERSHIP_POINTS,
  MOTHERSHIP_SPEED,
  MOTHERSHIP_Y,
  PLAYER_BULLET_SPEED,
  PLAYER_SPEED,
  PLAYER_Y,
  ROW_SPACING,
  SHIELD_CELL,
  SHIELD_Y,
  STEP_BASE_MS,
  STEP_DOWN,
  STEP_PER_ALIEN_MS,
  STEP_X,
  WAVE_DROP,
  WIDTH,
} from './config';
import type { Dice } from '../../shared/rng';

/**
 * Star Siege's rules, free of Phaser so they can be unit tested: how the formation marches and
 * when it lands, which alien fires and how often, what the shots hit, how the shields crumble, and
 * what the mothership does and pays.
 *
 * Every function that rolls takes the `Dice` to roll with and draws from it in a fixed order, so a
 * Daily run stays the same for everyone.
 */

export interface Shot {
  x: number;
  y: number;
  /** Its height before its last move; where it is now for a shot that has not moved yet. */
  fromY?: number;
}

/** A box by its middle and half sizes: an alien as the rules see it. */
export interface Box {
  x: number;
  y: number;
  hw: number;
  hh: number;
}

/** The parts of an alien the firing rules need. */
export interface AlienCore {
  col: number;
  row: number;
  alive: boolean;
}

export interface Shield {
  x: number;
  y: number;
  cells: boolean[][];
}

export interface Mothership {
  x: number;
  vx: number;
  /** What it pays when shot. */
  points: number;
}

/** Where the formation is: its offset from the start spot and the way it is marching (1 right, -1 left). */
export interface Formation {
  fx: number;
  fy: number;
  dir: number;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

// ---------------------------------------------------------------- cannons and their shots

/** A cannon stays this far inside either edge. */
export const PLAYER_MARGIN = 24;
/** A player shot is spent once it rises above this height. */
export const PLAYER_SHOT_TOP = 30;

/** Touch steering: how hard to push toward the finger, from -1 to 1, easing off within 40 px of it. */
export function steerToward(touchX: number, shipX: number): number {
  return clamp((touchX - shipX) / 40, -1, 1);
}

/** Where a cannon is after a frame of moving (`move` is -1 to 1), kept inside the field. */
export function moveCannon(x: number, move: number, dt: number): number {
  return clamp(x + move * PLAYER_SPEED * dt, PLAYER_MARGIN, WIDTH - PLAYER_MARGIN);
}

/** The shot a cannon at `x` fires, from its muzzle. */
export function playerShot(x: number): Shot {
  return { x, y: PLAYER_Y - 16 };
}

/** Moves a player shot up for one frame. Returns false once it has left the top of the field. */
export function movePlayerShot(s: Shot, dt: number): boolean {
  s.fromY = s.y;
  s.y -= PLAYER_BULLET_SPEED * dt;
  return s.y >= PLAYER_SHOT_TOP;
}

/** A player shot touching an alien; the box is a little generous, more so along the shot's path. */
export function shotHitsAlien(s: Shot, a: Box): boolean {
  return Math.abs(a.x - s.x) < a.hw + 1 && Math.abs(a.y - s.y) < a.hh + 4;
}

/** A player shot touching the mothership at `motherX`. */
export function shotHitsMothership(s: Shot, motherX: number): boolean {
  return Math.abs(motherX - s.x) < 26 && Math.abs(MOTHERSHIP_Y - s.y) < 12;
}

/**
 * A player shot meeting an enemy shot: they cancel each other out. The two close on each other by
 * up to 45 px in a slow frame, so this looks at both whole moves: they met if the player's shot was
 * not yet past the other before them, and is level with it or past it now.
 */
export function shotsClash(s: Shot, enemy: Shot): boolean {
  const before = (s.fromY ?? s.y) - (enemy.fromY ?? enemy.y);
  const now = s.y - enemy.y;
  return Math.abs(enemy.x - s.x) < 6 && before > -12 && now < 12;
}

// ---------------------------------------------------------------- formation

/** The left edge of the formation's first column before it has marched anywhere. */
export const FORMATION_LEFT = (WIDTH - (COLS - 1) * COL_SPACING) / 2;

/** How far down a wave's formation starts: lower each wave, up to a limit. */
export function waveStartDrop(wave: number): number {
  return Math.min((wave - 1) * WAVE_DROP, MAX_WAVE_DROP);
}

/** The middle of the alien at a column and row, for a formation that has moved by (fx, fy). */
export function alienSpot(col: number, row: number, fx: number, fy: number): { x: number; y: number } {
  return { x: FORMATION_LEFT + col * COL_SPACING + fx, y: FORMATION_TOP + fy + row * ROW_SPACING };
}

/** Milliseconds between steps of the march: faster as the formation thins out and as waves go by. */
export function stepInterval(aliensLeft: number, wave: number): number {
  const waveFactor = Math.max(0.55, 1 - (wave - 1) * 0.07);
  return (STEP_BASE_MS + aliensLeft * STEP_PER_ALIEN_MS) * waveFactor;
}

/**
 * What is left on the march's timer after a step. The time beyond the interval carries over, so the
 * march is as fast on every screen; whole steps a long frame missed are dropped instead of made up.
 */
export function stepRemainder(timer: number, interval: number): number {
  return timer % interval;
}

/**
 * One step of the march (changing `f` in place). `minX` and `maxX` are the outer edges of the
 * aliens still alive. A step that would cross a side wall drops the formation and turns it round
 * instead. Returns true when it dropped.
 */
export function stepFormation(f: Formation, minX: number, maxX: number): boolean {
  if ((f.dir > 0 && maxX + STEP_X > WIDTH - 12) || (f.dir < 0 && minX - STEP_X < 12)) {
    f.fy += STEP_DOWN;
    f.dir *= -1;
    return true;
  }
  f.fx += STEP_X * f.dir;
  return false;
}

/** Whom the aliens aim at: any one of the cannons still in play (`roll` is from 0 up to 1). */
export function aimTarget<T extends { active: boolean }>(ships: T[], roll: number): T | undefined {
  const active = ships.filter((s) => s.active);
  return active[Math.floor(roll * active.length)];
}

/** The invasion lands once the bottom edge of the lowest alien reaches the cannons' line. */
export function invasionLanded(lowestBottom: number): boolean {
  return lowestBottom >= INVASION_Y;
}

/** Points for shooting an alien. */
export function alienPoints(kind: AlienKind): number {
  return ALIEN_POINTS[kind];
}

/** The bonus for clearing a wave. */
export function waveClearBonus(wave: number): number {
  return 100 * wave;
}

// ---------------------------------------------------------------- enemy fire

/** How many enemy shots may be in the air at once: one more per wave, for three waves. */
export function enemyShotCap(wave: number): number {
  return MAX_ENEMY_BULLETS + Math.min(wave - 1, 3);
}

/** Milliseconds until the aliens fire again: shorter in later waves, and rolled a little either way. */
export function enemyFireDelay(wave: number, dice: Dice): number {
  return Math.max(350, ENEMY_FIRE_MS - (wave - 1) * 90) * dice.float(0.6, 1.3);
}

/** The columns that still have an alien, in the order the aliens are listed. */
export function firingColumns(aliens: readonly AlienCore[]): number[] {
  return [...new Set(aliens.filter((a) => a.alive).map((a) => a.col))];
}

/**
 * The column that fires next. One is picked at random; then, if there is a cannon to aim at
 * (`targetX` is not null), half the time the column nearest to it fires instead. The pick is always
 * rolled first, and the coin is only rolled when there is a target. `columnX` gives where a column is.
 */
export function pickFiringColumn(cols: readonly number[], columnX: (col: number) => number, targetX: number | null, dice: Dice): number {
  let col = dice.pick(cols);
  if (targetX !== null && dice.chance(0.5)) {
    col = cols.reduce((best, c) => (Math.abs(columnX(c) - targetX) < Math.abs(columnX(best) - targetX) ? c : best), col);
  }
  return col;
}

/** The alien that fires from a column: the lowest one still alive. */
export function lowestInColumn<T extends AlienCore>(aliens: readonly T[], col: number): T {
  return aliens.filter((a) => a.alive && a.col === col).sort((a, b) => b.row - a.row)[0];
}

/** How fast enemy shots fall, in pixels per second: faster each wave, for eight waves. */
export function enemyShotSpeed(wave: number): number {
  return ENEMY_BULLET_SPEED + Math.min(wave - 1, 8) * 15;
}

/** True once an enemy shot has fallen off the bottom of the field. */
export function enemyShotGone(e: Shot): boolean {
  return e.y > HEIGHT;
}

/** An enemy shot touching a cannon at `shipX`. */
export function enemyShotHitsShip(e: Shot, shipX: number): boolean {
  return Math.abs(shipX - e.x) < 18 && Math.abs(PLAYER_Y - e.y) < 12;
}

// ---------------------------------------------------------------- mothership

/** How long until the next mothership, in milliseconds. */
export function mothershipWait(dice: Dice): number {
  return dice.between(...MOTHERSHIP_MS);
}

/**
 * A new mothership, entering from a rolled side and flying toward the other, with a mystery prize
 * from the table. The prize is rolled now and not when it is shot, so whether a player hits this one
 * leaves the later visits of a Daily unchanged.
 */
export function spawnMothership(dice: Dice): Mothership {
  const fromLeft = dice.chance(0.5);
  return { x: fromLeft ? -30 : WIDTH + 30, vx: (fromLeft ? 1 : -1) * MOTHERSHIP_SPEED, points: dice.pick(MOTHERSHIP_POINTS) };
}

/** Moves the mothership for one frame. Returns true once it has crossed the field and left. */
export function moveMothership(m: Mothership, dt: number): boolean {
  m.x += m.vx * dt;
  return m.x < -40 || m.x > WIDTH + 40;
}

/** Milliseconds until the mothership has crossed the field; 0 once it has. The wait for the next one starts then, even if this one is shot. */
export function mothershipCrossing(m: Mothership): number {
  return Math.max(0, ((m.vx > 0 ? WIDTH + 40 - m.x : m.x + 40) / Math.abs(m.vx)) * 1000);
}

// ---------------------------------------------------------------- shields

/** Shield outline: a bunker with a notch cut into its base. */
export const SHIELD_SHAPE = [
  '...##########...',
  '..############..',
  '.##############.',
  '################',
  '################',
  '################',
  '################',
  '#####......#####',
  '####........####',
  '####........####',
];

/** Four fresh shields, evenly spread above the cannons. */
export function buildShields(): Shield[] {
  const w = SHIELD_SHAPE[0].length * SHIELD_CELL;
  return [0, 1, 2, 3].map((i) => ({
    x: WIDTH * (0.2 + i * 0.2) - w / 2,
    y: SHIELD_Y,
    cells: SHIELD_SHAPE.map((row) => [...row].map((c) => c === '#')),
  }));
}

/**
 * Tests a shot's whole move this frame, a shield cell at a time from where it was to where it is,
 * so a fast shot on a slow frame cannot step over the last thin rows of a shield. Returns true (and
 * craters the shield) at the first cell it meets.
 */
export function hitShieldBetween(shields: Shield[], x: number, fromY: number, toY: number, dice: Dice): boolean {
  const steps = Math.max(1, Math.ceil(Math.abs(toY - fromY) / SHIELD_CELL));
  for (let i = 1; i <= steps; i++) {
    if (hitShield(shields, x, fromY + ((toY - fromY) * i) / steps, dice)) return true;
  }
  return false;
}

/**
 * If (x, y) hits a shield cell, blast a small crater around it and return true. The crater's ragged
 * edge takes one roll for each of the 25 cells around the hit, whether or not the cell is there.
 */
export function hitShield(shields: Shield[], x: number, y: number, dice: Dice): boolean {
  for (const sh of shields) {
    const cx = Math.floor((x - sh.x) / SHIELD_CELL);
    const cy = Math.floor((y - sh.y) / SHIELD_CELL);
    if (cy < 0 || cy >= sh.cells.length || cx < 0 || cx >= sh.cells[0].length) continue;
    if (!sh.cells[cy][cx]) continue;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > 2 + (dice.chance(0.5) ? 1 : 0)) continue;
        const row = sh.cells[cy + dy];
        if (row && cx + dx >= 0 && cx + dx < row.length) row[cx + dx] = false;
      }
    }
    return true;
  }
  return false;
}

/** Aliens chew through shields they touch: clears every cell whose middle is inside the box. Returns true if any went. */
export function eraseShieldBox(shields: Shield[], box: Box): boolean {
  let changed = false;
  for (const sh of shields) {
    sh.cells.forEach((row, cy) =>
      row.forEach((on, cx) => {
        if (!on) return;
        const px = sh.x + cx * SHIELD_CELL + SHIELD_CELL / 2;
        const py = sh.y + cy * SHIELD_CELL + SHIELD_CELL / 2;
        if (Math.abs(px - box.x) < box.hw && Math.abs(py - box.y) < box.hh) {
          row[cx] = false;
          changed = true;
        }
      }),
    );
  }
  return changed;
}
