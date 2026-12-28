import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MenuItem } from '../../shared/menu';
import { anything, FakeEmitter, installMemoryStorage } from '../../shared/test-utils';
import { LEAD_IN_MS, MISS_PAUSE_MS, type ModeRules, MODES } from './config';
import { countsForModeBest, newTally, REPLAY_WAIT_MS, type RunTally, scoreClear, scoreStep } from './flow';
import { beginInput, nextRound, press, type RunState, startRun } from './judge';
import { clearBonus, perfectBonus, roundTotal, stepPoints } from './scoring';
import { perfectBudgetMs } from './timing';

const classic = MODES.classic;
const blitz = MODES.blitz;

/** Plays a whole round the way the scene does: every press through the judge, every outcome into the tally. */
function playRound(state: RunState, tally: RunTally, rules: ModeRules, inputMs: number): { state: RunState; tally: RunTally; perfect: boolean } {
  let run = beginInput(state);
  let perfect = false;
  for (const pad of state.sequence) {
    const before = run;
    const step = press(run, pad);
    run = step.state;
    expect(step.outcome.kind === 'correct' || step.outcome.kind === 'clear').toBe(true);
    tally = scoreStep(tally, rules, before.round);
    if (step.outcome.kind === 'clear') {
      const cleared = scoreClear(tally, rules, before.round, before.sequence.length, step.outcome.clean, inputMs);
      tally = cleared.tally;
      perfect = cleared.perfect;
    }
  }
  return { state: run, tally, perfect };
}

describe('scoreStep', () => {
  it('adds the step points of the round and nothing else', () => {
    const tally = scoreStep(newTally(), classic, 1);
    expect(tally).toEqual({ score: stepPoints(classic, 1), cleared: 0, perfects: 0 });
    expect(scoreStep(tally, classic, 4).score).toBe(stepPoints(classic, 1) + stepPoints(classic, 4));
  });

  it('does not change the tally it was given', () => {
    const tally = newTally();
    scoreStep(tally, classic, 3);
    expect(tally).toEqual(newTally());
  });
});

describe('scoreClear', () => {
  it('pays the clear bonus and counts the round', () => {
    const result = scoreClear({ score: 100, cleared: 2, perfects: 1 }, classic, 3, 5, false, 0);
    expect(result.bonus).toBe(clearBonus(classic, 3));
    expect(result.perfect).toBe(false);
    expect(result.extra).toBe(0);
    expect(result.tally).toEqual({ score: 100 + clearBonus(classic, 3), cleared: 3, perfects: 1 });
  });

  it('pays the perfect bonus for a clean round inside its budget', () => {
    const result = scoreClear(newTally(), classic, 2, 4, true, perfectBudgetMs(4));
    expect(result.perfect).toBe(true);
    expect(result.extra).toBe(perfectBonus(classic, 4));
    expect(result.tally).toEqual({ score: clearBonus(classic, 2) + perfectBonus(classic, 4), cleared: 1, perfects: 1 });
  });

  it('pays no perfect bonus for a clean round that took too long', () => {
    const result = scoreClear(newTally(), classic, 2, 4, true, perfectBudgetMs(4) + 1);
    expect(result.perfect).toBe(false);
    expect(result.tally).toEqual({ score: clearBonus(classic, 2), cleared: 1, perfects: 0 });
  });

  it('pays no perfect bonus for a replayed round, however fast', () => {
    const result = scoreClear(newTally(), blitz, 2, 4, false, 0);
    expect(result.perfect).toBe(false);
    expect(result.extra).toBe(0);
    expect(result.tally.perfects).toBe(0);
  });
});

describe('a round played through the judge', () => {
  it('pays steps plus clear plus perfect for a clean 3-step round in budget', () => {
    const start = startRun(classic.lives, [0, 2, 1]);
    const { tally, perfect, state } = playRound(start, newTally(), classic, perfectBudgetMs(3));
    expect(state.phase).toBe('cleared');
    expect(perfect).toBe(true);
    expect(tally.score).toBe(stepPoints(classic, 1) * 3 + clearBonus(classic, 1) + perfectBonus(classic, 3));
    expect(tally).toEqual({ score: roundTotal(classic, 1, 3, true), cleared: 1, perfects: 1 });
  });

  it('keeps the steps of a missed attempt but pays no perfect bonus for the replay', () => {
    const start = beginInput(startRun(classic.lives, [0, 2, 1]));
    // One right press, then a wrong one: the step is paid, a life goes and the round plays again.
    let tally = scoreStep(newTally(), classic, 1);
    const missed = press(press(start, 0).state, 3);
    expect(missed.outcome).toMatchObject({ kind: 'miss', over: false });
    const replay = playRound(missed.state, tally, classic, 0);
    tally = replay.tally;
    expect(replay.perfect).toBe(false);
    expect(tally).toEqual({ score: stepPoints(classic, 1) + roundTotal(classic, 1, 3, false), cleared: 1, perfects: 0 });
  });

  it('adds up to roundTotal for every round of a run, in both modes', () => {
    for (const rules of [classic, blitz]) {
      let state = startRun(rules.lives, [1, 3]);
      let tally = newTally();
      let expected = 0;
      for (let round = 1; round <= 8; round++) {
        const length = state.sequence.length;
        const fast = round % 2 === 1;
        const played = playRound(state, tally, rules, fast ? 0 : perfectBudgetMs(length) + 1);
        tally = played.tally;
        expected += roundTotal(rules, round, length, fast);
        expect(played.perfect).toBe(fast);
        expect(tally.score).toBe(expected);
        expect(tally.cleared).toBe(round);
        state = nextRound(played.state, [...state.sequence, round % 4]);
      }
      expect(tally.perfects).toBe(4);
    }
  });
});

describe('the end of a run', () => {
  it('replays a missed round after the miss message, less the playback lead-in', () => {
    expect(REPLAY_WAIT_MS).toBe(MISS_PAUSE_MS - LEAD_IN_MS);
    expect(REPLAY_WAIT_MS).toBeGreaterThan(0);
  });

  it('lets a normal run set its mode best, and not a daily run', () => {
    expect(countsForModeBest(false)).toBe(true);
    expect(countsForModeBest(true)).toBe(false);
  });
});

vi.mock('phaser', async () => {
  const mock = (await import('../../shared/test-utils')).phaserMock();
  return {
    default: {
      ...mock.default,
      BlendModes: { ADD: 1 },
      Math: { Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v)) },
    },
  };
});
vi.mock('../../shared/controls', () => ({ ArcadeControls: class {} }));
const pauseState = vi.hoisted(() => ({ restartData: undefined as object | undefined }));
vi.mock('../../shared/pause', () => ({
  PauseController: class {
    isPaused = false;
    constructor(_scene: unknown, _controls: unknown, opts?: { restartData?: object }) {
      pauseState.restartData = opts?.restartData;
    }
  },
}));
const menuState = vi.hoisted(() => ({ spacing: 0, items: [] as MenuItem[] }));
vi.mock('../../shared/menu', () => ({
  OptionMenu: class {
    constructor(_scene: unknown, _controls: unknown, opts: { spacing?: number; items: MenuItem[] }) {
      menuState.spacing = opts.spacing ?? 0;
      menuState.items = opts.items;
    }
  },
}));
vi.mock('../../shared/sfx', () => ({ tone: () => undefined, noise: () => undefined, playNotes: () => undefined, SUCCESS_NOTES: [] }));
vi.mock('../../shared/stamps', async () => {
  const { anything: proxy } = await import('../../shared/test-utils');
  return {
    bakeTexture: (_scene: unknown, key: string) => key,
    StampLayer: class {
      begin(): void {}
      stamp(): unknown { return proxy(); }
      end(): void {}
    },
  };
});
vi.mock('../../shared/toast', () => ({ showToast: () => undefined }));
vi.mock('../../shared/touch', () => ({ isTouchDevice: () => false }));
const ui = vi.hoisted(() => ({ texts: [] as string[], onStart: [] as (() => void)[], fades: [] as [string, unknown][], dailyLabels: 0 }));
vi.mock('../../shared/ui', async () => {
  const { anything: proxy } = await import('../../shared/test-utils');
  const drawn = (): object => ({ setDepth: drawn, setOrigin: drawn, setText: drawn, setColor: drawn, setShadow: drawn });
  return {
    NEON: { bg: 0x05050d, white: 0xffffff, muted: 0x8a8ab8, pink: 0xff2e97, cyan: 0x00f0ff, yellow: 0xffe45e, green: 0x3dff8a, purple: 0xa45bff, orange: 0xff8a3d, blue: 0x3d7bff },
    MUTED_COLOR: '#8a8ab8',
    HUD_LABEL_STYLE: { color: '#8a8ab8' },
    hex: (c: number) => `#${c.toString(16).padStart(6, '0')}`,
    addGlow: () => undefined,
    blinkingPrompt: drawn,
    burstEmitter: proxy,
    dailyHudLabel: () => void ui.dailyLabels++,
    drawGrid: () => undefined,
    fadeInScene: () => undefined,
    fadeToScene: (_scene: unknown, key: string, data: unknown, beforeStart?: () => void) => {
      beforeStart?.();
      ui.fades.push([key, data]);
    },
    floatText: () => undefined,
    hudText: drawn,
    impact: () => undefined,
    neonText: (_scene: unknown, _x: number, _y: number, text: string) => {
      ui.texts.push(text);
      return drawn();
    },
    onStart: (_scene: unknown, fn: () => void) => void ui.onStart.push(fn),
    reducedMotion: () => true,
  };
});

afterEach(() => vi.unstubAllGlobals());

describe('TURNS mode', () => {
  it('offers four spaced choices on the menu and leaves high scores, dailies and trophies alone', async () => {
    ui.texts.length = 0;
    ui.onStart.length = 0;
    ui.fades.length = 0;
    ui.dailyLabels = 0;
    menuState.items = [];
    pauseState.restartData = undefined;
    installMemoryStorage();
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), addEventListener: () => undefined, location: { search: '' } });
    vi.resetModules();

    const { MenuScene } = await import('./scenes/MenuScene');
    const { GameScene } = await import('./scenes/GameScene');
    const { loadBests } = await import('./best');
    const achievements = await import('../../shared/achievements');
    const rng = await import('../../shared/rng');
    const turns = await import('../../shared/turns');

    const hud: { x: number; text: string }[] = [];
    const starts: [string, unknown][] = [];
    const drawn = (): object => ({ setDepth: drawn, setOrigin: drawn, setText: drawn });
    const attach = <T extends object>(scene: T, data: object = {}): T =>
      Object.assign(scene, {
        sys: { settings: { data } },
        scale: { gameSize: { width: 800, height: 600 } },
        events: new FakeEmitter(),
        input: { on: () => undefined },
        tweens: { add: () => undefined },
        scene: { key: 'Game', start: (key: string, payload: unknown) => void starts.push([key, payload]) },
        time: { delayedCall: (_ms: number, fn: () => void) => fn() },
        add: {
          graphics: anything,
          image: anything,
          rectangle: drawn,
          text: (x: number, _y: number, text: string) => {
            hud.push({ x, text });
            return drawn();
          },
        },
      });

    attach(new MenuScene()).create();
    expect(menuState.items.map((item) => item.label)).toEqual(['CLASSIC', 'BLITZ', 'DAILY', 'TURNS']);
    expect(menuState.spacing).toBe(190);
    expect(hud.slice(-4).map((note) => note.x)).toEqual([115, 305, 495, 685]);
    menuState.items.find((item) => item.label === 'TURNS')!.onSelect();
    expect(turns.isTurnRun()).toBe(true);
    expect(ui.fades).toEqual([['Game', { turns: true }]]);

    type Playable = {
      run: { round: number; phase: string; sequence: number[]; lives: number; pos: number; clean: boolean };
      tally: RunTally;
      beginTurn: () => void;
      startNextRound: () => void;
      pressPad: (pad: number) => void;
      missed: (reason: 'wrong' | 'timeout', expected: number, over: boolean) => void;
    };
    hud.length = 0;
    const p1 = attach(new GameScene(), { turns: true, daily: true });
    p1.init({ turns: true, daily: true });
    p1.create();
    expect(ui.dailyLabels).toBe(0);
    expect(pauseState.restartData).toEqual({ mode: 'classic', turns: true });
    expect(hud.map((entry) => entry.text)).toContain('PLAYER 1');

    const p1Api = p1 as unknown as Playable;
    p1Api.beginTurn();
    for (const pad of [...p1Api.run.sequence]) p1Api.pressPad(pad);
    p1Api.run.round = 9;
    p1Api.startNextRound();
    p1Api.tally.perfects = 4;
    p1Api.run = { ...p1Api.run, phase: 'input', pos: p1Api.run.sequence.length - 1, clean: true };
    p1Api.pressPad(p1Api.run.sequence[p1Api.run.pos]);
    const p1Score = p1Api.tally.score;
    expect(p1Score).toBeGreaterThan(0);
    p1Api.missed('wrong', 0, true);

    expect(starts).toEqual([]);
    expect(achievements.getStats('echo').plays).toBe(0);
    expect(achievements.getCounter('echo.steps')).toBe(0);
    expect(achievements.isUnlocked('echo.round')).toBe(false);
    expect(achievements.isUnlocked('echo.perfect')).toBe(false);
    expect(loadBests()).toEqual({ classic: 0, blitz: 0 });
    expect(rng.getDailyHistory('echo')).toEqual({});

    ui.fades.length = 0;
    ui.onStart.forEach((fn) => fn());
    expect(ui.fades).toEqual([['Game', { turns: true, daily: true, turn: 2, firstScore: p1Score }]]);

    hud.length = 0;
    const p2Data = ui.fades[0][1] as { mode?: 'classic' | 'blitz'; daily?: boolean; turns?: boolean; turn?: 1 | 2; firstScore?: number };
    const p2 = attach(new GameScene(), p2Data);
    p2.init(p2Data);
    p2.create();
    expect(ui.dailyLabels).toBe(0);
    expect(hud.map((entry) => entry.text)).toEqual(expect.arrayContaining(['PLAYER 2', `BEAT ${p1Score.toLocaleString()}`]));

    ui.texts.length = 0;
    (p2 as unknown as Playable).missed('wrong', 0, true);

    expect(starts).toEqual([]);
    expect(ui.texts).toEqual(['PLAYER 1 WINS!', `${p1Score.toLocaleString()} - 0`]);
    expect(achievements.getStats('echo')).toMatchObject({ plays: 1, scoredPlays: 0, best: 0 });
    expect(achievements.getHighScore('echo')).toBe(0);
    expect(achievements.getCounter('arcade.plays')).toBe(1);
    expect(achievements.getCounter('echo.steps')).toBe(0);
    expect(achievements.isUnlocked('echo.round')).toBe(false);
    expect(achievements.isUnlocked('echo.perfect')).toBe(false);
    expect(loadBests()).toEqual({ classic: 0, blitz: 0 });
    expect(rng.getDailyHistory('echo')).toEqual({});
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
    expect(keys.filter((key) => key.includes('daily') || key.includes('mode-best'))).toEqual([]);
  });
});
