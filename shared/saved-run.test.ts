import { describe, expect, it } from 'vitest';
import { dailyRng } from './rng';
import { checksum, keepsProgress, readEnvelope, resolveRun, savedSlot, takeResumeChoice, whole, writeEnvelope } from './saved-run';
import { installMemoryStorage } from './test-utils';

const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
type Diff = (typeof DIFFICULTIES)[number];
const TODAY = '2026-12-04';

const readOpts = (today = TODAY) => ({
  difficulties: DIFFICULTIES,
  dailyDifficulty: 'medium' as const,
  fieldsFor: (d: Diff) => (d === 'easy' ? 1 : 2),
  today,
});

describe('saved-run envelope', () => {
  it('checks non-negative whole numbers up to max', () => {
    expect(whole(0, 5)).toBe(true);
    expect(whole(5, 5)).toBe(true);
    expect(whole(-1, 5)).toBe(false);
    expect(whole(6, 5)).toBe(false);
    expect(whole(1.5, 5)).toBe(false);
    expect(whole('1', 5)).toBe(false);
  });

  it('computes a key-ordered checksum that ignores sum', () => {
    const a = checksum({ b: 2, a: 1 });
    const b = checksum({ a: 1, b: 2, sum: 999 });
    expect(a).toBe(b);
    expect(checksum({ a: 1, b: 3 })).not.toBe(a);
  });

  it('round-trips a menu run and clamps elapsedMs', () => {
    const written = writeEnvelope({ difficulty: 'easy', day: null, elapsedMs: 1234.9 }, DIFFICULTIES, { r0: 7 });
    expect(written).toMatchObject({ v: 1, d: 0, day: 0, t: 1234, r0: 7 });
    const env = readEnvelope(written, readOpts());
    expect(env).toMatchObject({ difficulty: 'easy', day: null, elapsedMs: 1234 });
    expect(env?.raw.r0).toBe(7);
    const clamped = writeEnvelope({ difficulty: 'easy', day: null, elapsedMs: 999_999_999 }, DIFFICULTIES, { r0: 0 });
    expect(clamped.t).toBe(360_000_000);
  });

  it('accepts a daily run only on its own day and daily difficulty', () => {
    const daily = writeEnvelope({ difficulty: 'medium', day: TODAY, elapsedMs: 50 }, DIFFICULTIES, { r0: 1, r1: 2 });
    expect(readEnvelope(daily, readOpts(TODAY))?.day).toBe(TODAY);
    expect(readEnvelope(daily, readOpts('2026-12-05'))).toBeNull();
    const wrongSize = writeEnvelope({ difficulty: 'easy', day: TODAY, elapsedMs: 50 }, DIFFICULTIES, { r0: 1 });
    expect(readEnvelope(wrongSize, readOpts(TODAY))).toBeNull();
  });

  it('rejects tampered, missing or extra fields', () => {
    const written = writeEnvelope({ difficulty: 'easy', day: null, elapsedMs: 10 }, DIFFICULTIES, { r0: 3 });
    expect(readEnvelope({ ...written, t: 11 }, readOpts())).toBeNull();
    expect(readEnvelope({ ...written, extra: 1 }, readOpts())).toBeNull();
    const { r0: _dropped, ...missing } = written;
    expect(readEnvelope(missing, readOpts())).toBeNull();
  });
});

describe('savedSlot', () => {
  it('saves, loads and clears, dropping unreadable saves on load', () => {
    const storage = installMemoryStorage();
    const slot = savedSlot(
      'test:board',
      (raw) => (typeof raw === 'object' && raw !== null && 'ok' in raw && (raw as { ok: unknown }).ok === 1 ? { ok: 1 } : null),
      (value: { ok: number }) => value,
      (value) => value.ok === 1,
    );
    expect(slot.save({ ok: 0 })).toBe(false);
    expect(storage.data.size).toBe(0);
    expect(slot.save({ ok: 1 })).toBe(true);
    expect(slot.load()).toEqual({ ok: 1 });
    storage.setItem('gh-arcade:test:board', JSON.stringify({ ok: 2 }));
    expect(slot.load()).toBeNull();
    expect(storage.data.has('gh-arcade:test:board')).toBe(false);
    slot.save({ ok: 1 });
    slot.clear();
    expect(storage.data.has('gh-arcade:test:board')).toBe(false);
  });
});

describe('keepsProgress', () => {
  it('keeps only started, unfinished, non-past-daily runs', () => {
    expect(keepsProgress(true, false, false)).toBe(true);
    expect(keepsProgress(false, false, false)).toBe(false);
    expect(keepsProgress(true, true, false)).toBe(false);
    expect(keepsProgress(true, false, true)).toBe(false);
  });
});

describe('takeResumeChoice', () => {
  it('clears one-shot flags and dispatches start or load', () => {
    const saved = { id: 1 };
    let loads = 0;
    const load = () => {
      loads++;
      return saved;
    };
    const resumeData = { resume: true, fresh: false, daily: false };
    expect(takeResumeChoice(resumeData, load)).toEqual({ start: { resume: true }, saved: null });
    expect(resumeData).toEqual({ resume: false, fresh: false, daily: false });
    const dailyData = { daily: true };
    expect(takeResumeChoice(dailyData, load)).toEqual({ start: { daily: true }, saved: null });
    expect(dailyData).toEqual({ resume: false, fresh: false, daily: false });
    const freshData = { fresh: true };
    expect(takeResumeChoice(freshData, load)).toEqual({ start: null, saved: null });
    expect(loads).toBe(0);
    expect(takeResumeChoice({}, load)).toEqual({ start: null, saved });
    expect(loads).toBe(1);
  });
});

describe('resolveRun', () => {
  const opts = {
    difficulties: { easy: 1, medium: 2, hard: 3 },
    dailyDifficulty: 'medium' as const,
    fallback: 'easy' as const,
  };

  it('resumes a saved daily as today with its seeded rng', () => {
    const saved = { difficulty: 'medium' as const, day: TODAY };
    const run = resolveRun('mines', { resume: true }, { ...opts, load: () => saved });
    expect(run.resumed).toBe(saved);
    expect(run.difficulty).toBe('medium');
    expect(run.daily).toMatchObject({ day: TODAY, past: false });
    expect(run.daily?.rng('board').next()).toBe(dailyRng('mines', TODAY, 'board').next());
  });

  it('starts a fresh run when nothing is resumed', () => {
    const menu = resolveRun('mines', { difficulty: 'hard' }, { ...opts, load: () => null });
    expect(menu).toEqual({ resumed: null, daily: null, difficulty: 'hard' });
    const fallback = resolveRun('mines', { resume: true }, { ...opts, load: () => null });
    expect(fallback).toEqual({ resumed: null, daily: null, difficulty: 'easy' });
    const daily = resolveRun('mines', { daily: true }, { ...opts, load: () => null });
    expect(daily.resumed).toBeNull();
    expect(daily.difficulty).toBe('medium');
    expect(daily.daily).not.toBeNull();
  });
});
