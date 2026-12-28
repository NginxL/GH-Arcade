/**
 * Every number that affects how the rig feels lives here and nowhere else.
 *
 * The game hinges on drift being pleasant rather than annoying, so
 * flight.test.ts holds the handling these numbers produce inside measured bands.
 */
export interface Tuning {
  /** Thrust acceleration in units per second squared. */
  thrust: number;
  /**
   * Thrust multiplier applied when the stick opposes current velocity.
   * This is the single most important value in the file. At 1.0 you get
   * pure Newtonian drift, which reads as unresponsive. Above ~2.2 the
   * momentum stops mattering and you may as well have written a twin-stick.
   */
  counterThrustMul: number;
  /** Exponential velocity decay per second. 0 is real vacuum and plays badly. */
  linearDamping: number;
  /** Soft speed ceiling under own thrust. */
  maxSpeed: number;
  /** How fast speed above the ceiling (from impacts, recoil) bleeds back down. */
  overspeedDecay: number;
  /** Damping while the brake burn is active. */
  brakeDamping: number;
  brakeDuration: number;
  brakeCooldown: number;
  /** Restitution when the hull hits an asteroid. */
  bounceRestitution: number;
  /** Speed below which ramming does nothing. */
  ramMinSpeed: number;
  /** Damage per unit of speed above ramMinSpeed. */
  ramDamagePerSpeed: number;
  /** Backwards impulse per shot. Firing is a movement verb. */
  recoilImpulse: number;
  fireInterval: number;
  projectileSpeed: number;
  projectileLife: number;
  projectileDamage: number;
  /** Camera lead: how far ahead of the rig the camera sits, per unit of speed. */
  cameraLead: number;
  cameraLerp: number;
  cameraHeight: number;
  enemySpeed: number;
  enemyTurnRate: number;
  spawnInterval: number;
  maxEnemies: number;
  /** Auto-drill reach. */
  miningRange: number;
  /** Damage per second at zero relative velocity. */
  miningDps: number;
  /** Relative speed at which the drill cuts out. */
  miningCutoffSpeed: number;
  magnetRadius: number;
  magnetAccel: number;
  oreCollectRadius: number;
  asteroidCount: number;
  asteroidDriftMin: number;
  asteroidDriftMax: number;
  fragmentImpulse: number;
  /**
   * Collision mass of the rig. Not derived from hull radius: a 1.4-radius
   * capsule would otherwise weigh less than a chunk and every rock would be a
   * brake. Asteroids stay radius-squared.
   */
  rigMass: number;
}

export const TUNING: Tuning = {
  thrust: 46,
  counterThrustMul: 1.85,
  linearDamping: 0.55,
  maxSpeed: 22,
  overspeedDecay: 2.4,
  brakeDamping: 6.5,
  brakeDuration: 0.35,
  brakeCooldown: 1.4,
  bounceRestitution: 0.55,
  ramMinSpeed: 9,
  ramDamagePerSpeed: 0.9,
  recoilImpulse: 5.5,
  fireInterval: 0.13,
  projectileSpeed: 60,
  projectileLife: 1.1,
  projectileDamage: 10,
  cameraLead: 0.55,
  cameraLerp: 6,
  cameraHeight: 42,
  enemySpeed: 9,
  enemyTurnRate: 2.6,
  spawnInterval: 0.55,
  maxEnemies: 200,
  miningRange: 14,
  miningDps: 45,
  miningCutoffSpeed: 8,
  magnetRadius: 9,
  magnetAccel: 30,
  oreCollectRadius: 2,
  asteroidCount: 140,
  asteroidDriftMin: 0.3,
  asteroidDriftMax: 1.2,
  fragmentImpulse: 7,
  rigMass: 12,
};

export const ARENA_RADIUS = 220;
export const MAX_ENTITIES = 4096;
export const FIXED_DT = 1 / 60;
