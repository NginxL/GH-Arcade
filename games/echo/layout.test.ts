import { describe, expect, it } from 'vitest';
import { CENTER_X, CENTER_Y, HEIGHT, PAD_COUNT, PAD_OFFSET, PAD_SIZE, PAD_SLOP, PADS, RING_RADIUS, WIDTH } from './config';
import { padAt, padCenter } from './layout';

describe('padCenter', () => {
  it('puts each pad on its side of the core', () => {
    expect(padCenter(PADS.indexOf('up'))).toEqual({ x: CENTER_X, y: CENTER_Y - PAD_OFFSET });
    expect(padCenter(PADS.indexOf('right'))).toEqual({ x: CENTER_X + PAD_OFFSET, y: CENTER_Y });
    expect(padCenter(PADS.indexOf('down'))).toEqual({ x: CENTER_X, y: CENTER_Y + PAD_OFFSET });
    expect(padCenter(PADS.indexOf('left'))).toEqual({ x: CENTER_X - PAD_OFFSET, y: CENTER_Y });
  });

  it('keeps every pad on screen and clear of the timing ring', () => {
    const half = PAD_SIZE / 2;
    for (let pad = 0; pad < PAD_COUNT; pad++) {
      const { x, y } = padCenter(pad);
      expect(x - half).toBeGreaterThan(0);
      expect(x + half).toBeLessThan(WIDTH);
      expect(y - half).toBeGreaterThan(0);
      expect(y + half).toBeLessThan(HEIGHT);
    }
    expect(PAD_OFFSET - half - PAD_SLOP).toBeGreaterThan(RING_RADIUS);
  });
});

describe('padAt', () => {
  it('finds the pad under its own center', () => {
    for (let pad = 0; pad < PAD_COUNT; pad++) {
      const { x, y } = padCenter(pad);
      expect(padAt(x, y)).toBe(pad);
    }
  });

  it('counts the whole pad and a little around it', () => {
    const { x, y } = padCenter(1);
    const half = PAD_SIZE / 2;
    expect(padAt(x + half, y + half)).toBe(1);
    expect(padAt(x - half - PAD_SLOP, y)).toBe(1);
    expect(padAt(x - half - PAD_SLOP - 1, y)).toBeNull();
  });

  it('is nothing on the core or in the corners', () => {
    expect(padAt(CENTER_X, CENTER_Y)).toBeNull();
    expect(padAt(CENTER_X + PAD_OFFSET, CENTER_Y - PAD_OFFSET)).toBeNull();
    expect(padAt(5, 5)).toBeNull();
    expect(padAt(WIDTH - 5, HEIGHT - 5)).toBeNull();
  });

  it('never has two pads claim one point', () => {
    for (let x = 0; x <= WIDTH; x += 8) {
      for (let y = 0; y <= HEIGHT; y += 8) {
        let hits = 0;
        const reach = PAD_SIZE / 2 + PAD_SLOP;
        for (let pad = 0; pad < PAD_COUNT; pad++) {
          const c = padCenter(pad);
          if (Math.abs(x - c.x) <= reach && Math.abs(y - c.y) <= reach) hits++;
        }
        expect(hits).toBeLessThanOrEqual(1);
      }
    }
  });
});
