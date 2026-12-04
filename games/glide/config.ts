export const GAME_ID = 'glide';

export const WIDTH = 800;
export const HEIGHT = 600;

// ---------------------------------------------------------------- glider

/** The glider stays at this screen x; the cavern scrolls past. */
export const PLAYER_X = 200;
/** Radius of the glider's hit circle. The drawn glider is a little larger, so near misses feel fair. */
export const GLIDER_RADIUS = 8;
/** Downward pull in pixels per second squared. */
export const GRAVITY = 1050;
/** Upward push while the button is held, before gravity is taken off. */
export const THRUST = 2350;
/** Fastest the glider climbs or sinks, in pixels per second. */
export const MAX_VY = 400;
/** The glider holds level this far into a run (or until the first thrust), so nobody sinks before they are ready. */
export const HOVER_DISTANCE = 300;

// ---------------------------------------------------------------- speed

export const START_SPEED = 250;
export const MAX_SPEED = 470;
/** Scroll speed gained per second of flying. */
export const ACCELERATION = 4;

// ---------------------------------------------------------------- cavern

/** Horizontal distance between two cavern nodes; walls run straight from node to node. */
export const SEGMENT = 80;
/** Nodes per generated chunk. Obstacles sit at fixed slots inside a chunk, so their approach ramps never overlap. */
export const CHUNK_NODES = 10;
/** The ceiling never rises above this y, and the floor never drops below CAVE_BOTTOM. */
export const CAVE_TOP = 64;
export const CAVE_BOTTOM = 578;
/** Tunnel height at the start, and the narrowest it ever gets. */
export const START_GAP = 320;
export const MIN_GAP = 176;
/** Extra height a stretch of tunnel may have over the height for its distance. */
export const GAP_WOBBLE = 46;
/** Distance over which the tunnel narrows from START_GAP to MIN_GAP. */
export const NARROW_DISTANCE = 36000;
/** The first nodes are level and wide, as a runway. */
export const RUNWAY_NODES = 8;
/** Steepest a wall may ever be (rise over run), however slow the scroll. */
export const MAX_SLOPE = 0.5;
/** A wall may ask for at most this share of the glider's top vertical speed at the scroll speed there. */
export const WALL_FOLLOW = 0.42;
/** The orb line (the suggested route, which weaves past obstacles) may ask for at most this share. */
export const PATH_FOLLOW = 0.7;

// ---------------------------------------------------------------- obstacles

/** Every obstacle leaves a lane at least this tall beside it. */
export const CLEAR_LANE = 112;
/** Obstacles thinner than this are not worth placing. */
export const MIN_OBSTACLE = 30;
/** Distance at which each kind of obstacle starts to appear. */
export const SPIKES_FROM = 2400;
export const BLOCKS_FROM = 7000;
export const GATES_FROM = 13000;
/** Chance that an obstacle slot is used: OBSTACLE_CHANCE_START at SPIKES_FROM, rising to OBSTACLE_CHANCE_END by NARROW_DISTANCE. */
export const OBSTACLE_CHANCE_START = 0.45;
export const OBSTACLE_CHANCE_END = 0.9;
/** A gate slides through one full cycle every this many pixels flown. */
export const GATE_CYCLE = 620;

// ---------------------------------------------------------------- orbs and score

/** Horizontal distance between two orbs in a row. */
export const ORB_SPACING = 40;
/** An orb is picked up when the glider's centre comes this close to it. */
export const ORB_REACH = 24;
/** An orb this far behind the glider has been missed. */
export const ORB_MISS_BEHIND = 34;
export const ORB_POINTS = 10;
/** Consecutive orbs needed for each step of the multiplier. */
export const ORBS_PER_STEP = 5;
export const MAX_MULTIPLIER = 8;
/** Pixels flown per metre shown on the HUD (one metre is one point). */
export const PX_PER_METRE = 10;

/** How often the HUD text is refreshed. */
export const HUD_REFRESH_MS = 100;
/** Gap between two engine ticks while thrusting. */
export const ENGINE_TICK_MS = 85;
/** How long the crash plays before the game-over screen. */
export const END_DELAY_MS = 1300;
