import { describe, expect, it } from 'vitest';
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
  ROWS,
  SHIELD_CELL,
  SHIELD_Y,
  STEP_BASE_MS,
  STEP_DOWN,
  STEP_PER_ALIEN_MS,
  STEP_X,
  WAVE_DROP,
  WIDTH,
} from './config';
import {
  aimTarget,
  type AlienCore,
  alienPoints,
  alienSpot,
  buildShields,
  enemyFireDelay,
  enemyShotCap,
  enemyShotGone,
  enemyShotHitsShip,
  enemyShotSpeed,
  eraseShieldBox,
  firingColumns,
  type Formation,
  FORMATION_LEFT,
  hitShield,
  hitShieldBetween,
  invasionLanded,
  lowestInColumn,
  mothershipCrossing,
  mothershipWait,
  moveCannon,
  moveMothership,
  movePlayerShot,
  pickFiringColumn,
  PLAYER_MARGIN,
  PLAYER_SHOT_TOP,
  playerShot,
  SHIELD_SHAPE,
  type Shield,
  shotHitsAlien,
  shotHitsMothership,
  type Shot,
  shotsClash,
  spawnMothership,
  steerToward,
  stepFormation,
  stepInterval,
  stepRemainder,
  waveClearBonus,
  waveStartDrop,
} from './rules';
import { createRng, type Dice, diceFor } from '../../shared/rng';

/** Seeded dice, as a Daily run has: the same `seed` gives the same rolls. */
const seeded = (seed: string): Dice => diceFor({ day: seed, past: false, rng: (part) => createRng(`${seed}:${part}`) })('test');

/** Dice that return the given 0..1 values in order, and count the rolls, to pin down which roll feeds which choice. */
function scripted(values: number[]): Dice & { rolls: () => number } {
  let i = 0;
  const next = () => {
    if (i >= values.length) throw new Error('rolled more often than expected');
    return values[i++];
  };
  return {
    next,
    between: (min, max) => min + Math.floor(next() * (max - min + 1)),
    float: (min, max) => min + next() * (max - min),
    chance: (p) => next() < p,
    pick: (list) => list[Math.floor(next() * list.length)],
    rolls: () => i,
  };
}

/** Dice that always roll the same value. */
const always = (value: number): Dice => scripted(Array.from({ length: 1000 }, () => value));

const count = (sh: Shield): number => sh.cells.flat().filter(Boolean).length;
/** The full grid of aliens, in the order the scene builds it: row by row. */
const grid = (): AlienCore[] => Array.from({ length: ROWS * COLS }, (_, i) => ({ row: Math.floor(i / COLS), col: i % COLS, alive: true }));

describe('cannons and their shots', () => {
  it('steers toward a finger, easing off close to it', () => {
    expect(steerToward(500, 100)).toBe(1);
    expect(steerToward(100, 500)).toBe(-1);
    expect(steerToward(120, 100)).toBe(0.5);
  });

  it('moves at the player speed and stops at the margins', () => {
    expect(moveCannon(400, 1, 0.1)).toBeCloseTo(400 + PLAYER_SPEED * 0.1);
    expect(moveCannon(30, -1, 1)).toBe(PLAYER_MARGIN);
    expect(moveCannon(WIDTH - 30, 1, 1)).toBe(WIDTH - PLAYER_MARGIN);
  });

  it('fires from the muzzle and flies up until it leaves the top', () => {
    const s = playerShot(321);
    expect(s).toEqual({ x: 321, y: PLAYER_Y - 16 });
    expect(movePlayerShot(s, 0.1)).toBe(true);
    expect(s.y).toBeCloseTo(PLAYER_Y - 16 - PLAYER_BULLET_SPEED * 0.1);
    expect(movePlayerShot({ x: 0, y: PLAYER_SHOT_TOP + 1 }, 0.1)).toBe(false);
  });

  it('hits an alien a little outside its box, more so along the path', () => {
    const alien = { x: 200, y: 150, hw: 16, hh: 12 };
    expect(shotHitsAlien({ x: 216.9, y: 150 }, alien)).toBe(true);
    expect(shotHitsAlien({ x: 217, y: 150 }, alien)).toBe(false);
    expect(shotHitsAlien({ x: 200, y: 165.9 }, alien)).toBe(true);
    expect(shotHitsAlien({ x: 200, y: 166 }, alien)).toBe(false);
  });

  it('hits the mothership only at its height', () => {
    expect(shotHitsMothership({ x: 300, y: MOTHERSHIP_Y }, 320)).toBe(true);
    expect(shotHitsMothership({ x: 300, y: MOTHERSHIP_Y }, 326)).toBe(false);
    expect(shotHitsMothership({ x: 300, y: MOTHERSHIP_Y + 12 }, 300)).toBe(false);
  });

  it('cancels against an enemy shot it meets', () => {
    expect(shotsClash({ x: 100, y: 300 }, { x: 105, y: 311 })).toBe(true);
    expect(shotsClash({ x: 100, y: 300 }, { x: 106, y: 300 })).toBe(false);
    expect(shotsClash({ x: 100, y: 300 }, { x: 100, y: 312 })).toBe(false);
  });

  it('cancels every head-on shot, however slow the frames are', () => {
    for (const fps of [20, 30, 60]) {
      const dt = 1 / fps;
      for (let gap = 40; gap < 240; gap++) {
        const s: Shot = { x: 100, y: 500 };
        const enemy: Shot = { x: 100, y: 500 - gap };
        let met = false;
        // In the scene's order: the player's shot moves and is tested, then the enemy's moves.
        while (!met && s.y > 40) {
          movePlayerShot(s, dt);
          met = shotsClash(s, enemy);
          enemy.fromY = enemy.y;
          enemy.y += 260 * dt;
        }
        expect(met, `${fps} fps, ${gap} px apart`).toBe(true);
      }
    }
  });

  it('does not cancel against a shot it was already past', () => {
    expect(shotsClash({ x: 100, y: 280, fromY: 300 }, { x: 100, y: 325, fromY: 315 })).toBe(false);
  });

  it('aims at any cannon still in play', () => {
    const [one, two] = [{ active: true }, { active: true }];
    expect(aimTarget([one, two], 0)).toBe(one);
    expect(aimTarget([one, two], 0.99)).toBe(two);
    one.active = false;
    expect(aimTarget([one, two], 0)).toBe(two);
    two.active = false;
    expect(aimTarget([one, two], 0.5)).toBeUndefined();
  });
});

describe('formation', () => {
  it('starts centered, and lower each wave up to the limit', () => {
    expect(FORMATION_LEFT + ((COLS - 1) * COL_SPACING) / 2).toBe(WIDTH / 2);
    expect(waveStartDrop(1)).toBe(0);
    expect(waveStartDrop(3)).toBe(2 * WAVE_DROP);
    expect(waveStartDrop(99)).toBe(MAX_WAVE_DROP);
  });

  it('places an alien by its column and row, moved with the formation', () => {
    expect(alienSpot(0, 0, 0, 0)).toEqual({ x: FORMATION_LEFT, y: FORMATION_TOP });
    expect(alienSpot(2, 3, 30, 18)).toEqual({ x: FORMATION_LEFT + 2 * COL_SPACING + 30, y: FORMATION_TOP + 18 + 3 * ROW_SPACING });
  });

  it('marches faster with fewer aliens and in later waves, down to a floor', () => {
    expect(stepInterval(55, 1)).toBe(STEP_BASE_MS + 55 * STEP_PER_ALIEN_MS);
    expect(stepInterval(1, 1)).toBe(STEP_BASE_MS + STEP_PER_ALIEN_MS);
    expect(stepInterval(55, 2)).toBeCloseTo((STEP_BASE_MS + 55 * STEP_PER_ALIEN_MS) * 0.93);
    expect(stepInterval(10, 8)).toBeCloseTo((STEP_BASE_MS + 10 * STEP_PER_ALIEN_MS) * 0.55);
    expect(stepInterval(10, 30)).toBe(stepInterval(10, 8));
  });

  it('steps sideways until a step would cross a wall, then drops and turns', () => {
    const f: Formation = { fx: 0, fy: 0, dir: 1 };
    expect(stepFormation(f, 100, 700)).toBe(false);
    expect(f).toEqual({ fx: STEP_X, fy: 0, dir: 1 });
    // The right edge is within a step of the wall: no sideways move this time.
    expect(stepFormation(f, 180, WIDTH - 12 - STEP_X + 1)).toBe(true);
    expect(f).toEqual({ fx: STEP_X, fy: STEP_DOWN, dir: -1 });
    expect(stepFormation(f, 100, 700)).toBe(false);
    expect(f.fx).toBe(0);
    expect(stepFormation(f, 12 + STEP_X - 1, 600)).toBe(true);
    expect(f).toEqual({ fx: 0, fy: STEP_DOWN * 2, dir: 1 });
  });

  it('may step exactly up to a wall', () => {
    const f: Formation = { fx: 0, fy: 0, dir: 1 };
    expect(stepFormation(f, 100, WIDTH - 12 - STEP_X)).toBe(false);
  });

  it('lands once the lowest alien reaches the line', () => {
    expect(invasionLanded(INVASION_Y - 0.1)).toBe(false);
    expect(invasionLanded(INVASION_Y)).toBe(true);
  });

  it('pays more for the higher rows, and a growing bonus per wave', () => {
    expect([alienPoints('orb'), alienPoints('stinger'), alienPoints('drone')]).toEqual([30, 20, 10]);
    expect(waveClearBonus(1)).toBe(100);
    expect(waveClearBonus(4)).toBe(400);
  });
});

describe('enemy fire', () => {
  it('allows one more shot in the air per wave, for three waves', () => {
    expect(enemyShotCap(1)).toBe(MAX_ENEMY_BULLETS);
    expect(enemyShotCap(3)).toBe(MAX_ENEMY_BULLETS + 2);
    expect(enemyShotCap(20)).toBe(MAX_ENEMY_BULLETS + 3);
  });

  it('fires sooner in later waves, with one roll either way', () => {
    expect(enemyFireDelay(1, scripted([0]))).toBeCloseTo(ENEMY_FIRE_MS * 0.6);
    expect(enemyFireDelay(1, scripted([0.5]))).toBeCloseTo(ENEMY_FIRE_MS * 0.95);
    expect(enemyFireDelay(3, scripted([0]))).toBeCloseTo((ENEMY_FIRE_MS - 180) * 0.6);
    expect(enemyFireDelay(50, scripted([0]))).toBeCloseTo(350 * 0.6);
  });

  it('lists the columns that still have an alien, in grid order', () => {
    const aliens = grid();
    expect(firingColumns(aliens)).toEqual(Array.from({ length: COLS }, (_, i) => i));
    for (const a of aliens) if (a.col === 4 || a.col === 0) a.alive = false;
    expect(firingColumns(aliens)).toEqual([1, 2, 3, 5, 6, 7, 8, 9, 10]);
    // A column emptied in the top row only still counts, after the ones seen earlier.
    const top = grid();
    top[0].alive = false;
    expect(firingColumns(top)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 0]);
  });

  const columnX = (col: number) => 100 + col * 50;

  it('rolls the column first, then the coin for aiming at a cannon', () => {
    const cols = [0, 1, 2, 3, 4];
    // Picks column 4; the coin (0.5) says do not aim.
    const dice = scripted([0.9, 0.5]);
    expect(pickFiringColumn(cols, columnX, 100, dice)).toBe(4);
    expect(dice.rolls()).toBe(2);
    // Same pick, but the coin says aim: the column over the cannon fires.
    expect(pickFiringColumn(cols, columnX, 210, scripted([0.9, 0.49]))).toBe(2);
  });

  it('does not roll the coin when there is no cannon to aim at', () => {
    const dice = scripted([0.3]);
    expect(pickFiringColumn([0, 1, 2, 3, 4], columnX, null, dice)).toBe(1);
    expect(dice.rolls()).toBe(1);
  });

  it('keeps the rolled column when it is as near to the cannon as any other', () => {
    // The cannon is midway between columns 1 and 2, and column 2 was rolled.
    expect(pickFiringColumn([0, 1, 2, 3], columnX, 175, scripted([0.5, 0]))).toBe(2);
    // With column 0 rolled, the first of the two nearest columns wins.
    expect(pickFiringColumn([0, 1, 2, 3], columnX, 175, scripted([0, 0]))).toBe(1);
  });

  it('fires from the lowest alien alive in the column', () => {
    const aliens = grid();
    expect(lowestInColumn(aliens, 3)).toMatchObject({ col: 3, row: ROWS - 1 });
    aliens.find((a) => a.col === 3 && a.row === ROWS - 1)!.alive = false;
    expect(lowestInColumn(aliens, 3)).toMatchObject({ col: 3, row: ROWS - 2 });
  });

  it('chooses the same shooters as the scene always has, so a Daily is unchanged', () => {
    // The choice as it was written in the scene before the rules moved here.
    const before = (aliens: AlienCore[], targetX: number | null, wave: number, dice: Dice) => {
      const delay = Math.max(350, ENEMY_FIRE_MS - (wave - 1) * 90) * dice.float(0.6, 1.3);
      const cols = [...new Set(aliens.filter((a) => a.alive).map((a) => a.col))];
      let col = dice.pick(cols);
      if (targetX !== null && dice.chance(0.5)) {
        col = cols.reduce((best, c) => (Math.abs(columnX(c) - targetX) < Math.abs(columnX(best) - targetX) ? c : best), col);
      }
      const shooter = aliens.filter((a) => a.alive && a.col === col).sort((a, b) => b.row - a.row)[0];
      return { delay, shooter };
    };
    const now = (aliens: AlienCore[], targetX: number | null, wave: number, dice: Dice) => {
      const delay = enemyFireDelay(wave, dice);
      const col = pickFiringColumn(firingColumns(aliens), columnX, targetX, dice);
      return { delay, shooter: lowestInColumn(aliens, col) };
    };
    const a = seeded('fire');
    const b = seeded('fire');
    const aliens = grid();
    for (let i = 0; i < 200; i++) {
      // Thin the formation out as the run goes, and lose the cannon now and then.
      if (i % 4 === 3) aliens[(i * 7) % aliens.length].alive = false;
      const targetX = i % 9 === 0 ? null : 60 + ((i * 37) % 680);
      const wave = 1 + Math.floor(i / 40);
      expect(now(aliens, targetX, wave, a)).toEqual(before(aliens, targetX, wave, b));
    }
  });

  it('drops shots faster each wave, for eight waves', () => {
    expect(enemyShotSpeed(1)).toBe(ENEMY_BULLET_SPEED);
    expect(enemyShotSpeed(9)).toBe(ENEMY_BULLET_SPEED + 120);
    expect(enemyShotSpeed(40)).toBe(ENEMY_BULLET_SPEED + 120);
  });

  it('loses a shot off the bottom, and hits a cannon only at its height', () => {
    expect(enemyShotGone({ x: 0, y: HEIGHT })).toBe(false);
    expect(enemyShotGone({ x: 0, y: HEIGHT + 1 })).toBe(true);
    expect(enemyShotHitsShip({ x: 417, y: PLAYER_Y }, 400)).toBe(true);
    expect(enemyShotHitsShip({ x: 418, y: PLAYER_Y }, 400)).toBe(false);
    expect(enemyShotHitsShip({ x: 400, y: PLAYER_Y - 12 }, 400)).toBe(false);
  });
});

describe('mothership', () => {
  it('waits within its window', () => {
    expect(mothershipWait(scripted([0]))).toBe(MOTHERSHIP_MS[0]);
    expect(mothershipWait(scripted([0.9999999]))).toBe(MOTHERSHIP_MS[1]);
  });

  it('enters from a rolled side and flies to the other', () => {
    expect(spawnMothership(scripted([0.49, 0]))).toMatchObject({ x: -30, vx: MOTHERSHIP_SPEED });
    expect(spawnMothership(scripted([0.5, 0]))).toMatchObject({ x: WIDTH + 30, vx: -MOTHERSHIP_SPEED });
  });

  it('crosses the field and then leaves', () => {
    const m = spawnMothership(scripted([0, 0]));
    expect(moveMothership(m, 0.1)).toBe(false);
    expect(m.x).toBeCloseTo(-30 + MOTHERSHIP_SPEED * 0.1);
    expect(moveMothership({ x: WIDTH + 39, vx: MOTHERSHIP_SPEED, points: 50 }, 0.1)).toBe(true);
    expect(moveMothership({ x: -39, vx: -MOTHERSHIP_SPEED, points: 50 }, 0.1)).toBe(true);
  });

  it('comes with a prize from the table', () => {
    expect(spawnMothership(scripted([0, 0])).points).toBe(MOTHERSHIP_POINTS[0]);
    expect(spawnMothership(scripted([0, 0.99])).points).toBe(MOTHERSHIP_POINTS[MOTHERSHIP_POINTS.length - 1]);
  });

  it('knows how long it still takes to leave', () => {
    for (const side of [0, 0.5]) {
      const m = spawnMothership(scripted([side, 0]));
      const ms = mothershipCrossing(m);
      expect(moveMothership(m, ms / 1000 - 0.01)).toBe(false);
      expect(moveMothership(m, 0.02)).toBe(true);
      expect(mothershipCrossing(m)).toBe(0);
    }
  });
});

describe('shields', () => {
  it('builds four identical bunkers, evenly spread', () => {
    const shields = buildShields();
    const w = SHIELD_SHAPE[0].length * SHIELD_CELL;
    shields.forEach((s, i) => expect(s.x + w / 2).toBeCloseTo(WIDTH * (0.2 + i * 0.2)));
    for (const sh of shields) {
      expect(sh.y).toBe(SHIELD_Y);
      expect(count(sh)).toBe(SHIELD_SHAPE.join('').split('#').length - 1);
      // The notch in the base is open.
      expect(sh.cells[9][8]).toBe(false);
    }
    // Each has its own cells.
    shields[0].cells[3][3] = false;
    expect(shields[1].cells[3][3]).toBe(true);
  });

  it('misses outside a shield, in its notch, and where a cell is already gone', () => {
    const shields = buildShields();
    const sh = shields[0];
    const before = shields.map(count);
    const none = scripted([]);
    expect(hitShield(shields, sh.x - 1, sh.y + 20, none)).toBe(false);
    expect(hitShield(shields, sh.x + 32, sh.y - 1, none)).toBe(false);
    expect(hitShield(shields, sh.x + 32, sh.y + 9 * SHIELD_CELL + 1, none)).toBe(false);
    expect(shields.map(count)).toEqual(before);
  });

  it('blasts a diamond crater, with one roll for each of the 25 cells around the hit', () => {
    const shields = buildShields();
    const sh = shields[1];
    const full = count(sh);
    // Rolls of 0.5 never widen the crater: 13 cells within two steps of the hit go.
    const dice = scripted(Array.from({ length: 25 }, () => 0.5));
    expect(hitShield(shields, sh.x + 8 * SHIELD_CELL + 1, sh.y + 4 * SHIELD_CELL + 1, dice)).toBe(true);
    expect(dice.rolls()).toBe(25);
    expect(count(sh)).toBe(full - 13);
    expect(sh.cells[4][8]).toBe(false);
    expect(sh.cells[2][8]).toBe(false);
    expect(sh.cells[3][7]).toBe(false);
    expect(sh.cells[2][7]).toBe(true);
    // The other shields are untouched.
    expect(count(shields[0])).toBe(full);
  });

  it('widens the crater by a step where the roll says so', () => {
    const shields = buildShields();
    const sh = shields[1];
    const full = count(sh);
    // Every roll widens: all 21 cells within three steps of the hit that the 5 by 5 box holds.
    expect(hitShield(shields, sh.x + 8 * SHIELD_CELL + 1, sh.y + 4 * SHIELD_CELL + 1, always(0))).toBe(true);
    expect(count(sh)).toBe(full - 21);
    expect(sh.cells[2][6]).toBe(true);
    expect(sh.cells[2][7]).toBe(false);
  });

  it('still takes 25 rolls for a hit on the edge, where part of the crater is off the shield', () => {
    const shields = buildShields();
    const sh = shields[0];
    const dice = scripted(Array.from({ length: 25 }, () => 0.5));
    expect(hitShield(shields, sh.x + 1, sh.y + 3 * SHIELD_CELL + 1, dice)).toBe(true);
    expect(dice.rolls()).toBe(25);
  });

  it('catches a fast shot that would step over the thin base of a shield', () => {
    const shields = buildShields();
    const sh = shields[2];
    const x = sh.x + 2 * SHIELD_CELL;
    // One frame carries the shot from well below the shield to well above it.
    const full = count(sh);
    expect(hitShieldBetween(shields, x, sh.y + 60, sh.y - 20, always(0.5))).toBe(true);
    // It stopped at the first cell it met, at the bottom, so the top row is intact.
    expect(count(sh)).toBeLessThan(full);
    expect(sh.cells[9][2]).toBe(false);
    expect(sh.cells[3][2]).toBe(true);
  });

  it('passes a shot that meets no cell without rolling', () => {
    const shields = buildShields();
    expect(hitShieldBetween(shields, 5, 500, 300, scripted([]))).toBe(false);
    // Up through the notch only as far as the notch goes.
    const sh = shields[0];
    expect(hitShieldBetween(shields, sh.x + 32, sh.y + 39, sh.y + 29, scripted([]))).toBe(false);
  });

  it('craters the same cells as the scene always has, so a Daily is unchanged', () => {
    // The crater as it was written in the scene before the rules moved here.
    const before = (shields: Shield[], x: number, y: number, dice: Dice): boolean => {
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
    };
    const a = { shields: buildShields(), dice: seeded('shields') };
    const b = { shields: buildShields(), dice: seeded('shields') };
    const aim = seeded('aim');
    for (let i = 0; i < 300; i++) {
      const x = aim.between(100, 700);
      const y = SHIELD_Y + aim.between(-4, 44);
      expect(hitShield(a.shields, x, y, a.dice)).toBe(before(b.shields, x, y, b.dice));
    }
    expect(a.shields).toEqual(b.shields);
    // Both took the same number of rolls.
    expect(a.dice.next()).toBe(b.dice.next());
  });

  it('lets aliens chew through the cells they cover', () => {
    const shields = buildShields();
    const sh = shields[0];
    const full = count(sh);
    // A box over the top left corner region: cell middles within 8 px across and 6 px down of (sh.x + 20, sh.y + 18).
    expect(eraseShieldBox(shields, { x: sh.x + 20, y: sh.y + 18, hw: 8, hh: 6 })).toBe(true);
    // Columns 3 to 6 (middles 14, 18, 22, 26) and rows 3 to 5 (middles 14, 18, 22).
    expect(count(sh)).toBe(full - 12);
    expect(sh.cells[4][4]).toBe(false);
    expect(sh.cells[2][4]).toBe(true);
    expect(eraseShieldBox(shields, { x: sh.x + 20, y: sh.y + 18, hw: 8, hh: 6 })).toBe(false);
    expect(eraseShieldBox(shields, { x: 5, y: 100, hw: 10, hh: 10 })).toBe(false);
  });
});

describe('the march clock', () => {
  /** The average time between steps over ten minutes of frames of `frameMs`. */
  function average(interval: number, frameMs: number): number {
    let timer = 0;
    let steps = 0;
    for (let t = 0; t < 600_000; t += frameMs) {
      timer += frameMs;
      if (timer < interval) continue;
      timer = stepRemainder(timer, interval);
      steps++;
    }
    return 600_000 / steps;
  }

  it.each([30, 60, 120, 144])('keeps its pace at %i Hz', (hz) => {
    for (const [left, wave] of [[55, 1], [5, 1], [1, 1], [1, 4], [1, 8]]) {
      const wanted = stepInterval(left, wave);
      expect(Math.abs(average(wanted, 1000 / hz) / wanted - 1), `${left} left, wave ${wave}`).toBeLessThan(0.02);
    }
  });

  it('does not make up the steps a long frame missed', () => {
    expect(stepRemainder(5000, 70)).toBeLessThan(70);
  });
});
