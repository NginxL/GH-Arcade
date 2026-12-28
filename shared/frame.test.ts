import { afterEach, describe, expect, it } from 'vitest';
import { clockMs, frameMs, frameSeconds, gameSpeed, markRunStart, MAX_CLOCK_MS, MAX_FRAME_MS, notePlayedFrame, runAssisted, setGameSpeed, simDelta } from './frame';

describe('frameSeconds', () => {
  it('turns a normal frame into seconds', () => {
    expect(frameSeconds(16)).toBeCloseTo(0.016);
    expect(frameSeconds(MAX_FRAME_MS)).toBeCloseTo(0.05);
  });

  it('caps a long frame', () => {
    expect(frameSeconds(400)).toBeCloseTo(MAX_FRAME_MS / 1000);
    expect(frameSeconds(400, 40)).toBeCloseTo(0.04);
  });

  it('treats a frame with no positive length as no time at all', () => {
    expect(frameSeconds(0)).toBe(0);
    expect(frameSeconds(-5)).toBe(0);
    expect(frameSeconds(Number.NaN)).toBe(0);
  });
});

describe('frameMs', () => {
  it('is the same cap in milliseconds', () => {
    expect(frameMs(16)).toBe(16);
    expect(frameMs(900)).toBe(MAX_FRAME_MS);
    expect(frameMs(900, 40)).toBe(40);
    expect(frameMs(-1)).toBe(0);
  });
});

describe('game speed assist', () => {
  afterEach(() => {
    setGameSpeed(1);
    markRunStart();
  });

  it('changes nothing at full speed', () => {
    expect(gameSpeed()).toBe(1);
    expect(simDelta(16)).toBe(16);
    expect(runAssisted()).toBe(false);
  });

  it('shortens each frame by the speed, and the frame cap still applies to what is left', () => {
    setGameSpeed(0.7);
    expect(simDelta(20)).toBeCloseTo(14);
    expect(frameMs(simDelta(20))).toBeCloseTo(14);
    expect(frameMs(simDelta(400))).toBe(MAX_FRAME_MS);
  });

  it('never runs a game faster than full speed, backwards or not at all', () => {
    for (const bad of [1.5, 0, -0.7, Number.NaN, Number.POSITIVE_INFINITY]) {
      setGameSpeed(0.7);
      setGameSpeed(bad);
      expect(gameSpeed()).toBe(1);
    }
  });

  it('keeps a scored clock on real time while the game is slowed', () => {
    setGameSpeed(0.7);
    expect(clockMs(simDelta(16))).toBeCloseTo(16);
    expect(clockMs(simDelta(120))).toBeCloseTo(120);
    expect(clockMs(simDelta(60_000))).toBe(MAX_CLOCK_MS);
  });

  it('marks a run only when its first slowed frame is played', () => {
    setGameSpeed(0.85);
    markRunStart();
    notePlayedFrame(0);
    expect(runAssisted()).toBe(false);
    notePlayedFrame(16);
    expect(runAssisted()).toBe(true);
  });

  it('marks a run that is slowed part of the way through, and keeps the mark when the speed goes back up', () => {
    markRunStart();
    expect(runAssisted()).toBe(false);
    setGameSpeed(0.7);
    notePlayedFrame(16);
    expect(runAssisted()).toBe(true);
    setGameSpeed(1);
    expect(runAssisted()).toBe(true);
  });

  it('clears the mark for the next run once the game is back at full speed', () => {
    setGameSpeed(0.7);
    notePlayedFrame(16);
    setGameSpeed(1);
    markRunStart();
    expect(runAssisted()).toBe(false);
  });
});

describe('clockMs', () => {
  it('follows real time on slow frames, where frameMs would lose it', () => {
    expect(clockMs(16)).toBe(16);
    expect(clockMs(120)).toBe(120);
    expect(frameMs(120)).toBe(MAX_FRAME_MS);
  });

  it('still caps a frame that is really a gap, and ignores nonsense', () => {
    expect(clockMs(60_000)).toBe(MAX_CLOCK_MS);
    expect(clockMs(-5)).toBe(0);
    expect(clockMs(Number.NaN)).toBe(0);
  });
});
