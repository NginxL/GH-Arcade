import { describe, expect, it } from 'vitest';
import { POWERUP_WEIGHTS, type PowerUpKind, rollDrop, rollDrops } from './drops';
import { createRng } from '../../shared/rng';

/** A generator that replays the given numbers and counts how many were taken. */
function scripted(values: number[]): { next: () => number; taken: () => number } {
  let i = 0;
  return { next: () => values[i++ % values.length], taken: () => i };
}

describe('rollDrop', () => {
  it('drops nothing when the first number is not under the chance', () => {
    expect(rollDrop(scripted([0.14, 0]).next, 0.14)).toBeNull();
    expect(rollDrop(scripted([0.9, 0]).next, 0.14)).toBeNull();
  });

  it('picks the kind by weight from the second number', () => {
    // Weights 4, 3, 3, 1 of 11: wide below 4/11, multi below 7/11, slow below 10/11, then life.
    const kindAt = (roll: number) => rollDrop(scripted([0, roll]).next, 0.14);
    expect(kindAt(0)).toBe('wide');
    expect(kindAt(3.9 / 11)).toBe('wide');
    expect(kindAt(4.1 / 11)).toBe('multi');
    expect(kindAt(7.1 / 11)).toBe('slow');
    expect(kindAt(10.1 / 11)).toBe('life');
    expect(kindAt(0.999999)).toBe('life');
  });

  it('draws two numbers whether or not the brick drops', () => {
    for (const first of [0, 0.99]) {
      const gen = scripted([first, 0.5]);
      rollDrop(gen.next, 0.14);
      expect(gen.taken()).toBe(2);
    }
  });

  it('drops about as often as the chance, in about the weighted mix', () => {
    const rng = createRng('breakout-drops');
    const counts: Record<PowerUpKind, number> = { wide: 0, multi: 0, slow: 0, life: 0 };
    const rolls = 20000;
    let dropped = 0;
    for (let i = 0; i < rolls; i++) {
      const kind = rollDrop(rng.next, 0.14);
      if (!kind) continue;
      dropped++;
      counts[kind]++;
    }
    expect(dropped / rolls).toBeCloseTo(0.14, 1);
    const total = Object.values(POWERUP_WEIGHTS).reduce((a, b) => a + b, 0);
    for (const kind of Object.keys(counts) as PowerUpKind[]) {
      expect(counts[kind] / dropped).toBeCloseTo(POWERUP_WEIGHTS[kind] / total, 1);
    }
  });
});

describe('rollDrops', () => {
  const layout = ['1.2', '.3.', '111'];

  it('has the shape of the layout, with nothing in the empty cells', () => {
    const drops = rollDrops(layout, () => 0, 1);
    expect(drops.map((row) => row.map((d) => d !== null))).toEqual([
      [true, false, true],
      [false, true, false],
      [true, true, true],
    ]);
  });

  it('draws two numbers per brick and none for empty cells', () => {
    const gen = scripted([0.5]);
    rollDrops(layout, gen.next, 0.14);
    expect(gen.taken()).toBe(2 * 6);
  });

  it('gives the same drops for the same seed and other drops for another', () => {
    const big = Array.from({ length: 8 }, () => '1111111111');
    const a = rollDrops(big, createRng('breakout:2026-12-04:powerups:0').next, 0.14);
    const b = rollDrops(big, createRng('breakout:2026-12-04:powerups:0').next, 0.14);
    const c = rollDrops(big, createRng('breakout:2026-12-05:powerups:0').next, 0.14);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
});
