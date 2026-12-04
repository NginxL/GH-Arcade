import { CENTER_X, CENTER_Y, PAD_COUNT, PAD_OFFSET, PAD_SIZE, PAD_SLOP } from './config';

/** Where the four pads sit: a diamond around the core. No Phaser here. */

/** Unit offsets of pads 0 to 3: up, right, down, left. */
const DIRECTIONS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/** The center of a pad on screen. */
export function padCenter(pad: number): { x: number; y: number } {
  const [dx, dy] = DIRECTIONS[pad];
  return { x: CENTER_X + dx * PAD_OFFSET, y: CENTER_Y + dy * PAD_OFFSET };
}

/** The pad under a point (with a little slop around each), or null between pads. */
export function padAt(x: number, y: number): number | null {
  const reach = PAD_SIZE / 2 + PAD_SLOP;
  for (let pad = 0; pad < PAD_COUNT; pad++) {
    const c = padCenter(pad);
    if (Math.abs(x - c.x) <= reach && Math.abs(y - c.y) <= reach) return pad;
  }
  return null;
}
