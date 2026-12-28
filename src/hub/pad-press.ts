import { nextPadPress } from './binding-decisions';

/** Sent to the settings dialog when one of its lists starts to wait for a key or button, so that any other list stops waiting. */
export const REBIND_EVENT = 'rebind-start';

/** Every button currently pressed, as "<pad>:<button>", so two pads never get confused. */
function pressedNow(): Set<string> {
  const down = new Set<string>();
  for (const pad of navigator.getGamepads?.() ?? []) {
    if (!pad?.connected) continue;
    pad.buttons.forEach((b, i) => {
      if (b.pressed) down.add(`${pad.index}:${i}`);
    });
  }
  return down;
}

/**
 * Calls `onPress` with the next button pressed on any connected gamepad, for as long as `waiting`
 * says yes. A button already down has to be let go before it can count as a press.
 */
export function waitForPadButton(waiting: () => boolean, onPress: (button: number) => void): void {
  let held = pressedNow();
  const poll = () => {
    if (!waiting()) return;
    const next = nextPadPress(held, pressedNow());
    held = next.held;
    if (next.button !== null) onPress(next.button);
    else requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
}
