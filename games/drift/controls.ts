import type { ExtraControl } from '../../shared/extra-controls';

/**
 * Drift Rig's own controls, beside the shared actions. Plain data, so the hub can read it: it warns
 * a player who gives Pause or Mute a key or button that one of these already uses.
 */
export const EXTRA_CONTROLS = {
  fire: { label: 'Fire', buttons: [7] },
  pick1: { label: 'First upgrade', keys: ['1'] },
  pick2: { label: 'Second upgrade', keys: ['2'] },
  pick3: { label: 'Third upgrade', keys: ['3'] },
} satisfies Record<string, ExtraControl>;
