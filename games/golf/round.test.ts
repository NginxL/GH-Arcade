import { afterEach, describe, expect, it, vi } from 'vitest';
import { anything, FakeEmitter, installMemoryStorage } from '../../shared/test-utils';
import { BEST_ROUNDS_KEY } from './best';
import { HOLES } from './holes';

vi.mock('phaser', async () => (await import('../../shared/test-utils')).phaserMock());
vi.mock('../../shared/controls', () => ({ ArcadeControls: class {} }));
vi.mock('../../shared/pause', () => ({ PauseController: class { isPaused = false; } }));
vi.mock('../../shared/menu', () => ({ OptionMenu: class {} }));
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
const ui = vi.hoisted(() => ({ texts: [] as string[] }));
vi.mock('../../shared/ui', async () => {
  const { anything: proxy } = await import('../../shared/test-utils');
  const drawn = (): object => ({ setDepth: drawn, setOrigin: drawn, setText: drawn, setColor: drawn, setShadow: drawn });
  return {
    NEON: { bg: 0x05050d, white: 0xffffff, muted: 0x8a8ab8, pink: 0xff2e97, cyan: 0x00f0ff, yellow: 0xffe45e, green: 0x3dff8a, purple: 0xa45bff, orange: 0xff8a3d, blue: 0x3d7bff },
    HUD_COLOR: '#e8e8ff',
    MUTED_COLOR: '#8a8ab8',
    HUD_LABEL_STYLE: { color: '#8a8ab8' },
    blinkingPrompt: drawn,
    burstEmitter: proxy,
    fadeInScene: () => undefined,
    fadeToScene: () => undefined,
    floatText: () => undefined,
    hudText: drawn,
    impact: () => undefined,
    neonText: (_scene: unknown, _x: number, _y: number, text: string) => {
      ui.texts.push(text);
      return drawn();
    },
    onStart: () => undefined,
    reducedMotion: () => true,
    showBanner: () => undefined,
  };
});

afterEach(() => vi.unstubAllGlobals());

/** Plays a whole round in which every player holes every tee shot. */
async function aceRound(players: number) {
  ui.texts.length = 0;
  installMemoryStorage();
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), addEventListener: () => undefined, location: { search: '' } });
  vi.resetModules();
  const { GameScene } = await import('./scenes/GameScene');
  const achievements = await import('../../shared/achievements');

  const drawn = (): object => ({ setDepth: drawn, setOrigin: drawn, setText: drawn, setColor: drawn });
  const scene = Object.assign(new GameScene(), {
    sys: { settings: { data: { players } } },
    scale: { gameSize: { width: 800, height: 600 } },
    events: new FakeEmitter(),
    input: { on: () => undefined, off: () => undefined },
    tweens: { add: () => undefined, killTweensOf: () => undefined },
    scene: { key: 'Game', start: () => undefined },
    time: { delayedCall: (_ms: number, fn: () => void) => fn() },
    add: { graphics: anything, circle: anything, rectangle: anything, container: anything, text: drawn },
  });
  scene.init({ players });
  scene.create();

  const round = scene as unknown as { strokes: number; holeOut: () => void; nextHole: () => void };
  for (let hole = 0; hole < HOLES.length; hole++) {
    for (let p = 0; p < players; p++) {
      round.strokes = 1;
      round.holeOut();
    }
    round.nextHole();
  }
  return achievements;
}

const ROUND_TROPHIES = ['golf.ace', 'golf.birdies', 'golf.under', 'golf.clean'];

describe('a finished round in GameScene', () => {
  it('unlocks the trophies and records the best round when played alone', async () => {
    const { isUnlocked } = await aceRound(1);
    expect(ROUND_TROPHIES.filter((id) => !isUnlocked(id))).toEqual([]);
    expect(localStorage.getItem(`gh-arcade:${BEST_ROUNDS_KEY}`)).not.toBeNull();
  });

  it('unlocks no trophy and records no best round in a 2-player round', async () => {
    const { getHighScore, getStats, isUnlocked } = await aceRound(2);
    expect(ui.texts.slice(-2)).toEqual(['ALL TIED', '9 - 9']);
    expect(ROUND_TROPHIES.filter(isUnlocked)).toEqual([]);
    expect(getStats('golf')).toMatchObject({ plays: 1, scoredPlays: 0, best: 0 });
    expect(getHighScore('golf')).toBe(0);
    expect(localStorage.getItem(`gh-arcade:${BEST_ROUNDS_KEY}`)).toBeNull();
  });
});
