import { describe, expect, it } from 'vitest';
import {
  CARRIER_DROPS,
  CARRIER_FIRST_WAVE,
  CARRIER_Y,
  DART_FIRST_WAVE,
  DART_SPEED_FACTOR,
  DOME_COUNT,
  FORK_COUNT,
  FORK_Y,
  GROUND_Y,
  MAX_SPEED,
  MAX_WAVE_SECONDS,
  SPAWN_MARGIN,
  SPEED_JITTER,
  SPLITTER_FIRST_WAVE,
  type ThreatKind,
  TOWER_HEAD_Y,
  TOWER_TARGET,
  WAVE_LEAD_SECONDS,
  WIDTH,
} from './config';
import { isTarget } from './field';
import { generateWave, threatTotal, waveCounts, waveSeconds, waveSpeed } from './waves';
import { createRng, dailyRng } from '../../shared/rng';

const KINDS: ThreatKind[] = ['meteor', 'splitter', 'dart', 'carrier'];
const WAVES = Array.from({ length: 30 }, (_, i) => i + 1);
const SEEDS = ['a', 'b', 'guard:2026-12-03:wave:1', 7, 12345];

function countKinds(wave: number, seed: number | string): Record<ThreatKind, number> {
  const counts = { meteor: 0, splitter: 0, dart: 0, carrier: 0 };
  for (const s of generateWave(wave, createRng(seed))) counts[s.kind]++;
  return counts;
}

describe('waveCounts', () => {
  it('opens with plain meteors only', () => {
    const first = waveCounts(1);
    expect(first.meteor).toBeGreaterThan(0);
    expect(first.splitter + first.dart + first.carrier).toBe(0);
  });

  it('brings in splitters, then darts, then the carrier', () => {
    expect(SPLITTER_FIRST_WAVE).toBeLessThan(DART_FIRST_WAVE);
    expect(DART_FIRST_WAVE).toBeLessThan(CARRIER_FIRST_WAVE);
    expect(waveCounts(SPLITTER_FIRST_WAVE - 1).splitter).toBe(0);
    expect(waveCounts(SPLITTER_FIRST_WAVE).splitter).toBe(1);
    expect(waveCounts(DART_FIRST_WAVE - 1).dart).toBe(0);
    expect(waveCounts(DART_FIRST_WAVE).dart).toBe(1);
    expect(waveCounts(CARRIER_FIRST_WAVE - 1).carrier).toBe(0);
    expect(waveCounts(CARRIER_FIRST_WAVE).carrier).toBe(1);
  });

  it('never sends fewer of any kind than the wave before', () => {
    for (const wave of WAVES) {
      for (const kind of KINDS) expect(waveCounts(wave + 1)[kind], `${kind} in wave ${wave + 1}`).toBeGreaterThanOrEqual(waveCounts(wave)[kind]);
    }
  });

  it('sends more in total every wave through the early game', () => {
    const total = (wave: number) => KINDS.reduce((n, kind) => n + waveCounts(wave)[kind], 0);
    for (let wave = 1; wave < 8; wave++) expect(total(wave + 1)).toBeGreaterThan(total(wave));
  });

  it('levels off instead of growing for ever', () => {
    expect(waveCounts(200)).toEqual(waveCounts(100));
  });

  it('treats anything before wave 1 as wave 1', () => {
    expect(waveCounts(0)).toEqual(waveCounts(1));
  });
});

describe('waveSpeed', () => {
  it('rises wave by wave up to its cap', () => {
    for (const wave of WAVES) expect(waveSpeed(wave + 1)).toBeGreaterThanOrEqual(waveSpeed(wave));
    expect(waveSpeed(2)).toBeGreaterThan(waveSpeed(1));
    expect(waveSpeed(500)).toBe(MAX_SPEED);
  });

  it('gives a meteor in wave 1 several seconds to fall', () => {
    expect(GROUND_Y / waveSpeed(1)).toBeGreaterThan(6);
  });
});

describe('waveSeconds', () => {
  it('grows with the wave and stops at its cap', () => {
    for (const wave of WAVES) expect(waveSeconds(wave + 1)).toBeGreaterThanOrEqual(waveSeconds(wave));
    expect(waveSeconds(500)).toBe(MAX_WAVE_SECONDS);
  });
});

describe('generateWave', () => {
  it('is the same schedule for the same seed', () => {
    for (const wave of [1, 4, 9, 20]) {
      expect(generateWave(wave, createRng('same'))).toEqual(generateWave(wave, createRng('same')));
    }
  });

  it('is the same for everyone on a day, and differs between days and waves', () => {
    const today = generateWave(5, dailyRng('guard', '2026-12-03', 'wave:5'));
    expect(generateWave(5, dailyRng('guard', '2026-12-03', 'wave:5'))).toEqual(today);
    expect(generateWave(5, dailyRng('guard', '2026-12-04', 'wave:5'))).not.toEqual(today);
    expect(generateWave(5, dailyRng('guard', '2026-12-03', 'wave:6'))).not.toEqual(today);
  });

  it('differs between seeds', () => {
    expect(generateWave(3, createRng('one'))).not.toEqual(generateWave(3, createRng('two')));
  });

  it('sends exactly the counts of its wave', () => {
    for (const wave of WAVES) {
      for (const seed of SEEDS) expect(countKinds(wave, seed), `wave ${wave}`).toEqual(waveCounts(wave));
    }
  });

  it('is in arrival order, inside the wave\'s time', () => {
    for (const wave of WAVES) {
      const spawns = generateWave(wave, createRng(`order:${wave}`));
      for (let i = 1; i < spawns.length; i++) expect(spawns[i].at).toBeGreaterThanOrEqual(spawns[i - 1].at);
      for (const s of spawns) {
        expect(s.at).toBeGreaterThanOrEqual(WAVE_LEAD_SECONDS);
        expect(s.at).toBeLessThanOrEqual(WAVE_LEAD_SECONDS + waveSeconds(wave));
      }
    }
  });

  it('aims everything at a dome or the spire', () => {
    for (const wave of WAVES) {
      for (const seed of SEEDS) {
        for (const s of generateWave(wave, createRng(seed))) {
          expect(isTarget(s.target), `${s.kind} target ${s.target}`).toBe(true);
          for (const t of s.forkTargets) expect(isTarget(t)).toBe(true);
          for (const d of s.drops) expect(isTarget(d.target)).toBe(true);
        }
      }
    }
  });

  it('reaches every dome and the spire over a few waves', () => {
    const seen = new Set<number>();
    for (const wave of WAVES) {
      for (const s of generateWave(wave, createRng(`spread:${wave}`))) {
        seen.add(s.target);
        s.forkTargets.forEach((t) => seen.add(t));
        s.drops.forEach((d) => seen.add(d.target));
      }
    }
    expect(seen.size).toBe(DOME_COUNT + 1);
    expect(seen.has(TOWER_TARGET)).toBe(true);
  });

  it('enters falling threats along the top edge, on screen', () => {
    for (const wave of WAVES) {
      for (const s of generateWave(wave, createRng(`edge:${wave}`))) {
        if (s.kind === 'carrier') continue;
        expect(s.x).toBeGreaterThanOrEqual(SPAWN_MARGIN);
        expect(s.x).toBeLessThanOrEqual(WIDTH - SPAWN_MARGIN);
      }
    }
  });

  it('keeps each speed near its wave\'s, with darts much faster', () => {
    for (const wave of WAVES) {
      const base = waveSpeed(wave);
      for (const s of generateWave(wave, createRng(`speed:${wave}`))) {
        const expected = s.kind === 'dart' ? base * DART_SPEED_FACTOR : base;
        const spread = s.kind === 'carrier' ? 0 : SPEED_JITTER;
        expect(s.speed).toBeGreaterThanOrEqual(expected * (1 - spread) - 1e-9);
        expect(s.speed).toBeLessThanOrEqual(expected * (1 + spread) + 1e-9);
      }
    }
  });

  it('gets faster on average from wave to wave until the cap', () => {
    const mean = (wave: number) => {
      const meteors = generateWave(wave, createRng(`mean:${wave}`)).filter((s) => s.kind === 'meteor');
      return meteors.reduce((n, s) => n + s.speed, 0) / meteors.length;
    };
    expect(mean(6)).toBeGreaterThan(mean(1));
    expect(mean(12)).toBeGreaterThan(mean(6));
  });

  it('forks splitters above the field into two or three different targets', () => {
    let seen = 0;
    for (const wave of WAVES) {
      for (const s of generateWave(wave, createRng(`fork:${wave}`))) {
        if (s.kind !== 'splitter') {
          expect(s.forkTargets).toEqual([]);
          continue;
        }
        seen++;
        expect(s.forkY).toBeGreaterThanOrEqual(FORK_Y[0]);
        expect(s.forkY).toBeLessThanOrEqual(FORK_Y[1]);
        expect(s.forkY).toBeLessThan(TOWER_HEAD_Y - 60);
        expect(s.forkTargets.length).toBeGreaterThanOrEqual(FORK_COUNT[0]);
        expect(s.forkTargets.length).toBeLessThanOrEqual(FORK_COUNT[1]);
        expect(new Set(s.forkTargets).size).toBe(s.forkTargets.length);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('flies carriers high across the screen, dropping in the order they pass', () => {
    let seen = 0;
    for (const wave of WAVES) {
      for (const s of generateWave(wave, createRng(`carrier:${wave}`))) {
        if (s.kind !== 'carrier') {
          expect(s.drops).toEqual([]);
          continue;
        }
        seen++;
        expect([1, -1]).toContain(s.dir);
        expect(s.y).toBeGreaterThanOrEqual(CARRIER_Y[0]);
        expect(s.y).toBeLessThanOrEqual(CARRIER_Y[1]);
        expect(s.drops.length).toBeGreaterThanOrEqual(CARRIER_DROPS[0]);
        expect(s.drops.length).toBeLessThanOrEqual(CARRIER_DROPS[1]);
        expect(s.target).toBe(s.drops[0].target);
        for (let i = 0; i < s.drops.length; i++) {
          expect(s.drops[i].x).toBeGreaterThan(0);
          expect(s.drops[i].x).toBeLessThan(WIDTH);
          if (i > 0) expect((s.drops[i].x - s.drops[i - 1].x) * s.dir).toBeGreaterThanOrEqual(0);
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('flies carriers both ways over many waves', () => {
    const dirs = new Set<number>();
    for (let i = 0; i < 40; i++) {
      for (const s of generateWave(CARRIER_FIRST_WAVE, createRng(`dir:${i}`))) if (s.kind === 'carrier') dirs.add(s.dir);
    }
    expect(dirs.size).toBe(2);
  });
});

describe('threatTotal', () => {
  it('counts fragments and drops as well as arrivals', () => {
    expect(threatTotal([])).toBe(0);
    const first = generateWave(1, createRng('total'));
    expect(threatTotal(first)).toBe(first.length);
    const late = generateWave(10, createRng('total'));
    const extra = late.reduce((n, s) => n + s.forkTargets.length + s.drops.length, 0);
    expect(extra).toBeGreaterThan(0);
    expect(threatTotal(late)).toBe(late.length + extra);
  });

  it('puts more in the sky in a late wave than an early one', () => {
    expect(threatTotal(generateWave(10, createRng('x')))).toBeGreaterThan(threatTotal(generateWave(2, createRng('x'))));
  });
});
