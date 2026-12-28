import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anything, installMemoryStorage } from './test-utils';

/**
 * In a Daily everyone meets the same saucers and motherships at the same times, however well they
 * play. These run the real scenes' own clocks with everything they draw and play faked.
 */
vi.mock('phaser', async () => (await import('./test-utils')).phaserMock());
vi.mock('./controls', () => ({ ArcadeControls: class {} }));
vi.mock('./pause', () => ({ PauseController: class {} }));
vi.mock('./scenes', () => ({ SCENE: { game: 'Game' }, endRun: vi.fn() }));
vi.mock('./sfx', () => ({ noise: vi.fn(), playNotes: vi.fn(), SUCCESS_NOTES: [], tone: vi.fn() }));
vi.mock('./ui', async () => {
  const { anything: any } = await import('./test-utils');
  return Object.fromEntries(
    ['addGlow', 'burstEmitter', 'dailyHudLabel', 'fadeInScene', 'floatText', 'HUD_LABEL_STYLE', 'HUD_STYLE', 'impact', 'NEON', 'neonText', 'reducedMotion', 'showBanner'].map((name) => [name, any()]),
  );
});

beforeEach(() => {
  installMemoryStorage();
  // One fixed Daily, so the test does not change with the calendar.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const FRAME_MS = 1000 / 60;
const MINUTES = 4;

interface Visit {
  at: number;
  from: string;
}

type Scene = Record<string, unknown> & { init(data: object): void };

/** Runs a scene's visitor clock for a few minutes and lists each arrival: when, and from where. */
async function visits(game: 'siege' | 'astro', field: string, step: string, act: (scene: Scene, sinceArrival: number) => void): Promise<Visit[]> {
  const { GameScene } = game === 'siege' ? await import('../games/siege/scenes/GameScene') : await import('../games/astro/scenes/GameScene');
  const scene = Object.assign(new GameScene() as object, { add: anything(), burst: anything(), motherImg: anything(), scoreText: anything(), waveText: anything() }) as unknown as Scene;
  scene.init({ daily: true });
  Object.assign(scene, { wave: 3, rocks: [{}], bullets: [] });
  const seen: Visit[] = [];
  let arrived = 0;
  for (let t = 0; t < MINUTES * 60_000; t += FRAME_MS) {
    const before = scene[field];
    (scene[step] as (dt: number, ms: number) => void).call(scene, FRAME_MS / 1000, FRAME_MS);
    const now = scene[field] as { x: number; y?: number } | null;
    if (now && !before) {
      arrived = t;
      seen.push({ at: t, from: `${now.x < 0 ? 'left' : 'right'} ${now.y ?? ''}` });
    }
    if (now) act(scene, t - arrived);
  }
  return seen;
}

/** The same visits, give or take a few frames of rounding. */
function expectSame(a: Visit[], b: Visit[]): void {
  expect(a.map((v) => v.from)).toEqual(b.map((v) => v.from));
  a.forEach((v, i) => expect(Math.abs(v.at - b[i].at)).toBeLessThan(100 * (i + 1)));
}

describe('the visitors of a Daily', () => {
  it('Star Siege: come at the same times and from the same sides whether or not they are shot', async () => {
    const missed = await visits('siege', 'mothership', 'updateMothership', () => undefined);
    const shot = await visits('siege', 'mothership', 'updateMothership', (scene, since) => since > 1500 && (scene.killMothership as () => void)());
    expect(missed.length).toBeGreaterThan(5);
    expectSame(shot, missed);
  });

  it('Astro Blaster: come at the same times and places however soon they are shot', async () => {
    const missed = await visits('astro', 'ufo', 'updateUfo', () => undefined);
    const kill = (after: number) => (scene: Scene, since: number) => since > after && (scene.destroyUfo as (scored: boolean) => void)(true);
    expect(missed.length).toBeGreaterThan(5);
    expectSame(await visits('astro', 'ufo', 'updateUfo', kill(300)), missed);
    expectSame(await visits('astro', 'ufo', 'updateUfo', kill(3000)), missed);
  });
});
