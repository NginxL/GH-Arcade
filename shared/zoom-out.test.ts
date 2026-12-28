import { afterEach, expect, it, vi } from 'vitest';
import { letZoomOut } from './zoom-out';

afterEach(() => vi.unstubAllGlobals());

it('takes two-finger touches from the game only while the page is zoomed in', () => {
  const heard: Record<string, (e: unknown) => void> = {};
  let resized = () => undefined as void;
  const view = { scale: 1, addEventListener: (_type: string, fn: () => void) => void (resized = fn) };
  const toggle = vi.fn();
  vi.stubGlobal('window', { visualViewport: view, addEventListener: (type: string, fn: (e: unknown) => void) => void (heard[type] = fn) });
  vi.stubGlobal('document', { documentElement: { classList: { toggle } } });
  letZoomOut();
  const taken = (type: string, fingers: number) => {
    const stopImmediatePropagation = vi.fn();
    heard[type]({ touches: { length: fingers }, stopImmediatePropagation });
    return stopImmediatePropagation.mock.calls.length === 1;
  };

  expect([taken('touchstart', 2), taken('touchmove', 2)]).toEqual([false, false]);
  view.scale = 2;
  resized();
  expect(toggle).toHaveBeenLastCalledWith('zoomed', true);
  expect([taken('touchstart', 2), taken('touchmove', 2), taken('touchstart', 1)]).toEqual([true, true, false]);
  view.scale = 1;
  resized();
  expect(toggle).toHaveBeenLastCalledWith('zoomed', false);
});
