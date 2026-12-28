import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import type { ArcadeControls } from './controls';
import type { MenuItem, OptionMenu } from './menu';
import type { PhonePad } from './phone-menu';
import { FakeEmitter, FakeGameObject } from './test-utils';

vi.mock('phaser', async () => (await import('./test-utils')).phaserMock());
vi.mock('./toast', () => ({ showToast: vi.fn() }));
vi.mock('./ui', async () => {
  const { FakeGameObject: Fake } = await import('./test-utils');
  return { hex: () => '#ff2e97', MUTED_COLOR: '', NEON: {}, neonText: (_scene: unknown, x: number, y: number) => new Fake(x, y) };
});
// A menu that draws nothing, so a test can read its labels and pick an option.
const picker = { items: [] as MenuItem[] };
const menu = { labels: ['', ''], items: [] as MenuItem[] };
vi.mock('./menu', () => ({
  OptionMenu: class {
    objects = [];
    constructor(_scene: unknown, _controls: unknown, opts: { items: MenuItem[] }) {
      if (opts.items.length === 3) picker.items = opts.items;
      else menu.items = opts.items;
    }
    setVisible(): void {}
    setEnabled(): void {}
    setLabel(i: number, label: string): void {
      menu.labels[i] = label;
    }
  },
}));

const PONG: PhonePad = { move: 'stick', moves: 'PADDLE' };
const SIEGE: PhonePad = { move: 'stick', moves: 'MOVE', action: 'FIRE' };

/** The addresses of the pictures the page has asked for. */
const pictures: string[] = [];
beforeEach(() => {
  pictures.length = 0;
  vi.stubGlobal('document', { title: 'Neon Pong · GH Arcade' });
  vi.stubGlobal('Image', class { set src(url: string) { pictures.push(url); } });
});
afterEach(() => void vi.unstubAllGlobals());

/** Loads the module for a site with the given pairing service, with the connection's own work switched off. */
async function setup(host: string | null = 'https://controller.plus') {
  vi.resetModules();
  vi.doMock('./phone-host', () => ({ PHONE_HOST: host }));
  const { phones: [one, phone] } = await import('./phone-link');
  vi.spyOn(one, 'show').mockReturnValue(undefined);
  const calls = {
    show: vi.spyOn(phone, 'show').mockReturnValue(undefined),
    connect: vi.spyOn(phone, 'connect').mockReturnValue(undefined),
    end: vi.spyOn(phone, 'end').mockReturnValue(undefined),
  };
  const events = new FakeEmitter();
  const time = { paused: false };
  const texts: FakeGameObject[] = [];
  const scene = {
    events,
    time,
    scale: { gameSize: { width: 800, height: 600 } },
    textures: { exists: () => true },
    add: {
      text: () => (texts.push(new FakeGameObject()), texts.at(-1)),
      image: () => new FakeGameObject(),
      rectangle: () => new FakeGameObject(),
      container: () => Object.assign(new FakeGameObject(), { add: vi.fn() }),
    },
  } as unknown as Phaser.Scene;
  const first = { addVirtual: vi.fn(), setStick: vi.fn() };
  const controls = { addVirtual: vi.fn(), setStick: vi.fn() };
  const pause = { open: vi.fn(() => true), back: vi.fn(), resume: vi.fn() };
  const module = await import('./phone-menu');
  const page = (seat: object | undefined, pad = PONG) => module.phonePage(scene, (seat ? [first, seat] : [first]) as ArcadeControls[], 'pong', pad);
  return { ...module, scene, one, first, phone, calls, events, time, texts, controls, pause, page };
}

describe('phoneLobby', () => {
  it('opens from the title and keeps both phones until the player explicitly ends one', async () => {
    const { scene, phoneLobby, controls, calls, one, phone, events } = await setup();
    const modes = { setEnabled: vi.fn() };
    const down = vi.fn(() => true);
    vi.spyOn(one, 'end').mockReturnValue(undefined);
    const ready = phoneLobby(scene, 'pong', { ...controls, justPressed: down } as unknown as ArcadeControls, modes as unknown as OptionMenu)!;
    expect(calls.end).not.toHaveBeenCalled();
    expect(one.end).not.toHaveBeenCalled();
    expect(calls.connect).not.toHaveBeenCalled();
    expect(controls.addVirtual).toHaveBeenCalledTimes(12);
    events.emit('update');
    expect(modes.setEnabled).toHaveBeenLastCalledWith(false);
    picker.items[2].onSelect();
    expect(modes.setEnabled).toHaveBeenLastCalledWith(true);
    one.state = 'playing';
    expect(ready({ players: 1, daily: true })).toBe(true);
    for (const state of ['connecting', 'waiting', 'playing', 'away'] as const) {
      phone.state = state;
      expect(ready({ players: 2 })).toBe(true);
      expect(ready({ players: 1, cpu: 'hard' })).toBe(false);
      expect(ready({ players: 1, daily: true })).toBe(false);
    }
    expect(calls.end).not.toHaveBeenCalled();
    picker.items[1].onSelect();
    menu.items[1].onSelect();
    expect(calls.end).toHaveBeenCalledOnce();
    expect(one.end).not.toHaveBeenCalled();
  });
});

describe('phonePage', () => {
  it('changes nothing on a site without a pairing service', async () => {
    const { page, scene, phoneLobby, controls, calls, phoneChooses, one } = await setup(null);
    expect(phoneLobby(scene, 'pong', controls as unknown as ArcadeControls, {} as OptionMenu)).toBeUndefined();
    expect(page(controls)).toBeUndefined();
    phoneChooses('pong');
    expect(one.show).not.toHaveBeenCalled();
    expect(controls.addVirtual).not.toHaveBeenCalled();
    expect(calls.show).not.toHaveBeenCalled();
  });

  it('offers P1 in solo and releases only the unused P2 seat', async () => {
    const { page, calls, first, one } = await setup();
    expect(page(undefined)!.label).toBe('PHONES');
    expect(first.addVirtual).toHaveBeenCalledTimes(6);
    one.stick = { x: 0.6, y: 0 };
    expect(first.setStick.mock.calls[0][0]()).toEqual(one.stick);
    expect(calls.end).toHaveBeenCalledTimes(1);
  });

  it('keeps invitations, controls, labels and rumble with the chosen player', async () => {
    const { page, controls, first, one, phone, calls, pause } = await setup();
    const connect = vi.spyOn(one, 'connect').mockReturnValue(undefined);
    const rumble = vi.spyOn(one, 'rumble').mockReturnValue(undefined);
    const other = vi.spyOn(phone, 'rumble').mockReturnValue(undefined);
    page(controls)!.create([], pause).show(true);
    picker.items[0].onSelect();
    menu.items[0].onSelect();
    expect(connect).toHaveBeenCalledWith({ id: 'gh-arcade-pong', name: 'Neon Pong P1' });
    expect(calls.connect).not.toHaveBeenCalled();
    expect(one.show).toHaveBeenCalledWith(expect.objectContaining({ playerLabel: 'PLAYER 1' }));
    expect(phone.show).toHaveBeenCalledWith(expect.objectContaining({ playerLabel: 'PLAYER 2' }));
    (first as unknown as ArcadeControls).onRumble!(0.4, 60);
    expect(rumble).toHaveBeenCalledWith(0.4, 60);
    expect(other).not.toHaveBeenCalled();
    one.stick = { x: 1, y: 0 };
    phone.stick = { x: -1, y: 0 };
    expect(first.setStick.mock.calls[0][0]().x).toBe(1);
    expect(controls.setStick.mock.calls[0][0]().x).toBe(-1);
  });

  it('adds the phone to the controls of the second seat', async () => {
    const { page, controls, phone } = await setup();
    expect(page(controls)!.label).toBe('PHONES');
    phone.stick = { x: 0, y: 1 };
    expect(controls.setStick.mock.calls[0][0]()).toEqual({ x: 0, y: 1 });
    const held = vi.spyOn(phone, 'isDown').mockImplementation((action) => action === 'pause');
    expect(controls.addVirtual.mock.calls.filter(([, down]) => down()).map(([action]) => action)).toEqual(['pause']);
    expect(held).toHaveBeenCalledTimes(6);
  });
});

describe('the phone page of the pause menu', () => {
  it('names the service and what it learns, and asks for nothing until CONNECT', async () => {
    const { page, controls, pause, calls, texts } = await setup();
    page(controls)!.create([], pause).show(true);
    picker.items[1].onSelect();
    expect(texts[0].text).toContain('controller.plus, an outside service');
    expect(texts[0].text).toContain('Nothing is sent until you choose CONNECT.');
    expect(menu.labels).toEqual(['CONNECT', 'BACK']);
    expect(calls.connect).not.toHaveBeenCalled();
    menu.items[0].onSelect();
    expect(calls.connect.mock.calls).toEqual([[{ id: 'gh-arcade-pong', name: 'Neon Pong P2' }]]);
  });

  it('follows the connection, with a way out in every state', async () => {
    const { page, controls, pause, phone, events } = await setup();
    page(controls)!.create([], pause).show(true);
    picker.items[1].onSelect();
    phone.name = 'Kim';
    phone.qr = '<svg onload="x"/>';
    const seen = (['connecting', 'waiting', 'playing', 'away', 'failed'] as const).map((state) => {
      phone.state = state;
      events.emit('update');
      return [...menu.labels];
    });
    expect(seen).toEqual([['BACK', 'CANCEL'], ['BACK', 'END P2 PHONE'], ['BACK', 'END P2 PHONE'], ['BACK', 'END P2 PHONE'], ['TRY AGAIN', 'BACK']]);
    // The service's SVG is only ever a picture, and drawn once.
    expect(pictures).toEqual(['data:image/svg+xml;charset=utf-8,%3Csvg%20onload%3D%22x%22%2F%3E']);
  });

  it('gives the phone the controls of the game, and those of the menu while it is paused', async () => {
    const { page, controls, pause, calls, time, phoneChooses, events } = await setup();
    const shown = page(controls)!.create([], pause);
    const last = () => calls.show.mock.lastCall![0];
    expect(last()).toMatchObject({ move: 'stick', parts: { left: 'stick', right: 'none' }, start: true, hint: 'START: PAUSE' });
    expect(last()).not.toHaveProperty('buttons');
    time.paused = true;
    shown.show(true);
    expect(last()).toMatchObject({ move: 'dpad', buttons: [{ id: 'face.south', label: 'OK' }], hint: 'START: RESUME' });
    phoneChooses('pong');
    expect(last()).not.toHaveProperty('start');
    events.emit('shutdown');
    expect(last()).toMatchObject({ kind: 'waiting' });
    time.paused = false;
    page(controls, SIEGE)!.create([], pause);
    expect(last()).toMatchObject({ buttons: [{ id: 'face.south', label: 'FIRE' }] });
  });

  it('pauses the game when the phone is gone, as soon as it can be paused', async () => {
    const { page, controls, pause, phone, events } = await setup();
    page(controls)!.create([], pause);
    events.emit('update');
    expect(pause.open).not.toHaveBeenCalled();
    phone.lost = true;
    pause.open.mockReturnValueOnce(false);
    events.emit('update');
    events.emit('update');
    events.emit('update');
    expect(pause.open).toHaveBeenCalledTimes(2);
  });
});
