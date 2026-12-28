import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIXED_DT } from '../tuning';
import { startLoop } from './loop';

let tick: (now: number) => void;
let now: number;

beforeEach(() => {
  now = 0;
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('requestAnimationFrame', (fn: (now: number) => void) => void (tick = fn));
});
afterEach(() => vi.unstubAllGlobals());

const frame = (ms: number) => tick((now += ms));
/** Runs `count` frames of `ms` each and returns how many steps the simulation took. */
function run(speed: number, ms: number, count: number): number {
  const step = vi.fn();
  startLoop((seconds) => seconds * speed, step, () => undefined);
  for (let i = 0; i < count; i++) frame(ms);
  for (const [dt] of step.mock.calls) expect(dt).toBe(FIXED_DT);
  return step.mock.calls.length;
}

describe('startLoop', () => {
  it.each([30, 60, 75, 144])('takes 60 fixed steps a second at %i Hz', (hz) => {
    expect(Math.abs(run(1, 1000 / hz, hz * 10) - 600)).toBeLessThanOrEqual(1);
  });

  it('takes 70% as many with the speed assist at 70%, and none while paused', () => {
    expect(Math.abs(run(0.7, 1000 / 60, 600) - 420)).toBeLessThanOrEqual(1);
    expect(run(0, 1000 / 60, 600)).toBe(0);
  });

  it('takes at most five steps after a stall, and does not catch up later', () => {
    const step = vi.fn();
    startLoop((seconds) => seconds, step, () => undefined);
    frame(5000);
    expect(step).toHaveBeenCalledTimes(5);
    frame(1000 / 60 + 0.01);
    expect(step).toHaveBeenCalledTimes(6);
  });
});
