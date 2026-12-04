import { describe, expect, it } from 'vitest';
import {
  BALL_R,
  BALL_SAVE_TIME,
  BALLS,
  BUMPER_KICK,
  FLIPPER_LEN,
  FLIPPER_R,
  FLIPPER_REST,
  FLIPPER_SPEED,
  FLIPPER_UP,
  GRAVITY,
  HEIGHT,
  LAUNCH_MAX,
  LAUNCH_MIN,
  MAX_MULTIPLIER,
  MAX_SPEED,
  PLUNGE_CHARGE_TIME,
  SUBSTEPS,
} from './config';
import {
  backOnPlunger,
  type Ball,
  ballNumber,
  ballSaveOn,
  BOUNCE,
  capSpeed,
  chargePlunger,
  collideCircle,
  collideFlipper,
  collideSegment,
  drained,
  fall,
  type Flipper,
  flipperAngle,
  flipperTip,
  kickAway,
  launchSpeed,
  nextMultiplier,
  offCooldown,
  overLane,
  resolve,
  SAVE_USED,
  saveUntilAfterLaunch,
  scoreGain,
  SOFT_CONTACT,
  swingFlipper,
} from './rules';
import { TABLES } from './table';

const ball = (over: Partial<Ball> = {}): Ball => ({ x: 0, y: 0, vx: 0, vy: 0, ...over });
const flipper = (over: Partial<Flipper> = {}): Flipper => ({ pivot: { x: 300, y: 500 }, side: 1, angle: FLIPPER_REST, omega: 0, held: false, ...over });
/** A level floor from x 0 to 200 at y 100. */
const FLOOR = { a: { x: 0, y: 100 }, b: { x: 200, y: 100 } };

describe('falling', () => {
  it('speeds up under gravity and moves with the new speed', () => {
    const b = ball({ vx: 100 });
    fall(b, 0.01);
    expect(b.vy).toBeCloseTo(GRAVITY * 0.01);
    expect(b.x).toBeCloseTo(1);
    expect(b.y).toBeCloseTo(GRAVITY * 0.01 * 0.01);
  });

  it('holds the ball to its top speed without turning it', () => {
    const b = ball({ vx: 3000, vy: -4000 });
    capSpeed(b);
    expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(MAX_SPEED);
    expect(b.vy / b.vx).toBeCloseTo(-4 / 3);
    const slow = ball({ vx: 300, vy: 400 });
    capSpeed(slow);
    expect(slow).toMatchObject({ vx: 300, vy: 400 });
  });
});

describe('resolve', () => {
  it('leaves a ball that is clear alone', () => {
    const b = ball({ x: 20, y: 0, vx: -100 });
    expect(resolve(b, 0, 0, 20, 0.5)).toBeNull();
    expect(b).toEqual({ x: 20, y: 0, vx: -100, vy: 0 });
  });

  it('pushes an approaching ball out and bounces it, reporting the closing speed', () => {
    const b = ball({ x: 15, y: 0, vx: -200, vy: 50 });
    const hit = resolve(b, 0, 0, 20, 0.5);
    expect(hit).toEqual({ nx: 1, ny: 0, impact: 200 });
    expect(b.x).toBe(20);
    // The speed along the normal is turned round and halved; the speed across it is kept.
    expect(b.vx).toBeCloseTo(100);
    expect(b.vy).toBe(50);
  });

  it('pushes out a ball that is already leaving, without changing its speed', () => {
    const b = ball({ x: 15, y: 0, vx: 200 });
    expect(resolve(b, 0, 0, 20, 0.5)).toBeNull();
    expect(b).toMatchObject({ x: 20, vx: 200 });
  });

  it('stops a soft contact dead instead of bouncing it', () => {
    const b = ball({ x: 15, y: 0, vx: -(SOFT_CONTACT - 1) });
    expect(resolve(b, 0, 0, 20, 0.5)?.impact).toBe(SOFT_CONTACT - 1);
    expect(b.vx).toBeCloseTo(0);
    const firm = ball({ x: 15, y: 0, vx: -SOFT_CONTACT });
    resolve(firm, 0, 0, 20, 0.5);
    expect(firm.vx).toBeCloseTo(SOFT_CONTACT * 0.5);
  });

  it('measures the approach against a moving surface, which adds its speed to the bounce', () => {
    // The ball is still, and the surface comes at it at 300.
    const b = ball({ x: 15, y: 0 });
    const hit = resolve(b, 0, 0, 20, 0, { x: 300, y: 0 });
    expect(hit?.impact).toBe(300);
    expect(b.vx).toBeCloseTo(300);
  });

  it('still has a way out for a ball exactly on the point', () => {
    const b = ball({ vx: 10 });
    resolve(b, 0, 0, 20, 0.5);
    expect(Number.isFinite(b.x) && Number.isFinite(b.y)).toBe(true);
  });
});

describe('walls and posts', () => {
  it('bounces off the face of a segment', () => {
    const b = ball({ x: 100, y: 100 - BALL_R + 2, vy: 400 });
    const hit = collideSegment(b, FLOOR, 0, BOUNCE.wall);
    expect(hit).toMatchObject({ nx: 0, ny: -1, impact: 400 });
    expect(b.y).toBeCloseTo(100 - BALL_R);
    expect(b.vy).toBeCloseTo(-400 * BOUNCE.wall);
  });

  it('treats the end of a segment as a rounded corner', () => {
    // Past the right end, level with it: pushed straight out sideways.
    const b = ball({ x: 200 + BALL_R - 2, y: 100, vx: -300 });
    const hit = collideSegment(b, FLOOR, 0, BOUNCE.wall);
    expect(hit).toMatchObject({ nx: 1, ny: 0 });
    expect(b.x).toBeCloseTo(200 + BALL_R);
    expect(collideSegment(ball({ x: 200 + BALL_R, y: 100, vx: -300 }), FLOOR, 0, BOUNCE.wall)).toBeNull();
  });

  it('reaches further for a thick segment', () => {
    const at = () => ball({ x: 100, y: 100 - BALL_R - 2, vy: 400 });
    expect(collideSegment(at(), FLOOR, 0, 0.4)).toBeNull();
    expect(collideSegment(at(), FLOOR, 3, 0.4)).not.toBeNull();
  });

  it('bounces off a round post along the line between centres', () => {
    const post = { x: 50, y: 50 };
    const b = ball({ x: 50, y: 50 - 6 - BALL_R + 1, vy: 300 });
    const hit = collideCircle(b, post, 6, BOUNCE.post);
    expect(hit).toMatchObject({ nx: 0, ny: -1, impact: 300 });
    expect(b.vy).toBeCloseTo(-150);
    expect(collideCircle(ball({ x: 50, y: 50 - 6 - BALL_R, vy: 300 }), post, 6, BOUNCE.post)).toBeNull();
  });

  it('kicks the ball away at least as fast as the kicker is strong', () => {
    const hit = { nx: 0, ny: -1, impact: 200 };
    const slow = ball({ vx: 40, vy: -100 });
    kickAway(slow, hit, BUMPER_KICK);
    expect(slow).toMatchObject({ vx: 40, vy: -BUMPER_KICK });
    // Already leaving faster: left alone.
    const fast = ball({ vy: -900 });
    kickAway(fast, hit, BUMPER_KICK);
    expect(fast.vy).toBe(-900);
  });

  it('senses the ball over a lane when they overlap', () => {
    const lane = { x: 300, y: 80, r: 7 };
    expect(overLane(ball({ x: 300 + 7 + BALL_R - 0.1, y: 80 }), lane)).toBe(true);
    expect(overLane(ball({ x: 300 + 7 + BALL_R, y: 80 }), lane)).toBe(false);
  });
});

describe('flippers', () => {
  it('mirrors the right flipper', () => {
    expect(flipperAngle(1, false)).toBe(FLIPPER_REST);
    expect(flipperAngle(1, true)).toBe(FLIPPER_UP);
    expect(flipperAngle(-1, false)).toBeCloseTo(Math.PI - FLIPPER_REST);
    expect(flipperAngle(-1, true)).toBeCloseTo(Math.PI - FLIPPER_UP);
  });

  it('swings up at the flipper speed and stops when raised', () => {
    const f = flipper({ held: true });
    const h = 0.001;
    swingFlipper(f, h);
    expect(f.angle).toBeCloseTo(FLIPPER_REST - FLIPPER_SPEED * h);
    expect(f.omega).toBeCloseTo(-FLIPPER_SPEED);
    for (let i = 0; i < 200; i++) swingFlipper(f, h);
    expect(f.angle).toBeCloseTo(FLIPPER_UP);
    expect(f.omega).toBeCloseTo(0);
  });

  it('falls back to rest when let go', () => {
    const f = flipper({ angle: FLIPPER_UP });
    swingFlipper(f, 0.001);
    expect(f.omega).toBeCloseTo(FLIPPER_SPEED);
    for (let i = 0; i < 200; i++) swingFlipper(f, 0.001);
    expect(f.angle).toBeCloseTo(FLIPPER_REST);
  });

  it('has its tip a flipper length from the pivot', () => {
    const tip = flipperTip(flipper({ angle: 0 }));
    expect(tip).toEqual({ x: 300 + FLIPPER_LEN, y: 500 });
  });

  it('hits a ball harder near the tip of a swinging flipper than near the pivot', () => {
    // A level flipper swinging up (the tip moving up the screen), with a still ball resting on it.
    const shot = (along: number): Ball => {
      const f = flipper({ angle: 0, omega: -FLIPPER_SPEED });
      const b = ball({ x: 300 + along, y: 500 - FLIPPER_R - BALL_R + 1 });
      expect(collideFlipper(b, f)).not.toBeNull();
      return b;
    };
    const near = shot(10);
    const far = shot(55);
    expect(far.vy).toBeLessThan(near.vy);
    expect(near.vy).toBeLessThan(0);
    // The surface there moves up at omega times the distance, and the bounce adds a little.
    expect(far.vy).toBeCloseTo(-FLIPPER_SPEED * 55 * (1 + BOUNCE.flipper));
  });

  it('lets a ball settle on a flipper at rest', () => {
    const f = flipper({ angle: 0 });
    const b = ball({ x: 330, y: 500 - FLIPPER_R - BALL_R + 0.5, vy: 30 });
    collideFlipper(b, f);
    expect(b.vy).toBeCloseTo(0);
    expect(b.y).toBeCloseTo(500 - FLIPPER_R - BALL_R);
  });
});

describe('plunger, ball out and ball save', () => {
  it('charges to full in the charge time and no further', () => {
    expect(chargePlunger(0, PLUNGE_CHARGE_TIME / 4)).toBeCloseTo(0.25);
    expect(chargePlunger(0.9, PLUNGE_CHARGE_TIME)).toBe(1);
  });

  it('launches faster the longer it was held', () => {
    expect(launchSpeed(0)).toBe(LAUNCH_MIN);
    expect(launchSpeed(1)).toBe(LAUNCH_MAX);
    expect(launchSpeed(0.5)).toBe((LAUNCH_MIN + LAUNCH_MAX) / 2);
  });

  it('arms the ball save at launch, once per ball', () => {
    expect(saveUntilAfterLaunch(0, 5000)).toBe(5000 + BALL_SAVE_TIME * 1000);
    // Launched again after falling back down the lane: the save starts over.
    expect(saveUntilAfterLaunch(9000, 6000)).toBe(6000 + BALL_SAVE_TIME * 1000);
    // But not once it has been used.
    expect(saveUntilAfterLaunch(SAVE_USED, 6000)).toBe(SAVE_USED);
  });

  it('saves a ball only inside the window', () => {
    expect(ballSaveOn(7999, 8000)).toBe(true);
    expect(ballSaveOn(8000, 8000)).toBe(false);
    expect(ballSaveOn(100, SAVE_USED)).toBe(false);
    expect(ballSaveOn(0, 0)).toBe(false);
  });

  it('sets a ball back on the plunger when it falls down the launch lane', () => {
    for (const table of TABLES) {
      const inLane = { x: table.laneX, y: table.plungerY + 1 };
      expect(backOnPlunger(ball({ ...inLane, vy: 50 }), table)).toBe(true);
      // Still on its way up, above the plunger, or on the playfield side of the divider.
      expect(backOnPlunger(ball({ ...inLane, vy: -50 }), table)).toBe(false);
      expect(backOnPlunger(ball({ x: table.laneX, y: table.plungerY, vy: 50 }), table)).toBe(false);
      expect(backOnPlunger(ball({ x: table.laneInner, y: table.plungerY + 1, vy: 50 }), table)).toBe(false);
    }
  });

  it('drains once the ball is well below the table', () => {
    expect(drained(ball({ y: HEIGHT + 19 }))).toBe(false);
    expect(drained(ball({ y: HEIGHT + 20 }))).toBe(true);
  });

  it('numbers the ball in play', () => {
    expect(ballNumber(BALLS)).toBe(1);
    expect(ballNumber(1)).toBe(BALLS);
    // After the last ball has drained the display stays on it.
    expect(ballNumber(0)).toBe(BALLS);
  });
});

describe('scoring', () => {
  it('multiplies every score', () => {
    expect(scoreGain(250, 1)).toBe(250);
    expect(scoreGain(1500, 4)).toBe(6000);
  });

  it('raises the multiplier one step at a time, up to the cap', () => {
    expect(nextMultiplier(1)).toBe(2);
    expect(nextMultiplier(MAX_MULTIPLIER - 1)).toBe(MAX_MULTIPLIER);
    expect(nextMultiplier(MAX_MULTIPLIER)).toBe(MAX_MULTIPLIER);
  });

  it('pays an element once per touch', () => {
    expect(offCooldown(undefined, 0, 80)).toBe(true);
    expect(offCooldown(1000, 1079, 80)).toBe(false);
    expect(offCooldown(1000, 1080, 80)).toBe(true);
    // A drop target has no cooldown.
    expect(offCooldown(1000, 1000, 0)).toBe(true);
  });
});

describe('on a table', () => {
  /** One frame of the ball against the plain walls only, as the scene steps it. */
  const frame = (b: Ball, table: (typeof TABLES)[number], dt: number): void => {
    const h = dt / SUBSTEPS;
    for (let i = 0; i < SUBSTEPS; i++) {
      fall(b, h);
      for (const w of table.walls) collideSegment(b, w, 0, BOUNCE.wall);
      capSpeed(b);
    }
  };

  it('keeps a full-power launch inside the walls and turns it back into play', () => {
    for (const table of TABLES) {
      const b = ball({ x: table.laneX, y: table.plungerY, vy: -launchSpeed(1) });
      let enteredPlay = false;
      for (let i = 0; i < 240 && !enteredPlay; i++) {
        frame(b, table, 1 / 60);
        expect(b.x).toBeGreaterThan(table.leftWallX);
        expect(b.x).toBeLessThan(table.laneInner + 40);
        expect(b.y).toBeGreaterThan(0);
        if (b.x < table.laneInner - BALL_R) enteredPlay = true;
      }
      expect(enteredPlay).toBe(true);
    }
  });
});
