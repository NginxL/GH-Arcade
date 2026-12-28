import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { announce, ANNOUNCER_ID } from './announce';

let region: { textContent: string };
beforeEach(() => {
  region = { textContent: '' };
  vi.stubGlobal('document', { getElementById: (id: string) => (id === ANNOUNCER_ID ? region : null) });
});
afterEach(() => vi.unstubAllGlobals());

it('reads what is announced together as one message', async () => {
  announce('PAUSED');
  announce('Sound is off.');
  announce('RESUME, 1 of 5');
  await Promise.resolve();
  expect(region.textContent).toBe('PAUSED. Sound is off. RESUME, 1 of 5');
});

it('replaces the last message, and changes the page even when the words are the same', async () => {
  announce('RESUME');
  await Promise.resolve();
  const first = region.textContent;
  announce('RESUME');
  await Promise.resolve();
  expect(region.textContent).not.toBe(first);
  expect(region.textContent.trim()).toBe('RESUME');
});

it('is silent on a page without the live region', async () => {
  vi.stubGlobal('document', undefined);
  announce('RESUME');
  await expect(Promise.resolve()).resolves.toBeUndefined();
});
