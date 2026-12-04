import { describe, expect, it } from 'vitest';
import {
  BULLET_LIFE_S,
  BULLET_SPEED,
  DRAG_PER_SECOND,
  EXTRA_LIFE_EVERY,
  FIRST_WAVE_ROCKS,
  HEIGHT,
  MAX_SPEED,
  MAX_WAVE_ROCKS,
  ROCKS,
  type RockSize,
  SHIP_RADIUS,
  THRUST,
  TURN_SPEED,
  UFO_FIRST_WAVE,
  UFO_RADIUS,
  UFO_SPAWN_MS,
  UFO_SPEED,
  WIDTH,
} from './config';
import {
  beatInterval,
  type Bullet,
  bulletHitsRock,
  bulletHitsShip,
  bulletHitsUfo,
  earnsExtraLife,
  flyShip,
  hit,
  makeRock,
  moveBullet,
  moveRock,
  moveUfo,
  type Rock,
  rockPoints,
  rockSpeedScale,
  SAFE_SPAWN_DISTANCE,
  type Ship,
  shipBullet,
  shipHitsRock,
  shipHitsUfo,
  spawnUfo,
  splitSize,
  type Ufo,
  UFO_BULLET_LIFE_S,
  UFO_BULLET_SPEED,
  UFO_FIRST_SHOT_MS,
  ufoBullet,
  ufoMayCome,
  ufoSpread,
  ufoWait,
  warpSpot,
  waveRockCount,
  waveRockSpot,
  wrap,
} from './rules';
import { createRng, type Dice, diceFor } from '../../shared/rng';

const TAU = Math.PI * 2;
const CENTER = { x: WIDTH / 2, y: HEIGHT / 2 };

/** Seeded dice, as a Daily run has: the same `seed` gives the same rolls. */
const seeded = (seed: string): Dice => diceFor({ day: seed, past: false, rng: (part) => createRng(`${seed}:${part}`) })('test');

/** Dice that return the given 0..1 values in order, to pin down which roll feeds which choice. */
function scripted(values: number[]): Dice {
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
  };
}

const ship = (over: Partial<Ship> = {}): Ship => ({ ...CENTER, vx: 0, vy: 0, angle: -Math.PI / 2, ...over });
const rock = (over: Partial<Rock> = {}): Rock => ({ x: 100, y: 100, vx: 0, vy: 0, size: 3, angle: 0, spin: 0, shape: [], ...over });
const bullet = (over: Partial<Bullet> = {}): Bullet => ({ x: 0, y: 0, vx: 0, vy: 0, life: 1, hostile: false, ...over });
const ufo = (over: Partial<Ufo> = {}): Ufo => ({ x: 400, y: 300, vx: UFO_SPEED, vy: 0, fireIn: 0, wobble: 0, ...over });

describe('wrap and hit', () => {
  it('carries a body past an edge to the opposite one, margin included', () => {
    const b = { x: -13, y: HEIGHT + 13, vx: 0, vy: 0 };
    wrap(b, 12);
    expect(b).toMatchObject({ x: WIDTH + 11, y: -11 });
    const inside = { x: -12, y: 0, vx: 0, vy: 0 };
    wrap(inside, 12);
    expect(inside.x).toBe(-12);
  });

  it('counts circles as touching only when they overlap', () => {
    const a = { x: 0, y: 0, vx: 0, vy: 0 };
    expect(hit(a, 5, { ...a, x: 9.9 }, 5)).toBe(true);
    expect(hit(a, 5, { ...a, x: 10 }, 5)).toBe(false);
  });
});

describe('waves', () => {
  it('opens with one more rock each wave, up to the cap', () => {
    expect(waveRockCount(1)).toBe(FIRST_WAVE_ROCKS);
    expect(waveRockCount(2)).toBe(FIRST_WAVE_ROCKS + 1);
    expect(waveRockCount(8)).toBe(MAX_WAVE_ROCKS);
    expect(waveRockCount(50)).toBe(MAX_WAVE_ROCKS);
  });

  it('rolls a rock spot across first, then down', () => {
    expect(waveRockSpot(scripted([0, 0.999]), CENTER)).toEqual({ x: 0, y: HEIGHT });
  });

  it('moves a spot too close to the ship half the field over, without rolling again', () => {
    // Both rolls land on the ship in the middle; a third roll would throw.
    const spot = waveRockSpot(scripted([0.5, 0.5]), CENTER);
    expect(spot).toEqual({ x: (400 + WIDTH / 2) % WIDTH, y: (300 + HEIGHT / 2) % HEIGHT });
  });

  it('never starts a rock near the ship in the middle', () => {
    const dice = seeded('spots');
    for (let i = 0; i < 500; i++) {
      const { x, y } = waveRockSpot(dice, CENTER);
      expect(Math.hypot(x - CENTER.x, y - CENTER.y)).toBeGreaterThanOrEqual(SAFE_SPAWN_DISTANCE);
    }
  });

  it('speeds rocks up 4% a wave, to 32% at most', () => {
    expect(rockSpeedScale(1)).toBe(1);
    expect(rockSpeedScale(2)).toBeCloseTo(1.04);
    expect(rockSpeedScale(9)).toBeCloseTo(1.32);
    expect(rockSpeedScale(30)).toBeCloseTo(1.32);
  });
});

describe('makeRock', () => {
  it('rolls heading, speed, facing, spin and then the outline', () => {
    // Heading 0 (flying right), slowest speed, facing half a turn, no spin, then 15 outline points.
    const outline = Array.from({ length: 15 }, () => 0);
    const r = makeRock(10, 20, 3, 1, scripted([0, 0, 0.5, 0.5, ...outline]));
    expect(r).toMatchObject({ x: 10, y: 20, size: 3, vy: 0, spin: 0 });
    expect(r.vx).toBeCloseTo(ROCKS[3].speed[0]);
    expect(r.angle).toBeCloseTo(Math.PI);
    expect(r.shape).toEqual(outline.map(() => 0.72));
  });

  it('gives smaller rocks fewer outline points and keeps every roll in range', () => {
    const dice = seeded('rocks');
    for (const size of [1, 2, 3] as RockSize[]) {
      for (const wave of [1, 5, 20]) {
        const r = makeRock(0, 0, size, wave, dice);
        const v = Math.hypot(r.vx, r.vy) / rockSpeedScale(wave);
        expect(r.shape).toHaveLength(9 + size * 2);
        expect(v).toBeGreaterThanOrEqual(ROCKS[size].speed[0] - 1e-9);
        expect(v).toBeLessThan(ROCKS[size].speed[1] + 1e-9);
        expect(Math.abs(r.spin)).toBeLessThanOrEqual(1.2);
        for (const m of r.shape) expect(m >= 0.72 && m < 1.08).toBe(true);
      }
    }
  });

  it('draws exactly as the scene always has, so a Daily wave is unchanged', () => {
    // The rolls as they were written in the scene before the rules moved here.
    const before = (dice: Dice, wave: number): Rock[] => {
      const rocks: Rock[] = [];
      for (let i = 0; i < waveRockCount(wave); i++) {
        let x = dice.between(0, WIDTH);
        let y = dice.between(0, HEIGHT);
        if (Math.sqrt((x - CENTER.x) ** 2 + (y - CENTER.y) ** 2) < 220) {
          x = (x + WIDTH / 2) % WIDTH;
          y = (y + HEIGHT / 2) % HEIGHT;
        }
        const { speed } = ROCKS[3];
        const dir = dice.float(0, TAU);
        const v = dice.float(speed[0], speed[1]) * (1 + Math.min(wave - 1, 8) * 0.04);
        rocks.push({
          x,
          y,
          vx: Math.cos(dir) * v,
          vy: Math.sin(dir) * v,
          size: 3,
          angle: dice.float(0, TAU),
          spin: dice.float(-1.2, 1.2),
          shape: Array.from({ length: 15 }, () => dice.float(0.72, 1.08)),
        });
      }
      return rocks;
    };
    for (const wave of [1, 4, 12]) {
      const dice = seeded(`wave:${wave}`);
      const now: Rock[] = [];
      for (let i = 0; i < waveRockCount(wave); i++) {
        const { x, y } = waveRockSpot(dice, CENTER);
        now.push(makeRock(x, y, 3, wave, dice));
      }
      expect(now).toEqual(before(seeded(`wave:${wave}`), wave));
    }
  });
});

describe('rocks', () => {
  it('splits into the next size down, and the smallest leaves nothing', () => {
    expect(splitSize(3)).toBe(2);
    expect(splitSize(2)).toBe(1);
    expect(splitSize(1)).toBeNull();
  });

  it('scores more for smaller rocks', () => {
    expect([3, 2, 1].map((s) => rockPoints(s as RockSize))).toEqual([20, 50, 100]);
  });

  it('drifts, spins and wraps by its own radius', () => {
    const r = rock({ x: WIDTH + 40, vx: 100, spin: 2 });
    moveRock(r, 0.1);
    // 850 is past WIDTH + 44, so it comes back in on the left.
    expect(r.x).toBeCloseTo(850 - (WIDTH + 88));
    expect(r.angle).toBeCloseTo(0.2);
  });
});

describe('ship', () => {
  it('turns at the turn speed and coasts with drag', () => {
    const s = ship({ vx: 100 });
    flyShip(s, 1, false, 0.5);
    expect(s.angle).toBeCloseTo(-Math.PI / 2 + TURN_SPEED * 0.5);
    expect(s.vx).toBeCloseTo(100 * Math.pow(DRAG_PER_SECOND, 0.5));
    expect(s.x).toBeCloseTo(CENTER.x + s.vx * 0.5);
  });

  it('thrusts along its nose', () => {
    const s = ship({ angle: 0 });
    flyShip(s, 0, true, 0.1);
    expect(s.vx).toBeCloseTo(THRUST * 0.1 * Math.pow(DRAG_PER_SECOND, 0.1));
    expect(s.vy).toBeCloseTo(0);
  });

  it('never flies faster than the cap', () => {
    const s = ship({ vx: 3000, vy: 4000 });
    flyShip(s, 0, false, 0.001);
    expect(Math.hypot(s.vx, s.vy)).toBeCloseTo(MAX_SPEED);
    expect(s.vy / s.vx).toBeCloseTo(4 / 3);
  });

  it('wraps around the field', () => {
    const s = ship({ x: WIDTH + SHIP_RADIUS, vx: 200 });
    flyShip(s, 0, false, 0.1);
    // Past the right edge by more than its radius, so it comes back in on the left.
    expect(s.x).toBeCloseTo(WIDTH + SHIP_RADIUS + s.vx * 0.1 - (WIDTH + SHIP_RADIUS * 2));
    expect(s.x).toBeLessThan(SHIP_RADIUS);
  });

  it('fires from its nose, adding its own speed to the shot', () => {
    const b = shipBullet(ship({ angle: 0, vx: 50, vy: -20 }));
    expect(b).toEqual({ x: CENTER.x + SHIP_RADIUS, y: CENTER.y, vx: 50 + BULLET_SPEED, vy: -20, life: BULLET_LIFE_S, hostile: false });
  });

  it('ages a bullet as it flies', () => {
    const b = bullet({ vx: 100, life: 0.05 });
    moveBullet(b, 0.1);
    expect(b.x).toBeCloseTo(10);
    expect(b.life).toBeLessThanOrEqual(0);
  });

  it('warps to a spot inside the border, across rolled first', () => {
    expect(warpSpot(scripted([0, 0.999]))).toEqual({ x: 60, y: HEIGHT - 60 });
    expect(warpSpot(scripted([0.999, 0]))).toEqual({ x: WIDTH - 60, y: 60 });
  });
});

describe('saucer', () => {
  it('waits within the spawn window', () => {
    expect(ufoWait(scripted([0]))).toBe(UFO_SPAWN_MS[0]);
    expect(ufoWait(scripted([0.9999999]))).toBe(UFO_SPAWN_MS[1]);
  });

  it('only counts down from its first wave, while rocks remain and the wave is live', () => {
    expect(ufoMayCome(UFO_FIRST_WAVE, 3, false, false)).toBe(true);
    expect(ufoMayCome(UFO_FIRST_WAVE - 1, 3, false, false)).toBe(false);
    expect(ufoMayCome(UFO_FIRST_WAVE, 0, false, false)).toBe(false);
    expect(ufoMayCome(UFO_FIRST_WAVE, 3, true, false)).toBe(false);
    expect(ufoMayCome(UFO_FIRST_WAVE, 3, false, true)).toBe(false);
  });

  it('rolls its side first, then its height, and flies toward the far side', () => {
    const fromLeft = spawnUfo(3, scripted([0.49, 0]));
    expect(fromLeft).toMatchObject({ x: -UFO_RADIUS, y: 80, vy: 0, fireIn: UFO_FIRST_SHOT_MS, wobble: 0 });
    expect(fromLeft.vx).toBeCloseTo(UFO_SPEED * 1.09);
    const fromRight = spawnUfo(3, scripted([0.5, 0.9999999]));
    expect(fromRight).toMatchObject({ x: WIDTH + UFO_RADIUS, y: HEIGHT - 80 });
    expect(fromRight.vx).toBeCloseTo(-UFO_SPEED * 1.09);
  });

  it('stops getting faster after wave 10', () => {
    expect(spawnUfo(10, scripted([0, 0])).vx).toBeCloseTo(UFO_SPEED * 1.3);
    expect(spawnUfo(40, scripted([0, 0])).vx).toBeCloseTo(UFO_SPEED * 1.3);
  });

  it('weaves as it crosses and reports when it has left', () => {
    const u = ufo();
    expect(moveUfo(u, 0.1)).toBe(false);
    expect(u.x).toBeCloseTo(400 + UFO_SPEED * 0.1);
    expect(u.vy).toBeCloseTo(Math.sin(0.18) * 70);
    expect(moveUfo(ufo({ x: WIDTH + UFO_RADIUS * 2 }), 0.1)).toBe(true);
    expect(moveUfo(ufo({ x: -UFO_RADIUS * 2, vx: -UFO_SPEED }), 0.1)).toBe(true);
  });

  it('aims tighter in later waves, down to a floor', () => {
    expect(ufoSpread(3)).toBeCloseTo(0.38);
    expect(ufoSpread(9)).toBeCloseTo(0.14);
    expect(ufoSpread(10)).toBe(0.12);
    expect(ufoSpread(99)).toBe(0.12);
  });

  it('shoots at the ship, off by the rolled spread', () => {
    const u = ufo({ x: 100, y: 300 });
    // A middle roll is dead on: the ship is straight to the right.
    const straight = ufoBullet(u, { x: 500, y: 300 }, 3, scripted([0.5]));
    expect(straight).toMatchObject({ x: 100, y: 300, life: UFO_BULLET_LIFE_S, hostile: true });
    expect(straight.vx).toBeCloseTo(UFO_BULLET_SPEED);
    expect(straight.vy).toBeCloseTo(0);
    // The lowest roll is a full spread to one side.
    const wide = ufoBullet(u, { x: 500, y: 300 }, 3, scripted([0]));
    expect(Math.atan2(wide.vy, wide.vx)).toBeCloseTo(-ufoSpread(3));
  });
});

describe('hits', () => {
  it('lets either side break a rock, a little inside its outline', () => {
    const r = rock({ size: 2 });
    const edge = ROCKS[2].radius * 0.92 + 2;
    expect(bulletHitsRock(bullet({ x: 100 + edge - 0.1, y: 100 }), r)).toBe(true);
    expect(bulletHitsRock(bullet({ x: 100 + edge + 0.1, y: 100 }), r)).toBe(false);
    expect(bulletHitsRock(bullet({ x: 100, y: 100, hostile: true }), r)).toBe(true);
  });

  it('only lets the ship shoot the saucer, and only the saucer shoot the ship', () => {
    const u = ufo();
    expect(bulletHitsUfo(bullet({ x: 400, y: 300 }), u)).toBe(true);
    expect(bulletHitsUfo(bullet({ x: 400, y: 300, hostile: true }), u)).toBe(false);
    expect(bulletHitsUfo(bullet({ x: 400 + UFO_RADIUS + 2, y: 300 }), u)).toBe(false);

    const s = ship();
    expect(bulletHitsShip(bullet({ ...CENTER, hostile: true }), s)).toBe(true);
    expect(bulletHitsShip(bullet({ ...CENTER }), s)).toBe(false);
    expect(bulletHitsShip(bullet({ x: CENTER.x + SHIP_RADIUS * 0.8 + 2, y: CENTER.y, hostile: true }), s)).toBe(false);
  });

  it('crashes the ship into rocks and the saucer', () => {
    const s = ship();
    const reach = SHIP_RADIUS * 0.8 + ROCKS[1].radius * 0.85;
    expect(shipHitsRock(s, rock({ size: 1, x: CENTER.x + reach - 0.1, y: CENTER.y }))).toBe(true);
    expect(shipHitsRock(s, rock({ size: 1, x: CENTER.x + reach + 0.1, y: CENTER.y }))).toBe(false);
    expect(shipHitsUfo(s, ufo({ x: CENTER.x + SHIP_RADIUS + UFO_RADIUS - 0.1, y: CENTER.y }))).toBe(true);
    expect(shipHitsUfo(s, ufo({ x: CENTER.x + SHIP_RADIUS + UFO_RADIUS, y: CENTER.y }))).toBe(false);
  });
});

describe('score and heartbeat', () => {
  it('earns a life on reaching the mark', () => {
    expect(earnsExtraLife(EXTRA_LIFE_EVERY - 20, EXTRA_LIFE_EVERY)).toBe(false);
    expect(earnsExtraLife(EXTRA_LIFE_EVERY, EXTRA_LIFE_EVERY)).toBe(true);
  });

  it('beats faster as the wave thins out', () => {
    expect(beatInterval(12, 4)).toBe(900);
    expect(beatInterval(40, 4)).toBe(900);
    expect(beatInterval(6, 4)).toBe(575);
    expect(beatInterval(1, 4)).toBeLessThan(beatInterval(2, 4));
  });
});
