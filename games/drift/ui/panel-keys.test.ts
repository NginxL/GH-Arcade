import { afterEach, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../shared/test-utils';

afterEach(() => vi.unstubAllGlobals());

async function withKeys(bindings: object) {
  installMemoryStorage({ 'gh-arcade:settings': JSON.stringify({ bindings }) });
  vi.resetModules();
  return import('./panel-keys');
}

it('takes the default keys, WASD included', async () => {
  const { keyStep, selectKeys } = await withKeys({});
  expect([87, 65, 38, 37].map(keyStep)).toEqual([-1, -1, -1, -1]);
  expect([83, 68, 40, 39].map(keyStep)).toEqual([1, 1, 1, 1]);
  expect(keyStep(13)).toBe(0);
  expect(selectKeys()).toEqual(expect.arrayContaining([13, 32]));
});

it('follows rebound keys and keeps Enter, Space and the arrows', async () => {
  const { keyStep, selectKeys } = await withKeys({ action: { code: 75, label: 'K' }, up: { code: 73, label: 'I' } });
  expect(selectKeys()).toEqual([75, 13, 32]);
  expect(keyStep(73)).toBe(-1);
  expect(keyStep(38)).toBe(-1);
});

it('gives up a fallback key that has another job', async () => {
  const { keyStep, selectKeys } = await withKeys({ action: { code: 75, label: 'K' }, pause: { code: 32, label: 'SPACE' }, up: { code: 73, label: 'I' }, mute: { code: 38, label: 'UP' } });
  expect(selectKeys()).toEqual([75, 13]);
  expect(keyStep(38)).toBe(0);
});
