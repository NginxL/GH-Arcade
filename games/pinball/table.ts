/**
 * Table layouts. On every table the playfield spans x 200..560 under an arched top; the launch lane
 * runs up the right side (x 560..590) and the arch bends a launched ball back into play. No Phaser here.
 */
export interface Point {
  x: number;
  y: number;
}

export interface Segment {
  a: Point;
  b: Point;
}

export interface Circle extends Point {
  r: number;
}

/** One table: where everything on it sits. The scene takes the one in play from the menu. */
export interface Table {
  /** Names the table in the scene's start data. */
  id: string;
  /** Its name on the menu. */
  label: string;
  /** Left edge of the playfield; the launch lane divider (`laneInner`) is its right edge. */
  leftWallX: number;
  /** Centre line of the launch lane, where the ball waits on the plunger. */
  laneX: number;
  /** The launch lane divider. */
  laneInner: number;
  plungerY: number;
  /**
   * Plain walls: the left wall first, then the arch, then the outer wall of the launch lane, then
   * the launch lane divider, the guides that feed the flippers and anything else.
   */
  walls: Segment[];
  /** Slingshot faces, which kick the ball back up and across. */
  slings: Segment[];
  /** Left flipper, then right. */
  flipperPivots: Point[];
  bumpers: Circle[];
  /** Small posts dividing the top lanes. */
  posts: Circle[];
  /** Rollover sensors in the top lanes; lighting all three raises the multiplier. */
  lanes: Circle[];
  /** Drop-target bank on the left wall. */
  targets: Segment[];
  /** Standup targets on the right wall; they never drop. */
  standups: Segment[];
}

const LEFT_WALL_X = 200;
const LANE_X = 575;
const LANE_INNER = 560;
const LANE_OUTER = 590;
const PLUNGER_Y = 556;
/** Both shoulders of the arch turn about this x, halfway between the left wall and the lane's outer wall. */
const ARCH_X = (LEFT_WALL_X + LANE_OUTER) / 2;
const ARCH_TOP = 20;

/**
 * The arched top, from the left wall round to the launch lane's outer wall. It meets the left wall
 * at `leftY` and the outer wall at `rightY`, and peaks at ARCH_TOP in between; with the two equal it
 * is half a circle, otherwise each side is a quarter of its own ellipse.
 */
function arch(steps: number, leftY: number, rightY: number): Segment[] {
  const out: Segment[] = [];
  let prev: Point | null = null;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI + (Math.PI * i) / steps;
    const cy = i * 2 <= steps ? leftY : rightY;
    const p = { x: ARCH_X + (ARCH_X - LEFT_WALL_X) * Math.cos(a), y: cy + (cy - ARCH_TOP) * Math.sin(a) };
    if (prev) out.push({ a: prev, b: p });
    prev = p;
  }
  return out;
}

const seg = (ax: number, ay: number, bx: number, by: number): Segment => ({ a: { x: ax, y: ay }, b: { x: bx, y: by } });

const FRAME = { leftWallX: LEFT_WALL_X, laneX: LANE_X, laneInner: LANE_INNER, plungerY: PLUNGER_Y };

/** Both tables keep the flippers and the guides that feed them in the same place. */
const FLIPPER_PIVOTS: Point[] = [
  { x: 300, y: 535 },
  { x: 460, y: 535 },
];
// The inlane guides end on the flippers' top surface, so a rolling ball flows onto the flipper instead of wedging at the pivot.
const GUIDES: Segment[] = [seg(LEFT_WALL_X, 460, 303.5, 529), seg(LANE_INNER, 460, 456.5, 529)];

/** The first table: a round arch, a triangle of bumpers under three lanes at the very top. */
const CLASSIC: Table = {
  id: 'classic',
  label: 'CLASSIC',
  ...FRAME,
  walls: [
    seg(LEFT_WALL_X, 460, LEFT_WALL_X, 215),
    ...arch(24, 215, 215),
    seg(LANE_OUTER, 215, LANE_OUTER, 610),
    seg(LANE_INNER, 240, LANE_INNER, 610),
    ...GUIDES,
    // Slingshot backs; their kicking faces are in `slings`.
    seg(240, 395, 240, 450),
    seg(240, 450, 285, 480),
    seg(520, 395, 520, 450),
    seg(520, 450, 475, 480),
  ],
  slings: [seg(285, 480, 240, 395), seg(520, 395, 475, 480)],
  flipperPivots: FLIPPER_PIVOTS,
  bumpers: [
    { x: 320, y: 205, r: 22 },
    { x: 440, y: 205, r: 22 },
    { x: 380, y: 275, r: 22 },
  ],
  posts: [
    { x: 367, y: 78, r: 5 },
    { x: 423, y: 78, r: 5 },
  ],
  lanes: [
    { x: 340, y: 84, r: 10 },
    { x: 395, y: 74, r: 10 },
    { x: 450, y: 84, r: 10 },
  ],
  targets: [seg(207, 262, 207, 288), seg(207, 298, 207, 324), seg(207, 334, 207, 360)],
  standups: [seg(553, 300, 553, 326), seg(553, 336, 553, 362)],
};

/**
 * The second table: the arch drops to a high left shoulder, the lanes climb a slope beneath it, the
 * bumpers step down the table from right to left, and a roof over the middle sheds a falling ball to
 * one slingshot or the other. It has the same parts worth the same points as the first table, so
 * the two share one best score.
 */
const CASCADE: Table = {
  id: 'cascade',
  label: 'CASCADE',
  ...FRAME,
  walls: [
    seg(LEFT_WALL_X, 460, LEFT_WALL_X, 150),
    ...arch(24, 150, 215),
    seg(LANE_OUTER, 215, LANE_OUTER, 610),
    seg(LANE_INNER, 240, LANE_INNER, 610),
    ...GUIDES,
    // Slingshot backs; their kicking faces are in `slings`.
    seg(250, 410, 250, 452),
    seg(250, 452, 290, 478),
    seg(510, 410, 510, 452),
    seg(510, 452, 470, 478),
    // The roof over the middle: two slopes that part at the top, so nothing can come to rest on it.
    seg(380, 376, 350, 398),
    seg(380, 376, 410, 398),
  ],
  slings: [seg(290, 478, 250, 410), seg(510, 410, 470, 478)],
  flipperPivots: FLIPPER_PIVOTS,
  bumpers: [
    { x: 465, y: 185, r: 22 },
    { x: 385, y: 250, r: 22 },
    { x: 305, y: 315, r: 22 },
  ],
  posts: [
    { x: 325, y: 112, r: 5 },
    { x: 375, y: 92, r: 5 },
  ],
  lanes: [
    { x: 300, y: 130, r: 10 },
    { x: 350, y: 105, r: 10 },
    { x: 400, y: 90, r: 10 },
  ],
  targets: [seg(207, 196, 207, 222), seg(207, 232, 207, 258), seg(207, 268, 207, 294)],
  standups: [seg(553, 268, 553, 294), seg(553, 304, 553, 330)],
};

/** Every table, in the order the menu offers them. */
export const TABLES: readonly Table[] = [CLASSIC, CASCADE];

/** The table a scene's start data names, or the first one when it names none (or one that is not there). */
export function tableFor(id: unknown): Table {
  return TABLES.find((t) => t.id === id) ?? TABLES[0];
}
