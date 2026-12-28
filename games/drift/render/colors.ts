import { PALETTES } from '../../../shared/palette';
import type { Palette } from '../../../shared/settings';
import type { EnemyType } from '../content/schema';

/** The colors that tell a player what something is. Rocks, stars and the rig are scenery and stay as they are. */
export interface DriftColors {
  enemies: Record<EnemyType['mesh'], number>;
  /** Ore, and the drill that digs for it. */
  ore: number;
  /** A failing hull, a drill that barely cuts. */
  warning: number;
}

const safe = PALETTES.colorblind;

/** The game's own instrument-panel colors, and a set from the arcade's colorblind palette. No enemy has the color of ore. */
export const COLORS: Record<Palette, DriftColors> = {
  neon: { enemies: { shard: 0x8fa6b8, pod: 0xe0725a, hauler: 0xa98be0 }, ore: 0xf2c14e, warning: 0xe0725a },
  colorblind: { enemies: { shard: safe.cyan, pod: safe.pink, hauler: safe.green }, ore: safe.yellow, warning: safe.pink },
};
