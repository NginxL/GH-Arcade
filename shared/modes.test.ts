import { describe, expect, it } from 'vitest';
import { linkedBeat, linkedDay, MAX_BEAT, modeIndex, modeQuery, modeSlug, withBeat, withoutBeat, withoutDay } from './modes';

const LABELS = ['NORMAL', 'DAILY'];

describe('modeSlug', () => {
  it('lower-cases a label and joins its words with dashes', () => {
    expect(modeSlug('DAILY')).toBe('daily');
    expect(modeSlug('2 PLAYERS')).toBe('2-players');
    expect(modeSlug('  Co-op!  ')).toBe('co-op');
  });
});

describe('modeQuery', () => {
  it('builds the query string for a mode', () => {
    expect(modeQuery('DAILY')).toBe('?mode=daily');
    expect(modeQuery('2 PLAYERS')).toBe('?mode=2-players');
  });
});

describe('modeIndex', () => {
  it('finds the mode a link names, whatever its case', () => {
    expect(modeIndex(LABELS, '?mode=daily')).toBe(1);
    expect(modeIndex(LABELS, '?mode=DAILY')).toBe(1);
    expect(modeIndex(['1 PLAYER', '2 PLAYERS'], '?mode=2-players')).toBe(1);
  });

  it('round-trips with modeQuery', () => {
    for (const [i, label] of LABELS.entries()) expect(modeIndex(LABELS, modeQuery(label))).toBe(i);
  });

  it('falls back to the first mode for a missing, empty or unknown mode', () => {
    expect(modeIndex(LABELS, '')).toBe(0);
    expect(modeIndex(LABELS, '?mode=')).toBe(0);
    expect(modeIndex(LABELS, '?mode=turbo')).toBe(0);
    expect(modeIndex(LABELS, '?other=daily')).toBe(0);
  });

  it('ignores other parameters beside the mode', () => {
    expect(modeIndex(LABELS, '?utm_source=x&mode=daily')).toBe(1);
  });
});

describe('a link to a daily challenge day', () => {
  const TODAY = '2026-11-15';

  it('names the day after the mode', () => {
    expect(modeQuery('DAILY', '2026-11-13')).toBe('?mode=daily&day=2026-11-13');
    expect(modeQuery('DAILY')).toBe('?mode=daily');
  });

  it('accepts today and the days inside the keep window', () => {
    expect(linkedDay('?mode=daily&day=2026-11-15', TODAY, 60)).toBe('2026-11-15');
    expect(linkedDay('?mode=daily&day=2026-11-13', TODAY, 60)).toBe('2026-11-13');
    expect(linkedDay('?day=2026-09-17', TODAY, 60)).toBe('2026-09-17');
    expect(linkedDay('?day=2026-10-31&utm_source=x', TODAY, 60)).toBe('2026-10-31');
  });

  it('refuses days that are too old or still to come', () => {
    expect(linkedDay('?day=2026-09-16', TODAY, 60)).toBeNull();
    expect(linkedDay('?day=2025-11-15', TODAY, 60)).toBeNull();
    expect(linkedDay('?day=2026-11-16', TODAY, 60)).toBeNull();
  });

  it.each(['', '?mode=daily', '?day=', '?day=yesterday', '?day=2026-13-01', '?day=2026-02-31', '?day=2026-11-13T00:00', '?day=20261113'])(
    'asks for no day in "%s"',
    (search) => {
      expect(linkedDay(search, TODAY, 60)).toBeNull();
    },
  );
});

describe('withoutDay', () => {
  it('drops the linked day and keeps the rest of the query', () => {
    expect(withoutDay('?mode=daily&day=2026-11-13')).toBe('?mode=daily');
    expect(withoutDay('?day=2026-11-13')).toBe('');
    expect(withoutDay('?mode=daily')).toBe('?mode=daily');
    expect(withoutDay('')).toBe('');
  });
});

describe('a link to a score to beat', () => {
  it('appends a whole positive score, clamping huge values and omitting non-positive ones', () => {
    expect(withBeat('https://example.test/hop/', 12400)).toBe('https://example.test/hop/?beat=12400');
    expect(withBeat('https://example.test/hop/', 12400.9)).toBe('https://example.test/hop/?beat=12400');
    expect(withBeat('https://example.test/stack/?mode=daily&day=2026-11-13', 48200)).toBe(
      'https://example.test/stack/?mode=daily&day=2026-11-13&beat=48200',
    );
    expect(withBeat('https://example.test/hop/', MAX_BEAT + 500)).toBe(`https://example.test/hop/?beat=${MAX_BEAT}`);
    expect(withBeat('https://example.test/hop/', 0)).toBe('https://example.test/hop/');
    expect(withBeat('https://example.test/hop/', 0.5)).toBe('https://example.test/hop/');
    expect(withBeat('https://example.test/hop/', -10)).toBe('https://example.test/hop/');
    expect(withBeat('https://example.test/hop/', Number.NaN)).toBe('https://example.test/hop/');
    expect(withBeat('https://example.test/hop/', Number.POSITIVE_INFINITY)).toBe('https://example.test/hop/');
  });

  it('reads a valid target score beside other parameters', () => {
    expect(linkedBeat('?beat=12400')).toBe(12400);
    expect(linkedBeat(`?beat=${MAX_BEAT}`)).toBe(MAX_BEAT);
    expect(linkedBeat('?mode=daily&day=2026-11-13&beat=48200')).toBe(48200);
    expect(linkedBeat('?utm_source=x&beat=500')).toBe(500);
  });

  it.each([
    '',
    '?mode=daily',
    '?beat=',
    '?beat=0',
    '?beat=-5',
    '?beat=12.5',
    '?beat=1e5',
    '?beat=abc',
    '?beat=100abc',
    '?beat=1,200',
    '?beat=NaN',
    '?beat=Infinity',
    `?beat=${MAX_BEAT + 1}`,
    '?beat=999999999999999999999',
  ])('ignores invalid or huge target in "%s"', (search) => {
    expect(linkedBeat(search)).toBeNull();
  });

  it('drops the target score and keeps the rest of the query', () => {
    expect(withoutBeat('?mode=daily&day=2026-11-13&beat=48200')).toBe('?mode=daily&day=2026-11-13');
    expect(withoutBeat('?beat=12400&utm_source=x')).toBe('?utm_source=x');
    expect(withoutBeat('?beat=12400')).toBe('');
    expect(withoutBeat('?mode=daily')).toBe('?mode=daily');
    expect(withoutBeat('')).toBe('');
  });
});
