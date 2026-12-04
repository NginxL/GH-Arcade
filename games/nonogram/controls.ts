import type { ExtraControl } from '../../shared/extra-controls';
import { PAD } from '../../shared/gamepad';

/**
 * Neon Nonogram's own controls, beside the shared actions (Action paints with the current tool, Alt
 * marks an X). Plain data, so the hub can read it: it warns a player who gives Pause or Mute a key
 * or button that one of these uses.
 */
export const EXTRA_CONTROLS = {
  mark: { label: 'Mark X', keys: ['F'], buttons: [PAD.y] },
  tool: { label: 'Switch tool', keys: ['T'], buttons: [PAD.x] },
} satisfies Record<string, ExtraControl>;
