import { FIXED_DT } from '../tuning';

const MAX_STEPS = 5; // clamp after a stall instead of spiralling

/**
 * Fixed-timestep simulation with a decoupled render callback.
 *
 * The simulation must never see a variable dt: seeded RNG plus a fixed step is what makes a run
 * reproducible. `simSeconds` turns a real frame into the time to simulate: 0 while paused, less
 * than the frame when the arcade's speed assist is on. `render` is also told how far the time has
 * gone into the next step (0 to 1), so it can draw between two steps.
 */
export function startLoop(simSeconds: (frameSeconds: number) => number, step: (dt: number) => void, render: (frameSeconds: number, blend: number) => void): void {
  let last = performance.now();
  let accumulator = 0;

  const tick = (now: number): void => {
    const frame = Math.min(Math.max(now - last, 0) / 1000, 0.25);
    last = now;
    accumulator += simSeconds(frame);

    let steps = 0;
    while (accumulator >= FIXED_DT && steps < MAX_STEPS) {
      step(FIXED_DT);
      accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_STEPS) accumulator = 0;

    render(frame, Math.min(1, accumulator / FIXED_DT));
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
