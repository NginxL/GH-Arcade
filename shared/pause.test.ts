import { afterEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { ArcadeControls } from './controls';
import type { MenuItem } from './menu';
import type { PauseOptions, PausePage } from './pause';
import type { Settings } from './settings';
import { FakeEmitter, FakeGameObject, installMemoryStorage } from './test-utils';

vi.mock('phaser', async () => (await import('./test-utils')).phaserMock());
vi.mock('./achievements', () => ({ clearRecentUnlocks: vi.fn() }));
const touch = { value: false };
vi.mock('./device', () => ({ isTouchDevice: () => touch.value }));
// The scene counts as ended while this is set, as after endRun().
const ended = { value: false };
vi.mock('./scenes', () => ({
  SCENE: { menu: 'Menu', game: 'Game', gameOver: 'GameOver' },
  hasEnded: () => ended.value,
  restartDataFor: () => ({ restarted: true }),
  setRestartData: vi.fn(),
  toArcade: vi.fn(),
}));
vi.mock('./ui', async () => {
  const { FakeGameObject: Fake } = await import('./test-utils');
  return { HUD_LABEL_STYLE: { fontFamily: 'pixel', fontSize: '10px', color: '#8a8ab8' }, NEON: {}, neonText: (_scene: unknown, x: number, y: number, text: string) => Object.assign(new Fake(x, y), { text }) };
});
vi.mock('./sfx', () => {
  let muted = false;
  return { isMuted: () => muted, setMuted: (on: boolean) => void (muted = on) };
});
// A menu that draws nothing and remembers what it was told, so a test can pick an option by its label.
vi.mock('./menu', () => {
  class OptionMenu {
    static instances: OptionMenu[] = [];
    readonly objects: unknown[] = [];
    readonly labels: string[];
    enabled: boolean;
    visible = true;
    constructor(
      _scene: unknown,
      _controls: unknown,
      readonly opts: { items: MenuItem[]; enabled?: boolean },
    ) {
      this.labels = opts.items.map((item) => item.label);
      this.enabled = opts.enabled ?? true;
      OptionMenu.instances.push(this);
    }
    setEnabled(on: boolean): void {
      this.enabled = on;
    }
    setVisible(on: boolean): void {
      this.visible = on;
    }
    setLabel(index: number, label: string): void {
      this.labels[index] = label;
    }
  }
  return { OptionMenu };
});

afterEach(() => {
  vi.unstubAllGlobals();
  ended.value = false;
  touch.value = false;
});

interface StubMenu {
  opts: { items: MenuItem[] };
  labels: string[];
  enabled: boolean;
  visible: boolean;
}

/** Builds a PauseController on a fake scene, with the page's window events captured. */
async function setup(opts: PauseOptions = {}, settings: Partial<Settings> = {}, sceneKeys: Record<string, unknown> = { Menu: {}, Game: {} }) {
  installMemoryStorage();
  const win = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('window', win);
  vi.resetModules();
  (await import('./settings')).updateSettings(settings);
  const { PauseController } = await import('./pause');
  const { PAUSE_REQUEST_EVENT, PAUSE_STATE_EVENT } = await import('./pause-events');
  const menus = ((await import('./menu')).OptionMenu as unknown as { instances: StubMenu[] }).instances;
  // The stand-in outlives a module reset, so start each test with no menus from the one before.
  menus.length = 0;

  const states: { paused: boolean; available: boolean }[] = [];
  win.addEventListener(PAUSE_STATE_EVENT, (e) => states.push((e as CustomEvent).detail));

  const events = new FakeEmitter();
  const gameEvents = new FakeEmitter();
  const sceneCalls = { restart: vi.fn(), start: vi.fn() };
  const tweens = { pauseAll: vi.fn(), resumeAll: vi.fn() };
  const world = { pause: vi.fn(), resume: vi.fn() };
  const time = { paused: false };
  // The overlay is built from the dim, the title, the hint and then the menus' objects.
  let overlayParts: FakeGameObject[] = [];
  const scene = {
    events,
    game: { events: gameEvents },
    scale: { gameSize: { width: 800, height: 600 } },
    add: { rectangle: () => new FakeGameObject(), text: () => new FakeGameObject(),
      container: (_x: number, _y: number, parts: FakeGameObject[]) => {
        overlayParts = parts;
        return new FakeGameObject();
      },
    },
    scene: { manager: { keys: sceneKeys }, ...sceneCalls },
    tweens,
    time,
    physics: { world },
  } as unknown as Phaser.Scene;

  const pressed = new Set<string>();
  const controls = { seated: false, justPressed: (name: string) => pressed.has(name) } as unknown as ArcadeControls<string>;
  const pause = new PauseController(scene, controls, opts);
  const [main, settingsMenu, touchMenu] = menus;

  return {
    pause,
    states,
    tweens,
    world,
    time,
    sceneCalls,
    main,
    settingsMenu,
    touchMenu,
    /** Model Phaser's order: preupdate, physics/clock listeners, update and custom game logic. */
    frame(...names: string[]) {
      names.forEach((n) => pressed.add(n));
      events.emit('preupdate', 0, 16);
      const physicsCouldStep = !time.paused;
      events.emit('update', 0, 16);
      const gameCouldStep = !pause.isPaused;
      pressed.clear();
      events.emit('postupdate');
      return { physicsCouldStep, gameCouldStep };
    },
    endFrame: () => events.emit('postupdate'),
    blur: () => gameEvents.emit('blur'),
    hide: () => gameEvents.emit('hidden'),
    padLost: () => win.dispatchEvent(new Event('gamepaddisconnected')),
    request: () => win.dispatchEvent(new Event(PAUSE_REQUEST_EVENT)),
    shutdown: () => events.emit('shutdown'),
    /** Picks an option of a menu by its original label. */
    choose(menu: StubMenu, label: string) {
      const item = menu.opts.items.find((i) => i.label === label);
      if (!item) throw new Error(`no ${label} option`);
      item.onSelect();
    },
    volume: async () => (await import('./settings')).getSettings().volume,
    /** The line under the menu. */
    hint: () => overlayParts[2],
  };
}

describe('pausing', () => {
  it('announces a pausable game when it is created', async () => {
    const { states, pause } = await setup();
    expect(states).toEqual([{ paused: false, available: true }]);
    expect(pause.isPaused).toBe(false);
  });

  it('freezes time, tweens and physics, shows the menu and tells the page', async () => {
    const onChange = vi.fn();
    const { pause, time, tweens, world, states, main, settingsMenu } = await setup({ onChange });
    pause.toggle();
    expect(pause.isPaused).toBe(true);
    expect(time.paused).toBe(true);
    expect(tweens.pauseAll).toHaveBeenCalledTimes(1);
    expect(world.pause).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toEqual({ paused: true, available: true });
    expect(onChange).toHaveBeenCalledWith(true);
    expect(main).toMatchObject({ enabled: true, visible: true });
    expect(settingsMenu).toMatchObject({ enabled: false, visible: false });
  });

  it('resumes: everything runs again and the menus are switched off', async () => {
    const onChange = vi.fn();
    const { pause, time, tweens, world, states, main } = await setup({ onChange });
    pause.toggle();
    pause.toggle();
    expect(time.paused).toBe(false);
    expect(tweens.resumeAll).toHaveBeenCalledTimes(1);
    expect(world.resume).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toEqual({ paused: false, available: true });
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(main).toMatchObject({ enabled: false, visible: false });
  });

  it('stays "paused" for the rest of the frame it was resumed in', async () => {
    const { pause, endFrame } = await setup();
    pause.toggle();
    pause.toggle();
    // The press that resumed is still "just pressed" this frame and must not reach the game.
    expect(pause.isPaused).toBe(true);
    endFrame();
    expect(pause.isPaused).toBe(false);
  });

  it('cannot be paused while the game says no, but can always be resumed', async () => {
    let allowed = false;
    const { pause, endFrame } = await setup({ canPause: () => allowed });
    pause.toggle();
    expect(pause.isPaused).toBe(false);
    allowed = true;
    pause.toggle();
    expect(pause.isPaused).toBe(true);
    allowed = false;
    pause.toggle();
    endFrame();
    expect(pause.isPaused).toBe(false);
  });

  it('cannot be paused once the run has ended, whatever the game allows', async () => {
    const { pause, frame, blur, hide, endFrame } = await setup({ canPause: () => true });
    ended.value = true;
    pause.toggle();
    frame('pause');
    blur();
    hide();
    expect(pause.isPaused).toBe(false);
    // A game that was already paused when it ended can still be resumed.
    ended.value = false;
    pause.toggle();
    ended.value = true;
    pause.toggle();
    endFrame();
    expect(pause.isPaused).toBe(false);
  });

  it('force-resume does nothing to a running game and resumes a paused one', async () => {
    const { pause, time, endFrame, tweens } = await setup();
    pause.toggle(true);
    expect(time.paused).toBe(false);
    expect(tweens.pauseAll).not.toHaveBeenCalled();
    pause.toggle();
    pause.toggle(true);
    endFrame();
    expect(pause.isPaused).toBe(false);
    expect(time.paused).toBe(false);
  });
});

describe('what pauses the game', () => {
  it('the Pause key or button toggles it', async () => {
    const { pause, frame } = await setup();
    frame('pause');
    expect(pause.isPaused).toBe(true);
    frame('pause');
    expect(pause.isPaused).toBe(false);
  });

  it('the pause button on the page toggles it', async () => {
    const { pause, request, endFrame } = await setup();
    request();
    expect(pause.isPaused).toBe(true);
    request();
    endFrame();
    expect(pause.isPaused).toBe(false);
  });

  it('losing focus pauses a running game and leaves a paused one paused', async () => {
    const { pause, blur, tweens } = await setup();
    blur();
    expect(pause.isPaused).toBe(true);
    blur();
    expect(pause.isPaused).toBe(true);
    expect(tweens.pauseAll).toHaveBeenCalledTimes(1);
    expect(tweens.resumeAll).not.toHaveBeenCalled();
  });

  it('hiding the page pauses a running game and leaves a paused one paused', async () => {
    const { pause, hide, tweens } = await setup();
    hide();
    expect(pause.isPaused).toBe(true);
    hide();
    expect(pause.isPaused).toBe(true);
    expect(tweens.pauseAll).toHaveBeenCalledTimes(1);
    expect(tweens.resumeAll).not.toHaveBeenCalled();
  });

  it('a gamepad dropping out does the same', async () => {
    const { pause, padLost, tweens } = await setup();
    padLost();
    expect(pause.isPaused).toBe(true);
    padLost();
    expect(pause.isPaused).toBe(true);
    expect(tweens.resumeAll).not.toHaveBeenCalled();
  });
});

describe('the pause menu', () => {
  it('offers MAIN MENU only when the game has a menu scene', async () => {
    const withMenu = await setup();
    expect(withMenu.main.labels).toEqual(['RESUME', 'RESTART', 'SETTINGS', 'MAIN MENU', 'ARCADE']);
    const without = await setup({}, {}, { Game: {} });
    expect(without.main.labels).toEqual(['RESUME', 'RESTART', 'SETTINGS', 'ARCADE']);
  });

  it('RESUME resumes, and RESTART unfreezes before restarting with the restart data', async () => {
    const { pause, main, choose, time, sceneCalls, endFrame } = await setup();
    pause.toggle();
    choose(main, 'RESUME');
    endFrame();
    expect(pause.isPaused).toBe(false);
    pause.toggle();
    choose(main, 'RESTART');
    expect(time.paused).toBe(false);
    expect(sceneCalls.restart).toHaveBeenCalledWith({ restarted: true });
  });

  it('opens the settings page with the current values, and BACK returns to the main page', async () => {
    const { pause, main, settingsMenu, choose } = await setup({}, { volume: 0.4, muted: true });
    pause.toggle();
    choose(main, 'SETTINGS');
    expect(settingsMenu).toMatchObject({ enabled: true, visible: true });
    expect(main).toMatchObject({ enabled: false, visible: false });
    expect(settingsMenu.labels.slice(0, 5)).toEqual(['VOLUME  40%', 'SOUND  OFF', 'MOTION  FULL', 'COLORS  NEON', 'RUMBLE  ON']);
    choose(settingsMenu, 'BACK');
    expect(main).toMatchObject({ enabled: true, visible: true });
    expect(settingsMenu).toMatchObject({ enabled: false, visible: false });
  });

  it('changes sound, motion, colors and rumble both ways', async () => {
    const { settingsMenu, choose } = await setup();
    const { getSettings } = await import('./settings');
    const before = { ...getSettings() };
    for (const [option, index, label] of [
      ['SOUND', 1, 'SOUND  OFF'],
      ['MOTION', 2, 'MOTION  REDUCED'],
      ['COLORS', 3, 'COLORS  COLORBLIND'],
      ['RUMBLE', 4, 'RUMBLE  OFF'],
    ] as const) {
      choose(settingsMenu, option);
      expect(settingsMenu.labels[index]).toBe(label);
      expect(getSettings()).not.toEqual(before);
      choose(settingsMenu, option);
      expect(getSettings()).toEqual(before);
    }
  });

  it('offers the touch controls page only on a touch screen', async () => {
    const { settingsMenu, touchMenu } = await setup();
    expect(settingsMenu.labels).not.toContain('TOUCH CONTROLS');
    expect(touchMenu).toBeUndefined();
  });

  it('changes the size, layout and vibration of the touch controls, and goes back to the settings', async () => {
    touch.value = true;
    const { pause, main, settingsMenu, touchMenu, choose } = await setup();
    const { getSettings } = await import('./settings');
    pause.toggle();
    choose(main, 'SETTINGS');
    choose(settingsMenu, 'TOUCH CONTROLS');
    expect(touchMenu).toMatchObject({ enabled: true, visible: true });
    expect(settingsMenu).toMatchObject({ enabled: false, visible: false });
    expect(touchMenu.labels).toEqual(['BUTTONS  100%', 'LAYOUT  RIGHT-HANDED', 'VIBRATION  ON', 'BACK']);
    choose(touchMenu, 'BUTTONS');
    choose(touchMenu, 'LAYOUT');
    choose(touchMenu, 'VIBRATION');
    expect(touchMenu.labels).toEqual(['BUTTONS  110%', 'LAYOUT  LEFT-HANDED', 'VIBRATION  OFF', 'BACK']);
    expect(getSettings().touch).toEqual({ scale: 1.1, mirrored: true, haptics: false });
    choose(touchMenu, 'BACK');
    expect(settingsMenu).toMatchObject({ enabled: true, visible: true });
    expect(touchMenu).toMatchObject({ enabled: false, visible: false });
  });

  it('steps the volume up by a fifth, wrapping to 0 after 100%', async () => {
    const { settingsMenu, choose, volume } = await setup({}, { volume: 0.8 });
    choose(settingsMenu, 'VOLUME');
    expect(await volume()).toBe(1);
    choose(settingsMenu, 'VOLUME');
    expect(await volume()).toBe(0);
    choose(settingsMenu, 'VOLUME');
    expect(await volume()).toBe(0.2);
    expect(settingsMenu.labels[0]).toBe('VOLUME  20%');
  });

  it('steps a hand-edited volume to the next fifth', async () => {
    const { settingsMenu, choose, volume } = await setup({}, { volume: 0.75 });
    choose(settingsMenu, 'VOLUME');
    expect(await volume()).toBe(1);
  });

  it('steps the game speed down and back to full speed, and says what a slowed run costs', async () => {
    const { pause, main, settingsMenu, choose, hint } = await setup();
    const { ASSIST_HINT } = await import('./pause');
    const speed = async () => (await import('./settings')).getSettings().gameSpeed;
    pause.toggle();
    choose(main, 'SETTINGS');
    expect(settingsMenu.labels[5]).toBe('SPEED  100%');
    expect(hint().text).not.toBe(ASSIST_HINT);
    choose(settingsMenu, 'SPEED');
    expect(await speed()).toBe(0.85);
    expect(settingsMenu.labels[5]).toBe('SPEED  85% ASSIST');
    expect(hint().text).toBe(ASSIST_HINT);
    choose(settingsMenu, 'SPEED');
    expect(await speed()).toBe(0.7);
    choose(settingsMenu, 'SPEED');
    expect(await speed()).toBe(1);
    expect(settingsMenu.labels[5]).toBe('SPEED  100%');
    expect(hint().text).not.toBe(ASSIST_HINT);
  });

  it('cycling SPEED while paused and resuming at full speed does not mark the run', async () => {
    const { pause, main, settingsMenu, choose, frame: tick } = await setup();
    const frame = await import('./frame');
    (await import('./settings')).onSettingsChange((s) => frame.setGameSpeed(s.gameSpeed));
    frame.markRunStart();
    pause.toggle();
    choose(main, 'SETTINGS');
    for (let i = 0; i < 3; i++) {
      choose(settingsMenu, 'SPEED');
      tick();
    }
    choose(settingsMenu, 'BACK');
    choose(main, 'RESUME');
    tick();
    expect(frame.gameSpeed()).toBe(1);
    expect(frame.runAssisted()).toBe(false);
  });

  it('a slowed run is an assisted one until RESTART begins a new run at full speed', async () => {
    const { pause, main, settingsMenu, choose, frame: tick } = await setup();
    const frame = await import('./frame');
    // The game shell keeps the frame speed in step with the setting; here the test stands in for it.
    (await import('./settings')).onSettingsChange((s) => frame.setGameSpeed(s.gameSpeed));
    frame.markRunStart();
    pause.toggle();
    choose(settingsMenu, 'SPEED');
    expect(frame.runAssisted()).toBe(false);
    choose(settingsMenu, 'BACK');
    expect(tick('pause')).toEqual({ physicsCouldStep: false, gameCouldStep: false });
    expect(frame.runAssisted()).toBe(false);
    expect(tick()).toEqual({ physicsCouldStep: true, gameCouldStep: true });
    expect(frame.runAssisted()).toBe(true);

    pause.toggle();
    choose(settingsMenu, 'SPEED');
    choose(settingsMenu, 'SPEED');
    expect(frame.gameSpeed()).toBe(1);
    expect(frame.runAssisted()).toBe(true);
    choose(main, 'RESTART');
    expect(frame.runAssisted()).toBe(false);
  });

  it('counts an already simulated slow frame when the pause key stops its custom update', async () => {
    const { frame: tick } = await setup();
    const frame = await import('./frame');
    frame.markRunStart();
    frame.setGameSpeed(0.7);

    expect(tick('pause')).toEqual({ physicsCouldStep: true, gameCouldStep: false });
    expect(frame.runAssisted()).toBe(true);
  });

  it('RESTART while slowed begins another assisted run', async () => {
    const { pause, main, choose, frame: tick } = await setup({}, { gameSpeed: 0.7 });
    const frame = await import('./frame');
    frame.setGameSpeed(0.7);
    pause.toggle();
    choose(main, 'RESTART');
    expect(frame.runAssisted()).toBe(false);
    tick();
    expect(frame.runAssisted()).toBe(true);
  });

  it('the Mute key toggles sound, on the settings page too', async () => {
    const { pause, main, choose, frame } = await setup();
    const sfx = await import('./sfx');
    frame('mute');
    expect(sfx.isMuted()).toBe(true);
    pause.toggle();
    choose(main, 'SETTINGS');
    frame('mute');
    expect(sfx.isMuted()).toBe(false);
  });

  it('shows a page the game adds, from its option or when the page asks for it', async () => {
    const show = vi.fn();
    let ask!: Parameters<PausePage['create']>[1];
    const page: PausePage = { label: 'PHONE FOR P2', create: (_controls, api) => ((ask = api), { objects: [], show }) };
    let canPause = true;
    const { pause, main, choose, frame } = await setup({ page, canPause: () => canPause });
    expect(main.labels).toEqual(['RESUME', 'RESTART', 'PHONE FOR P2', 'SETTINGS', 'MAIN MENU', 'ARCADE']);
    pause.toggle();
    expect(show).toHaveBeenLastCalledWith(false);
    choose(main, 'PHONE FOR P2');
    expect(show).toHaveBeenLastCalledWith(true);
    expect(main.visible).toBe(false);
    ask.back();
    expect(show).toHaveBeenLastCalledWith(false);
    expect(main).toMatchObject({ enabled: true, visible: true });
    ask.resume();
    frame();
    expect(pause.isPaused).toBe(false);

    canPause = false;
    expect(ask.open()).toBe(false);
    expect(show).toHaveBeenLastCalledWith(false);
    canPause = true;
    expect(ask.open()).toBe(true);
    expect(pause.isPaused).toBe(true);
    expect(show).toHaveBeenLastCalledWith(true);
  });
});

describe('scene shutdown', () => {
  it('removes its listeners and tells the page there is nothing to pause', async () => {
    const { pause, states, shutdown, request, blur, hide, padLost, frame } = await setup();
    shutdown();
    expect(states.at(-1)).toEqual({ paused: false, available: false });
    const sent = states.length;
    request();
    blur();
    hide();
    padLost();
    frame('pause');
    expect(pause.isPaused).toBe(false);
    expect(states).toHaveLength(sent);
  });
});
