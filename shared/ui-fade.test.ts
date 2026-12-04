import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeEmitter, installMemoryStorage, installWindow } from './test-utils';

vi.mock('phaser', async () => (await import('./test-utils')).phaserMock());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function load() {
  installMemoryStorage();
  installWindow();
  return import('./ui');
}

function fakeScene() {
  const fades: { kind: 'in' | 'out'; args: number[] }[] = [];
  const started: { key: string; data?: object }[] = [];
  const camera = Object.assign(new FakeEmitter(), {
    fadeIn: (...args: number[]) => void fades.push({ kind: 'in', args }),
    fadeOut: (...args: number[]) => void fades.push({ kind: 'out', args }),
  });
  const scene = { cameras: { main: camera }, scene: { start: (key: string, data?: object) => void started.push({ key, data }) } };
  return { scene, camera, fades, started };
}

describe('scene fades', () => {
  it('fadeRgb splits a color into red, green and blue, the background by default', async () => {
    const { fadeRgb, NEON } = await load();
    expect(fadeRgb(0x123456)).toEqual([0x12, 0x34, 0x56]);
    expect(fadeRgb()).toEqual(fadeRgb(NEON.bg));
    expect(fadeRgb()).toEqual([5, 5, 13]);
  });

  it('fadeInScene fades in from the background color over a quarter second', async () => {
    const { fadeInScene } = await load();
    const { scene, fades } = fakeScene();
    fadeInScene(scene as never);
    fadeInScene(scene as never, 400);
    expect(fades).toEqual([
      { kind: 'in', args: [250, 5, 5, 13] },
      { kind: 'in', args: [400, 5, 5, 13] },
    ]);
  });

  it('fadeOutScene fades out to the same color', async () => {
    const { fadeOutScene } = await load();
    const { scene, fades } = fakeScene();
    fadeOutScene(scene as never);
    expect(fades).toEqual([{ kind: 'out', args: [250, 5, 5, 13] }]);
  });

  it('fadeToScene starts the next scene once the fade out has finished', async () => {
    const { fadeToScene } = await load();
    const { scene, camera, fades, started } = fakeScene();
    fadeToScene(scene as never, 'Game', { level: 2 });
    expect(fades).toEqual([{ kind: 'out', args: [250, 5, 5, 13] }]);
    expect(started).toEqual([]);
    camera.emit('camerafadeoutcomplete');
    expect(started).toEqual([{ key: 'Game', data: { level: 2 } }]);
  });
});

describe('HUD colors', () => {
  it('the HUD styles are built from the named colors, unchanged', async () => {
    const { HUD_COLOR, HUD_LABEL_STYLE, HUD_STYLE, MUTED_COLOR } = await load();
    expect(HUD_COLOR).toBe('#e8e8ff');
    expect(MUTED_COLOR).toBe('#8a8ab8');
    expect(HUD_STYLE.color).toBe(HUD_COLOR);
    expect(HUD_LABEL_STYLE.color).toBe(MUTED_COLOR);
  });
});
