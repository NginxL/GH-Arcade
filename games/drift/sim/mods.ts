/**
 * Per-run upgrade modifiers. TUNING stays the baseline that the tests
 * measure. Upgrades mutate this struct, never TUNING.
 *
 * Effective value: `TUNING.x * mul + add`. Identity is mul 1, add 0.
 */
export interface DraftState {
  offers: string[];
  cursor: number;
}

export interface RunMods {
  fireIntervalMul: number;
  fireIntervalAdd: number;
  miningDpsMul: number;
  miningDpsAdd: number;
  hullMaxAdd: number;
  pendingHullHeal: number;
  magnetRadiusMul: number;
  magnetRadiusAdd: number;
  rigMassMul: number;
  rigMassAdd: number;
  ramDamageMul: number;
  ramDamageAdd: number;
  recoilMul: number;
  recoilAdd: number;
  linearDampingMul: number;
  linearDampingAdd: number;
  fragmentImpulseMul: number;
  fragmentImpulseAdd: number;
  miningCutoffMul: number;
  miningCutoffAdd: number;
  kineticFeed: number;
  sympatheticCharge: number;
  overburden: number;
}

export const HULL_BASE = 100;
export const FIRST_THRESHOLD = 20;
export const THRESHOLD_SCALE = 1.35;
export const SYMPATHETIC_DAMAGE = 22;

export function createMods(): RunMods {
  return {
    fireIntervalMul: 1,
    fireIntervalAdd: 0,
    miningDpsMul: 1,
    miningDpsAdd: 0,
    hullMaxAdd: 0,
    pendingHullHeal: 0,
    magnetRadiusMul: 1,
    magnetRadiusAdd: 0,
    rigMassMul: 1,
    rigMassAdd: 0,
    ramDamageMul: 1,
    ramDamageAdd: 0,
    recoilMul: 1,
    recoilAdd: 0,
    linearDampingMul: 1,
    linearDampingAdd: 0,
    fragmentImpulseMul: 1,
    fragmentImpulseAdd: 0,
    miningCutoffMul: 1,
    miningCutoffAdd: 0,
    kineticFeed: 0,
    sympatheticCharge: 0,
    overburden: 0,
  };
}

export function scaled(base: number, mul: number, add: number): number {
  return base * mul + add;
}

export function modsAreIdentity(mods: RunMods): boolean {
  return (
    mods.fireIntervalMul === 1 &&
    mods.fireIntervalAdd === 0 &&
    mods.miningDpsMul === 1 &&
    mods.miningDpsAdd === 0 &&
    mods.hullMaxAdd === 0 &&
    mods.pendingHullHeal === 0 &&
    mods.magnetRadiusMul === 1 &&
    mods.magnetRadiusAdd === 0 &&
    mods.rigMassMul === 1 &&
    mods.rigMassAdd === 0 &&
    mods.ramDamageMul === 1 &&
    mods.ramDamageAdd === 0 &&
    mods.recoilMul === 1 &&
    mods.recoilAdd === 0 &&
    mods.linearDampingMul === 1 &&
    mods.linearDampingAdd === 0 &&
    mods.fragmentImpulseMul === 1 &&
    mods.fragmentImpulseAdd === 0 &&
    mods.miningCutoffMul === 1 &&
    mods.miningCutoffAdd === 0 &&
    mods.kineticFeed === 0 &&
    mods.sympatheticCharge === 0 &&
    mods.overburden === 0
  );
}
