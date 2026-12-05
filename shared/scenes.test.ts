import { afterEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { Trophy } from './achievements';
import { installMemoryStorage, installWindow } from './test-utils';

// scenes.ts only needs the shutdown event name and a Scene base class from Phaser at load time.
vi.mock('phaser', () => {
  class Scene {}
  return { default: { Scene, Scenes: { Events: { SHUTDOWN: 'shutdown' } } } };
});
// The modules that draw or read input are not part of the run lifecycle under test.
vi.mock('./controls', () => ({ ArcadeControls: class {} }));
vi.mock('./menu', () => ({ OptionMenu: class {} }));
vi.mock('./sfx', () => ({ tone: () => undefined, playNotes: () => undefined, SUCCESS_NOTES: [] }));
vi.mock('./toast', () => ({ showToast: () => undefined }));
vi.mock('./touch', () => ({ isTouchDevice: () => false }));
// What the turn screens draw and where they go next, for the TURNS tests.
const ui = vi.hoisted(() => ({ texts: [] as string[], onStart: [] as (() => void)[], fades: [] as [string, unknown][] }));
vi.mock('./ui', () => {
  const drawn = (): object => ({ setDepth: drawn, setOrigin: drawn });
  return {
    NEON: {},
    blinkingPrompt: drawn,
    fadeToScene: (_scene: unknown, key: string, data: unknown) => void ui.fades.push([key, data]),
    neonText: (_scene: unknown, _x: number, _y: number, text: string) => {
      ui.texts.push(text);
      return drawn();
    },
    onStart: (_scene: unknown, fn: () => void) => void ui.onStart.push(fn),
  };
});

afterEach(() => vi.unstubAllGlobals());

/** Loads scenes.ts (and the trophies it records to) against clean storage. */
async function fresh() {
  installMemoryStorage();
  installWindow();
  vi.resetModules();
  return import('./scenes');
}

/** A scene with just what endRun and restartDataFor touch, recording what they do. */
function fakeScene(startedWith?: object) {
  const starts: [string, unknown][] = [];
  const delays: number[] = [];
  let shutdown: (() => void) | undefined;
  const drawn = (): object => ({ setDepth: drawn, setOrigin: drawn });
  const scene = {
    sys: { settings: { data: startedWith } },
    scale: { gameSize: { width: 800, height: 600 } },
    add: { rectangle: drawn },
    events: { once: (_event: string, fn: () => void) => void (shutdown = fn) },
    scene: { key: 'Game', start: (key: string, data: unknown) => void starts.push([key, data]) },
    time: {
      delayedCall: (ms: number, fn: () => void) => {
        delays.push(ms);
        fn();
      },
    },
  } as unknown as Phaser.Scene;
  return { scene, starts, delays, shutDown: () => shutdown?.() };
}

describe('finishRun', () => {
  it('counts a play without a score, which cannot be a record', async () => {
    const { finishRun } = await fresh();
    const { getStats } = await import('./achievements');
    expect(finishRun('pong')).toMatchObject({ isRecord: false, rank: 0 });
    expect(getStats('pong').plays).toBe(1);
  });

  it('reports a record and the place in the top scores', async () => {
    const { finishRun } = await fresh();
    expect(finishRun('snake', 100)).toMatchObject({ isRecord: true, rank: 1 });
    expect(finishRun('snake', 50)).toMatchObject({ isRecord: false, rank: 2 });
  });

  it('returns the trophies earned during the run, once', async () => {
    const { finishRun } = await fresh();
    const { unlock } = await import('./achievements');
    unlock('snake.bonus');
    expect(finishRun('snake', 10).earned.map((t) => t.id)).toEqual(['snake.bonus']);
    expect(finishRun('snake', 10).earned).toEqual([]);
  });
});

describe('recordGameOver', () => {
  it('records a daily run as the result of its day and words its line', async () => {
    const { recordGameOver } = await fresh();
    const { getDailyBest } = await import('./rng');
    const first = recordGameOver({ gameId: 'hop', score: 1200, detail: 'REACHED LEVEL 3', daily: '2026-11-13' });
    expect(getDailyBest('hop', '2026-11-13')).toBe(1200);
    expect(first.detail).toBe('DAILY 2026-11-13   NEW BEST TODAY');
    expect(first).toMatchObject({ isRecord: true, rank: 1 });

    const second = recordGameOver({ gameId: 'hop', score: 900, daily: '2026-11-13' });
    expect(getDailyBest('hop', '2026-11-13')).toBe(1200);
    expect(second.detail).toBe(`DAILY 2026-11-13   TODAY'S BEST ${(1200).toLocaleString()}`);
  });

  it('does not record a replay of an earlier day', async () => {
    const { recordGameOver } = await fresh();
    const { getDailyHistory } = await import('./rng');
    const result = recordGameOver({ gameId: 'hop', score: 700, detail: 'REACHED LEVEL 2', daily: '2026-11-13', dailyPast: true });
    expect(getDailyHistory('hop')).toEqual({});
    expect(result.detail).toBe("CHALLENGE 2026-11-13   NOT TODAY'S DAILY");
  });

  it('leaves the daily results alone for a normal run and keeps its detail line', async () => {
    const { recordGameOver } = await fresh();
    const { getDailyHistory } = await import('./rng');
    expect(recordGameOver({ gameId: 'hop', score: 500, detail: 'REACHED LEVEL 2' }).detail).toBe('REACHED LEVEL 2');
    expect(getDailyHistory('hop')).toEqual({});
  });
});

describe('restartDataFor', () => {
  it('prefers the recorded data, then what the scene was started with, then nothing', async () => {
    const { restartDataFor, setRestartData } = await fresh();
    expect(restartDataFor(fakeScene().scene)).toEqual({});
    const { scene } = fakeScene({ players: 1 });
    expect(restartDataFor(scene)).toEqual({ players: 1 });
    setRestartData(scene, { players: 2 });
    expect(restartDataFor(scene)).toEqual({ players: 2 });
    setRestartData(scene, undefined);
    expect(restartDataFor(scene)).toEqual({ players: 1 });
  });
});

describe('endRun', () => {
  const run = { gameId: 'snake', score: 10 };

  it('starts the game-over screen once per run, and again after the scene shuts down', async () => {
    const { endRun, SCENE } = await fresh();
    const { scene, starts, shutDown } = fakeScene();
    endRun(scene, run);
    endRun(scene, run);
    expect(starts.map(([key]) => key)).toEqual([SCENE.gameOver]);
    shutDown();
    endRun(scene, run);
    expect(starts).toHaveLength(2);
  });

  it('says the run has ended from the first call until the scene shuts down', async () => {
    const { endRun, hasEnded } = await fresh();
    const { scene, shutDown } = fakeScene();
    expect(hasEnded(scene)).toBe(false);
    endRun(scene, run, 500);
    expect(hasEnded(scene)).toBe(true);
    shutDown();
    expect(hasEnded(scene)).toBe(false);
  });

  it('waits for the delay it is given, and not at all without one', async () => {
    const { endRun } = await fresh();
    const delayed = fakeScene();
    endRun(delayed.scene, run, 500);
    expect(delayed.delays).toEqual([500]);
    expect(delayed.starts).toHaveLength(1);

    const immediate = fakeScene();
    endRun(immediate.scene, run);
    expect(immediate.delays).toEqual([]);
    expect(immediate.starts).toHaveLength(1);
  });

  it('restarts with the recorded restart data unless the run names its own', async () => {
    const { endRun, setRestartData } = await fresh();
    const recorded = fakeScene({ daily: false });
    setRestartData(recorded.scene, { daily: true });
    endRun(recorded.scene, run);
    expect(recorded.starts[0][1]).toMatchObject({ restartData: { daily: true } });

    const explicit = fakeScene();
    setRestartData(explicit.scene, { daily: true });
    endRun(explicit.scene, { ...run, restartData: { players: 2 } });
    expect(explicit.starts[0][1]).toMatchObject({ restartData: { players: 2 } });
  });
});

describe('endRun in the TURNS mode', () => {
  const clearUi = () => {
    ui.texts.length = 0;
    ui.onStart.length = 0;
    ui.fades.length = 0;
  };

  it('hands player 1\'s run over to player 2 with the score to beat, recording nothing', async () => {
    clearUi();
    const { endRun } = await fresh();
    const { getStats } = await import('./achievements');
    const { setTurnRun, TURNS_START } = await import('./turns');
    setTurnRun(true);
    const { scene, starts } = fakeScene(TURNS_START);
    endRun(scene, { gameId: 'stack', score: 1200 });
    expect(starts).toEqual([]);
    expect(ui.texts).toEqual([`PLAYER 1  ${(1200).toLocaleString()}`, 'PLAYER 2 READY']);
    // Nothing happens until someone presses start: the device changes hands first.
    expect(ui.fades).toEqual([]);
    ui.onStart.forEach((fn) => fn());
    expect(ui.fades).toEqual([['Game', { turns: true, turn: 2, firstScore: 1200 }]]);
    expect(getStats('stack').plays).toBe(0);
  });

  it('ends player 2\'s run in the match result, counting one play and no score, daily or trophy', async () => {
    clearUi();
    const { endRun } = await fresh();
    const { getCounter, getHighScore, getStats } = await import('./achievements');
    const { getDailyHistory } = await import('./rng');
    const { secondTurnData, setTurnRun } = await import('./turns');
    setTurnRun(true);
    const { scene, starts } = fakeScene(secondTurnData({ turns: true }, 1200));
    endRun(scene, { gameId: 'stack', score: 900, daily: '2026-12-04' });
    expect(starts).toEqual([]);
    expect(ui.texts).toEqual(['PLAYER 1 WINS!', `${(1200).toLocaleString()} - 900`]);
    expect(getStats('stack').plays).toBe(1);
    expect(getHighScore('stack')).toBe(0);
    expect(getDailyHistory('stack')).toEqual({});
    // The play does not add to the arcade's running total of plays, which trophies are tied to.
    expect(getCounter('arcade.plays')).toBe(0);
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
    expect(keys.filter((key) => key.includes('daily'))).toEqual([]);
  });

  it('leaves a normal run to the game-over screen', async () => {
    clearUi();
    const { endRun, SCENE } = await fresh();
    const { scene, starts } = fakeScene({ daily: true });
    endRun(scene, { gameId: 'stack', score: 900 });
    expect(starts.map(([key]) => key)).toEqual([SCENE.gameOver]);
    expect(ui.texts).toEqual([]);
  });
});

describe('trophyLine', () => {
  const trophies = (...titles: string[]) => titles.map((title) => ({ title }) as Trophy);

  it('names up to two trophies and counts the rest', async () => {
    const { trophyLine } = await fresh();
    expect(trophyLine(trophies('First'))).toBe('TROPHY: FIRST');
    expect(trophyLine(trophies('First', 'Second'))).toBe('TROPHY: FIRST, SECOND');
    expect(trophyLine(trophies('First', 'Second', 'Third'))).toBe('TROPHY: FIRST, SECOND +1 MORE');
  });
});

describe('speed assist', () => {
  it('records nothing for a slowed run', async () => {
    const scenes = await fresh();
    const frame = await import('./frame');
    frame.setGameSpeed(0.7);
    frame.markRunStart();
    expect(scenes.finishRun('snake', 100)).toEqual({ isRecord: false, rank: 0, earned: [] });
    // The game-over screen gets the mark from endRun, and keeps the run off the day's result too.
    expect(scenes.recordGameOver({ gameId: 'snake', score: 100, daily: '2026-12-04', assisted: true })).toEqual({ isRecord: false, rank: 0, earned: [], detail: scenes.ASSIST_LINE });
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
    expect(keys.filter((key) => key.includes('daily') || key.includes('trophies'))).toEqual([]);
    frame.setGameSpeed(1);
    frame.markRunStart();
    expect(scenes.finishRun('snake', 100)).toMatchObject({ isRecord: true, rank: 1 });
  });
});
