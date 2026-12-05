import { describe, expect, it } from 'vitest';
import { DOME_COUNT, MAX_CHARGE, SHOT_COST } from './config';
import { chargeReading, earnsFlawless, fireOutcome, landOutcome, rebuildCount, runDetail, swapRemove, tallyDone, waveState } from './flow';

const sky = (spawnsLeft: number, threats: number, shots: number, blasts: number) => ({ spawnsLeft, threats, shots, blasts });
const domes = (...up: number[]) => Array.from({ length: DOME_COUNT }, (_, i) => up.includes(i));

describe('waveState', () => {
  it('stays in play while spawns are still to come or threats are falling', () => {
    expect(waveState(sky(3, 0, 0, 0))).toBe('play');
    expect(waveState(sky(0, 1, 0, 0))).toBe('play');
    expect(waveState(sky(2, 4, 1, 1))).toBe('play');
  });

  it('is clearing while a shot or a blast is still in the air', () => {
    expect(waveState(sky(0, 0, 1, 0))).toBe('clearing');
    expect(waveState(sky(0, 0, 0, 1))).toBe('clearing');
    expect(waveState(sky(0, 0, 2, 3))).toBe('clearing');
  });

  it('reaches the tally only when the sky is empty', () => {
    expect(waveState(sky(0, 0, 0, 0))).toBe('tally');
  });
});

describe('chargeReading', () => {
  it('takes the charge on the first clear frame and keeps it afterwards', () => {
    let reading = -1;
    reading = chargeReading(reading, 37.5);
    expect(reading).toBe(37.5);
    // The meter refills while the last blast fades; the reading does not follow it.
    reading = chargeReading(reading, 60);
    reading = chargeReading(reading, MAX_CHARGE);
    expect(reading).toBe(37.5);
  });

  it('keeps a reading of zero, taken with the meter empty', () => {
    expect(chargeReading(0, 50)).toBe(0);
  });
});

describe('tallyDone', () => {
  it('ends the tally when its timer runs out', () => {
    expect(tallyDone(0.5)).toBe(false);
    expect(tallyDone(0)).toBe(true);
    expect(tallyDone(-0.01)).toBe(true);
  });
});

describe('fireOutcome', () => {
  it('fires with charge for a shot, no stun and no cooldown', () => {
    expect(fireOutcome(false, 'play', 0, 0, SHOT_COST)).toBe('fire');
    expect(fireOutcome(false, 'play', 0, 0, MAX_CHARGE)).toBe('fire');
  });

  it('does nothing once the run is over, during the tally or between shots', () => {
    expect(fireOutcome(true, 'play', 0, 0, MAX_CHARGE)).toBe('blocked');
    expect(fireOutcome(false, 'tally', 0, 0, MAX_CHARGE)).toBe('blocked');
    expect(fireOutcome(false, 'play', 0.05, 0, MAX_CHARGE)).toBe('blocked');
    // The cooldown comes first: a dry cannon does not click on every frame of a held button.
    expect(fireOutcome(false, 'play', 0.05, 1, 0)).toBe('blocked');
  });

  it('only clicks when knocked out or short of charge', () => {
    expect(fireOutcome(false, 'play', 0, 1.2, MAX_CHARGE)).toBe('dry');
    expect(fireOutcome(false, 'play', 0, 0, SHOT_COST - 0.01)).toBe('dry');
    expect(fireOutcome(false, 'play', 0, 0, 0)).toBe('dry');
  });
});

describe('landOutcome', () => {
  it('carries on while any dome stands', () => {
    expect(landOutcome(domes(0, 3), 0)).toBe('stands');
    expect(landOutcome(domes(2), 2)).toBe('stands');
  });

  it('raises a spare when the last dome falls and one is banked', () => {
    expect(landOutcome(domes(), 1)).toBe('spare');
    expect(landOutcome(domes(), 3)).toBe('spare');
  });

  it('ends the run when the last dome falls with no spare', () => {
    expect(landOutcome(domes(), 0)).toBe('over');
  });

  it('does not end a run twice', () => {
    expect(landOutcome(domes(), 0, true)).toBe('stands');
    expect(landOutcome(domes(), 2, true)).toBe('stands');
  });
});

describe('rebuildCount', () => {
  it('rebuilds a dome per spare, as far as there are domes down', () => {
    expect(rebuildCount(domes(0, 1, 2, 3, 4), 2)).toBe(0);
    expect(rebuildCount(domes(0, 1, 2), 0)).toBe(0);
    expect(rebuildCount(domes(0, 1, 2), 1)).toBe(1);
    expect(rebuildCount(domes(0, 1, 2), 2)).toBe(2);
    expect(rebuildCount(domes(0, 1, 2), 5)).toBe(2);
  });
});

describe('earnsFlawless', () => {
  it('needs wave 4 or later with every dome kept all run', () => {
    expect(earnsFlawless(3, false)).toBe(false);
    expect(earnsFlawless(4, false)).toBe(true);
    expect(earnsFlawless(9, false)).toBe(true);
    expect(earnsFlawless(4, true)).toBe(false);
  });
});

describe('swapRemove', () => {
  it('removes one item and keeps the rest', () => {
    const list = ['a', 'b', 'c', 'd'];
    swapRemove(list, 1);
    expect([...list].sort()).toEqual(['a', 'c', 'd']);
    swapRemove(list, list.length - 1);
    expect(list).toHaveLength(2);
    swapRemove(list, 0);
    swapRemove(list, 0);
    expect(list).toEqual([]);
  });

  it('loses no threat when a reverse walk forks and drops as it goes', () => {
    // The scene's walk: from the end to the start, where a splitter appends its fragments and is
    // removed, a carrier appends a drop and stays, and a landed threat is just removed.
    type Kind = 'split' | 'carrier' | 'land' | 'fly';
    const kinds: Kind[] = ['fly', 'split', 'land', 'carrier', 'split', 'fly', 'land', 'split', 'carrier', 'fly'];
    const list = kinds.map((kind, id) => ({ id, kind }));
    const visited: number[] = [];
    let nextId = 100;
    const added: number[] = [];
    const removed: number[] = [];
    const add = () => {
      added.push(nextId);
      list.push({ id: nextId++, kind: 'fly' });
    };

    for (let i = list.length - 1; i >= 0; i--) {
      const t = list[i];
      visited.push(t.id);
      if (t.kind === 'carrier') add();
      if (t.kind === 'split') {
        add();
        add();
      }
      if (t.kind === 'split' || t.kind === 'land') {
        removed.push(t.id);
        swapRemove(list, i);
      }
    }

    // Every threat that started the frame was moved exactly once, and none of the new ones was.
    expect([...visited].sort((a, b) => a - b)).toEqual(kinds.map((_, id) => id));
    const expected = [...kinds.map((_, id) => id).filter((id) => !removed.includes(id)), ...added].sort((a, b) => a - b);
    expect(list.map((t) => t.id).sort((a, b) => a - b)).toEqual(expected);
  });
});

describe('runDetail', () => {
  it('reports the wave reached', () => {
    expect(runDetail(1)).toBe('REACHED WAVE 1');
    expect(runDetail(12)).toBe('REACHED WAVE 12');
  });
});
