import { playRumble } from '../../../shared/gamepad';
import { getSettings } from '../../../shared/settings';
import { noise, tone } from '../../../shared/sfx';
import { activePad } from '../player-input';
import type { GameWorld } from '../sim/world';

/** Seconds between two sounds of the hull being hit; contact damage arrives on every step. */
const HIT_GAP = 0.25;

function rumble(strength: number, ms: number): void {
  if (getSettings().rumble) playRumble(activePad()?.vibrationActuator, strength, ms);
}

/**
 * Sound and rumble for what a step changed. The simulation knows nothing of either: this compares
 * the run before and after, so it stays silent in the tests and cannot affect a run.
 */
export function createFeedback(ctx: GameWorld): () => void {
  const { run } = ctx;
  let { hull, oreLifetime, fireCooldown, rocksBroken } = run;
  let lastHit = -HIT_GAP;
  return () => {
    if (run.fireCooldown > fireCooldown) tone({ freq: 420, toFreq: 170, duration: 0.06, type: 'square', volume: 0.018 });
    if (run.oreLifetime > oreLifetime) tone({ freq: 760, toFreq: 1140, duration: 0.07, type: 'triangle', volume: 0.06 });
    if (run.rocksBroken > rocksBroken) noise(0.25, 0.07);
    if (run.hull < hull && run.elapsed - lastHit >= HIT_GAP) {
      lastHit = run.elapsed;
      tone({ freq: 130, toFreq: 60, duration: 0.18, type: 'sawtooth', volume: 0.07 });
      rumble(0.35, 90);
    }
    if (run.over) {
      noise(0.7, 0.14);
      tone({ freq: 220, toFreq: 40, duration: 0.8, type: 'sawtooth', volume: 0.09 });
      rumble(0.9, 400);
    }
    ({ hull, oreLifetime, fireCooldown, rocksBroken } = run);
  };
}
