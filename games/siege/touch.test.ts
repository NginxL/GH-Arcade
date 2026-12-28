import { describe, expect, it } from 'vitest';
import { WIDTH } from './config';
import { CannonFingers } from './touch';

const LEFT = WIDTH * 0.25;
const RIGHT = WIDTH * 0.75;

describe('CannonFingers', () => {
  it('lets any finger steer the one cannon in a solo game', () => {
    const fingers = new CannonFingers(false);
    expect(fingers.at(1)).toBeNull();
    fingers.down(1, RIGHT);
    fingers.move(1, LEFT);
    expect(fingers.at(1)).toBe(LEFT);
    fingers.up(1);
    expect(fingers.at(1)).toBeNull();
  });

  it('gives each half of the screen its own cannon in co-op, for two fingers at once', () => {
    const fingers = new CannonFingers(true);
    fingers.down(1, LEFT);
    fingers.down(2, RIGHT);
    expect([fingers.at(1), fingers.at(2)]).toEqual([LEFT, RIGHT]);
    fingers.up(1);
    expect([fingers.at(1), fingers.at(2)]).toEqual([null, RIGHT]);
  });

  it('keeps a finger with its player when it is dragged over the middle', () => {
    const fingers = new CannonFingers(true);
    fingers.down(1, LEFT);
    fingers.move(1, RIGHT);
    expect([fingers.at(1), fingers.at(2)]).toEqual([RIGHT, null]);
  });

  it('follows the newest finger of a player, and the older one again once that lifts', () => {
    const fingers = new CannonFingers(true);
    fingers.down(1, 10);
    fingers.down(2, 20);
    expect(fingers.at(1)).toBe(20);
    fingers.up(2);
    expect(fingers.at(1)).toBe(10);
  });

  it('ignores a finger that never went down on the field', () => {
    const fingers = new CannonFingers(true);
    fingers.move(3, LEFT);
    fingers.up(3);
    expect(fingers.at(1)).toBeNull();
  });
});
