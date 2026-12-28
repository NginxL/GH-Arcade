import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { anything, FakeControls, FakeEmitter, installMemoryStorage, installWindow } from '../../shared/test-utils';

const pause = vi.hoisted(() => ({ isPaused: false, onChange: undefined as ((paused: boolean) => void) | undefined }));
const controls = vi.hoisted(() => ({ made: undefined as unknown }));

vi.mock('phaser', async () => (await import('../../shared/test-utils')).phaserMock());
vi.mock('../../shared/controls', async () => {
  const { FakeControls: Fake } = await import('../../shared/test-utils');
  return { ArcadeControls: class extends Fake { constructor() { super(); controls.made = this; } } };
});
vi.mock('../../shared/pause', () => ({
  PauseController: class {
    constructor(_scene: unknown, _controls: unknown, opts: { onChange?: (paused: boolean) => void }) {
      pause.onChange = opts.onChange;
    }
    get isPaused() {
      return pause.isPaused;
    }
  },
}));
vi.mock('../../shared/scenes', () => ({ SCENE: { game: 'Game' }, endRun: vi.fn(), showMatchResult: vi.fn() }));
vi.mock('../../shared/sfx', () => ({ noise: vi.fn(), playNotes: vi.fn(), tone: vi.fn() }));
vi.mock('../../shared/stamps', async () => {
  const { anything: any } = await import('../../shared/test-utils');
  return { bakeTexture: any(), StampLayer: any() };
});
vi.mock('../../shared/touch', () => ({ isTouchDevice: () => false }));
vi.mock('../../shared/ui', async () => {
  const { anything: any } = await import('../../shared/test-utils');
  return Object.fromEntries(
    ['blinkingPrompt', 'burstEmitter', 'fadeInScene', 'floatText', 'HUD_COLOR', 'HUD_LABEL_STYLE', 'hudText', 'impact', 'MUTED_COLOR', 'NEON', 'neonText', 'reducedMotion', 'showBanner'].map((name) => [name, any()]),
  );
});

/** The scene's own state, as far as these tests look at it. */
interface Golf {
  init(data?: object): void;
  create(): void;
  update(time: number, deltaMs: number): void;
  power: number;
  strokes: number;
  state: string;
}

let golf: Golf;
let keys: FakeControls;

beforeEach(async () => {
  installMemoryStorage();
  installWindow();
  pause.isPaused = false;
  const { GameScene } = await import('./scenes/GameScene');
  golf = Object.assign(new GameScene() as object, { add: anything(), tweens: anything(), time: anything(), cameras: anything(), input: new FakeEmitter(), events: new FakeEmitter() }) as unknown as Golf;
  golf.init();
  golf.create();
  keys = controls.made as FakeControls;
});
afterEach(() => vi.unstubAllGlobals());

/** Holds the action key long enough for a real shot. */
function charge(): void {
  keys.pressed.add('action');
  keys.down.add('action');
  golf.update(0, 16);
  keys.pressed.clear();
  for (let i = 0; i < 10; i++) golf.update(0, 50);
}

function setPaused(on: boolean): void {
  pause.isPaused = on;
  pause.onChange?.(on);
}

it('plays a charged shot when the key is let go', () => {
  charge();
  expect(golf.power).toBeGreaterThan(0.1);
  keys.down.clear();
  golf.update(0, 16);
  expect(golf.strokes).toBe(1);
});

it('cancels a charge that a pause interrupted, without using a stroke', () => {
  charge();
  setPaused(true);
  keys.down.clear();
  golf.update(0, 16);
  setPaused(false);
  golf.update(0, 16);
  golf.update(0, 16);
  expect(golf).toMatchObject({ strokes: 0, state: 'aim', power: 0 });
});
