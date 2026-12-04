export const GAME_ID = 'guard';

export const WIDTH = 800;
export const HEIGHT = 600;

// ---------------------------------------------------------------- field

/** The ground line the domes sit on. Anything that reaches it has landed. */
export const GROUND_Y = 548;
/** Where the five domes stand, left to right. The spire rises behind the middle one. */
export const DOME_XS = [80, 240, 400, 560, 720] as const;
export const DOME_COUNT = DOME_XS.length;
export const DOME_RADIUS = 28;
/** A threat that lands within this distance of a dome's center destroys it. */
export const DOME_HIT_RADIUS = 34;

export const TOWER_X = 400;
/** The emitter at the top of the spire: shots leave from here, and threats can strike it. */
export const TOWER_HEAD_Y = 462;
export const TOWER_HIT_RADIUS = 13;
/** Seconds the cannon stays dead after the spire is struck. */
export const TOWER_STUN_SECONDS = 2.5;

/** Threats are told where to go with a dome index, or this for the spire. */
export const TOWER_TARGET = DOME_COUNT;

// ---------------------------------------------------------------- cannon

export const MAX_CHARGE = 100;
export const SHOT_COST = 20;
/** Charge regained per second. Slower than a held trigger spends it, so spamming runs dry. */
export const CHARGE_REGEN = 21;
/** Shortest gap between two shots, in seconds. */
export const FIRE_COOLDOWN = 0.14;
export const INTERCEPTOR_SPEED = 640;

/** The box the reticle can move in. Its floor keeps blasts off the domes. */
export const RETICLE_BOUNDS = { left: 12, right: WIDTH - 12, top: 64, bottom: 500 } as const;
/** Keyboard and gamepad reticle speed: it starts slow for fine aim and builds while held. */
export const RETICLE_SPEED_MIN = 230;
export const RETICLE_SPEED_MAX = 640;
export const RETICLE_ACCEL_SECONDS = 0.4;

// ---------------------------------------------------------------- blasts

export const BLAST_RADIUS = 46;
/** Blasts from destroyed threats are smaller than the cannon's own. */
export const CHAIN_BLAST_RADIUS = 34;
export const BLAST_GROW_SECONDS = 0.32;
export const BLAST_HOLD_SECONDS = 0.16;
export const BLAST_SHRINK_SECONDS = 0.5;
/** The chain multiplier stops rising here. */
export const MAX_CHAIN = 8;

// ---------------------------------------------------------------- threats

export type ThreatKind = 'meteor' | 'splitter' | 'dart' | 'carrier';

export const THREAT_POINTS: Record<ThreatKind, number> = { meteor: 25, splitter: 40, dart: 60, carrier: 150 };
/** Hit-test radius of each kind. */
export const THREAT_RADIUS: Record<ThreatKind, number> = { meteor: 6, splitter: 8, dart: 5, carrier: 16 };

/** Threats start just above the screen. */
export const SPAWN_Y = -16;
export const SPAWN_MARGIN = 30;

/** Fall speed of a meteor in wave 1, the gain per wave, and the cap. */
export const BASE_SPEED = 52;
export const SPEED_PER_WAVE = 7;
export const MAX_SPEED = 170;
export const DART_SPEED_FACTOR = 2.3;
/** Each threat's own speed varies by this fraction either way. */
export const SPEED_JITTER = 0.12;

export const METEORS_BASE = 7;
export const METEORS_PER_WAVE = 2;
export const MAX_METEORS = 26;
export const SPLITTER_FIRST_WAVE = 2;
export const MAX_SPLITTERS = 7;
export const DART_FIRST_WAVE = 3;
export const MAX_DARTS = 9;
export const CARRIER_FIRST_WAVE = 4;
/** A second carrier joins from this wave. */
export const CARRIER_PAIR_WAVE = 9;

/** The share of threats that go for the spire instead of a dome. */
export const TOWER_CHANCE = 0.1;

/** A splitter forks somewhere in this band of heights, into this many meteors. */
export const FORK_Y: readonly [number, number] = [150, 300];
export const FORK_COUNT: readonly [number, number] = [2, 3];

export const CARRIER_SPEED = 62;
export const CARRIER_Y: readonly [number, number] = [84, 150];
export const CARRIER_DROPS: readonly [number, number] = [3, 5];

/** Seconds over which a wave's threats arrive: the first wave's, the gain per wave, and the cap. */
export const WAVE_SECONDS_BASE = 13;
export const WAVE_SECONDS_PER_WAVE = 1.1;
export const MAX_WAVE_SECONDS = 24;

// ---------------------------------------------------------------- scoring

export const DOME_BONUS = 100;
/** Points per point of charge left in the meter when the wave's last threat goes. */
export const CHARGE_BONUS = 2;
/** A spare dome is earned every time the score passes a multiple of this. */
export const REBUILD_EVERY = 4000;

/** Seconds the wave-clear tally stays up, and the pause before a wave's first threat. */
export const TALLY_SECONDS = 3.2;
export const WAVE_LEAD_SECONDS = 1.2;
/** How long the last dome burns before the game-over screen. */
export const END_DELAY_MS = 1800;
