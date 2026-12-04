import { describe, expect, it } from 'vitest';
import { MAX_LENGTH, MAX_REPEAT, MODES, PAD_COUNT } from './config';
import { extendSequence, lengthForRound, makeSequence, nextPad, sequenceForRound, tailRun } from './sequence';
import { createRng, dailyRng } from '../../shared/rng';

/** The longest run of one pad anywhere in a sequence. */
function longestRun(sequence: readonly number[]): number {
  let best = 0;
  let run = 0;
  sequence.forEach((pad, i) => {
    run = i > 0 && sequence[i - 1] === pad ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

describe('tailRun', () => {
  it('counts the repeats at the end', () => {
    expect(tailRun([])).toBe(0);
    expect(tailRun([2])).toBe(1);
    expect(tailRun([1, 2, 2])).toBe(2);
    expect(tailRun([2, 2, 1])).toBe(1);
    expect(tailRun([3, 3, 3])).toBe(3);
  });
});

describe('nextPad', () => {
  it('maps the random number onto the four pads', () => {
    expect(nextPad([], () => 0)).toBe(0);
    expect(nextPad([], () => 0.26)).toBe(1);
    expect(nextPad([], () => 0.51)).toBe(2);
    expect(nextPad([], () => 0.99)).toBe(3);
  });

  it('stays in range even for a generator that returns 1', () => {
    expect(nextPad([], () => 1)).toBe(3);
    expect(nextPad([3, 3], () => 1)).toBe(2);
  });

  it('allows a second of the same pad but not a third', () => {
    expect(nextPad([1], () => 0.26)).toBe(1);
    for (let last = 0; last < PAD_COUNT; last++) {
      for (const roll of [0, 0.2, 0.34, 0.5, 0.67, 0.9, 0.999]) {
        const pad = nextPad([last, last], () => roll);
        expect(pad).not.toBe(last);
        expect(pad).toBeGreaterThanOrEqual(0);
        expect(pad).toBeLessThan(PAD_COUNT);
      }
    }
  });

  it('can reach every other pad after a double', () => {
    const seen = new Set([0, 0.34, 0.67].map((roll) => nextPad([1, 1], () => roll)));
    expect([...seen].sort()).toEqual([0, 2, 3]);
  });

  it('uses one random number per pad, doubled or not', () => {
    let calls = 0;
    const random = () => {
      calls++;
      return 0.5;
    };
    nextPad([], random);
    nextPad([2, 2], random);
    expect(calls).toBe(2);
  });
});

describe('makeSequence', () => {
  it('is the same for the same seed and differs for another', () => {
    const a = makeSequence(40, createRng('echo-a').next);
    expect(makeSequence(40, createRng('echo-a').next)).toEqual(a);
    expect(makeSequence(40, createRng('echo-b').next)).not.toEqual(a);
  });

  it('only holds pads 0 to 3, never more than two alike in a row', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const sequence = makeSequence(MAX_LENGTH, createRng(seed).next);
      expect(sequence).toHaveLength(MAX_LENGTH);
      expect(sequence.every((pad) => Number.isInteger(pad) && pad >= 0 && pad < PAD_COUNT)).toBe(true);
      expect(longestRun(sequence)).toBeLessThanOrEqual(MAX_REPEAT);
    }
  });

  it('uses every pad over a long sequence', () => {
    expect(new Set(makeSequence(MAX_LENGTH, createRng('all-four').next)).size).toBe(PAD_COUNT);
  });

  it('stops at the longest length and gives nothing for none', () => {
    expect(makeSequence(MAX_LENGTH + 20, createRng(7).next)).toHaveLength(MAX_LENGTH);
    expect(makeSequence(0, createRng(7).next)).toEqual([]);
  });
});

describe('extendSequence', () => {
  it('keeps what was there and leaves the original alone', () => {
    const start = [0, 1, 2];
    const longer = extendSequence(start, 6, createRng(3).next);
    expect(longer.slice(0, 3)).toEqual(start);
    expect(longer).toHaveLength(6);
    expect(start).toEqual([0, 1, 2]);
  });

  it('never shortens', () => {
    expect(extendSequence([0, 1, 2], 2, createRng(3).next)).toEqual([0, 1, 2]);
  });

  it('built a step at a time equals built at once from the same seed', () => {
    const atOnce = makeSequence(25, createRng('grow').next);
    const random = createRng('grow').next;
    let grown: number[] = [];
    for (let length = 1; length <= 25; length++) grown = extendSequence(grown, length, random);
    expect(grown).toEqual(atOnce);
  });
});

describe('lengthForRound', () => {
  it('starts at the mode length and adds one a round', () => {
    expect(lengthForRound(MODES.classic, 1)).toBe(MODES.classic.startLength);
    expect(lengthForRound(MODES.classic, 5)).toBe(MODES.classic.startLength + 4);
    expect(lengthForRound(MODES.blitz, 1)).toBe(MODES.blitz.startLength);
    expect(lengthForRound(MODES.blitz, 2)).toBe(MODES.blitz.startLength + 1);
  });

  it('is capped and treats a bad round as the first', () => {
    expect(lengthForRound(MODES.classic, 1000)).toBe(MAX_LENGTH);
    expect(lengthForRound(MODES.classic, 0)).toBe(MODES.classic.startLength);
  });
});

describe('sequenceForRound', () => {
  it('grows the same sequence by one in Classic', () => {
    const random = createRng('classic').next;
    let sequence: number[] = [];
    for (let round = 1; round <= 12; round++) {
      const next = sequenceForRound(MODES.classic, round, sequence, random);
      expect(next).toHaveLength(MODES.classic.startLength + round - 1);
      expect(next.slice(0, sequence.length)).toEqual(sequence);
      sequence = next;
    }
  });

  it('deals a new sequence each round in Blitz', () => {
    const random = createRng('blitz').next;
    const first = sequenceForRound(MODES.blitz, 6, [], random);
    const second = sequenceForRound(MODES.blitz, 7, first, random);
    expect(first).toHaveLength(MODES.blitz.startLength + 5);
    expect(second).toHaveLength(MODES.blitz.startLength + 6);
    expect(second.slice(0, first.length)).not.toEqual(first);
  });

  it('gives a daily run the same rounds every time, and other days other rounds', () => {
    const play = (day: string) => {
      const random = dailyRng('echo', day, 'sequence').next;
      let sequence: number[] = [];
      for (let round = 1; round <= 20; round++) sequence = sequenceForRound(MODES.classic, round, sequence, random);
      return sequence;
    };
    expect(play('2026-12-03')).toEqual(play('2026-12-03'));
    expect(play('2026-12-04')).not.toEqual(play('2026-12-03'));
  });
});
