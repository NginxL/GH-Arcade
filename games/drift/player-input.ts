import * as THREE from 'three';
import { keyCodeOf } from '../../shared/default-keys';
import { ownControls } from '../../shared/own-controls';
import { getSettings, keyCodesFor, padButtonFor, type RebindableAction } from '../../shared/settings';
import { EXTRA_CONTROLS } from './controls';
import type { Renderable } from './render/scene';
import { nearestEnemy } from './sim/aim';
import { input } from './sim/input';
import { Position, type GameWorld } from './sim/world';
import { selectButtons, selectKeys, stepButtons } from './ui/panel-keys';

/** Stick travel ignored around the center. */
const DEAD_ZONE = 0.2;
/** How far the aim stick must be pushed before the gun fires. */
const FIRE_ZONE = 0.4;
/** Finger travel, in CSS pixels, for a full push of an on-screen stick at the default size. */
const TOUCH_THROW = 56;

interface Stick {
  /** A faint ring where the finger went down, so the player can see the middle of the push. */
  ring: HTMLElement;
  id: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
}

/** Draws a stick's ring, as wide as a full push. */
function drawRing(x: number, y: number): HTMLElement {
  const ring = document.createElement('div');
  ring.className = 'stick-ring';
  const size = 2 * TOUCH_THROW * getSettings().touch.scale;
  Object.assign(ring.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` });
  document.body.append(ring);
  return ring;
}

/** The first connected gamepad, if any. */
export function activePad(): Gamepad | null {
  return navigator.getGamepads?.().find((pad) => pad?.connected) ?? null;
}

/** A stick's push from its center: 0 inside the dead zone, 1 at full throw. */
export function stickPush(x: number, y: number): { x: number; y: number; amount: number } {
  const amount = Math.hypot(x, y);
  if (amount < DEAD_ZONE) return { x: 0, y: 0, amount: 0 };
  const scale = Math.min(1, amount) / amount;
  return { x: x * scale, y: y * scale, amount: Math.min(1, amount) };
}

/**
 * Turns keyboard, mouse, touch and gamepad into the one `input` object the simulation reads. Keys and
 * buttons come from the arcade settings. The gun follows whatever was used last to point: the mouse,
 * a stick, or, for a player on the keyboard alone, the nearest enemy.
 */
export function attachPlayerInput(canvas: HTMLCanvasElement, brakeButton: HTMLButtonElement, view: Renderable): { read: (ctx: GameWorld) => void; release: () => void } {
  /** Every key that is physically down. */
  const held = new Set<number>();
  /** Keys and gamepad buttons that chose something in a panel: they do nothing in the run until let go. */
  const spentKeys = new Set<number>();
  const spentButtons = new Set<number>();
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const hit = new THREE.Vector3();
  let mouseAims = false;
  let mouseFires = false;
  let move: Stick | null = null;
  let aim: Stick | null = null;
  let touchBrake = false;

  /** Lets go of the sticks that `ended` names, and takes their rings away. */
  const dropSticks = (ended: (stick: Stick) => boolean): void => {
    const gone = [move, aim].filter((stick) => stick !== null && ended(stick));
    for (const stick of gone) stick?.ring.remove();
    if (gone.includes(move)) move = null;
    if (gone.includes(aim)) aim = null;
  };

  const down = (action: RebindableAction): boolean => keyCodesFor(action).some((code) => held.has(code) && !spentKeys.has(code));

  // On the way down, so a key that chooses in a panel is already known as held when the panel acts on it.
  window.addEventListener(
    'keydown',
    (e) => {
      held.add(e.keyCode);
      if (keyCodesFor('alt').includes(e.keyCode)) mouseAims = false;
    },
    true,
  );
  // As early, because the share panel keeps the keys pressed in it from going any further.
  window.addEventListener('keyup', (e) => {
    held.delete(e.keyCode);
    spentKeys.delete(e.keyCode);
  }, true);
  // Whatever is let go in another window is never heard of here.
  window.addEventListener('blur', () => {
    held.clear();
    spentKeys.clear();
    mouseFires = false;
    dropSticks(() => true);
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      mouseAims = true;
      return;
    }
    for (const stick of [move, aim]) {
      if (stick?.id !== e.pointerId) continue;
      stick.x = e.clientX;
      stick.y = e.clientY;
    }
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) mouseFires = true;
      return;
    }
    const stick = (): Stick => ({ ring: drawRing(e.clientX, e.clientY), id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
    const left = e.clientX < window.innerWidth / 2;
    if (left !== getSettings().touch.mirrored) move ??= stick();
    else aim ??= stick();
    mouseAims = false;
  });
  const lift = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') mouseFires = false;
    dropSticks((stick) => stick.id === e.pointerId);
  };
  window.addEventListener('pointerup', lift);
  window.addEventListener('pointercancel', lift);

  brakeButton.addEventListener('pointerdown', () => {
    touchBrake = true;
    if (getSettings().touch.haptics) navigator.vibrate?.(10);
  });
  for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) brakeButton.addEventListener(end, () => (touchBrake = false));

  const touchPush = (stick: Stick | null): ReturnType<typeof stickPush> => {
    const reach = TOUCH_THROW * getSettings().touch.scale;
    return stick ? stickPush((stick.x - stick.x0) / reach, (stick.y - stick.y0) / reach) : stickPush(0, 0);
  };

  const read = (ctx: GameWorld): void => {
    const pad = activePad();
    const isDown = (button: number): boolean => pad?.buttons[button]?.pressed ?? false;
    for (const button of spentButtons) if (!isDown(button)) spentButtons.delete(button);
    const pressed = (button: number): boolean => isDown(button) && !spentButtons.has(button);

    // Thrust: digital directions first, then a stick, which can also push gently.
    let x = Number(down('right') || pressed(padButtonFor('right'))) - Number(down('left') || pressed(padButtonFor('left')));
    let z = Number(down('down') || pressed(padButtonFor('down'))) - Number(down('up') || pressed(padButtonFor('up')));
    const length = Math.hypot(x, z);
    if (length > 0) {
      x /= length;
      z /= length;
    } else {
      const touch = touchPush(move);
      const push = touch.amount > 0 ? touch : stickPush(pad?.axes[0] ?? 0, pad?.axes[1] ?? 0);
      x = push.x;
      z = push.y;
    }
    input.thrustX = x;
    input.thrustZ = z;
    input.braking = touchBrake || down('action') || pressed(padButtonFor('action'));

    const px = Position.x[ctx.player];
    const pz = Position.z[ctx.player];
    const aimTouch = touchPush(aim);
    const push = aimTouch.amount > 0 ? aimTouch : stickPush(pad?.axes[2] ?? 0, pad?.axes[3] ?? 0);
    const trigger = (ownControls('drift', EXTRA_CONTROLS).fire.buttons ?? []).some(pressed);
    const fireKey = down('alt') || pressed(padButtonFor('alt'));
    if (push.amount > 0) {
      mouseAims = false;
      input.aimX = px + push.x * 20;
      input.aimZ = pz + push.y * 20;
    } else if (mouseAims) {
      ray.setFromCamera(pointer, view.camera);
      if (ray.ray.intersectPlane(view.playPlane, hit)) {
        input.aimX = hit.x;
        input.aimZ = hit.z;
      }
    } else {
      const target = trigger || fireKey ? nearestEnemy(ctx) : null;
      if (target) {
        input.aimX = target.x;
        input.aimZ = target.z;
      } else if (x !== 0 || z !== 0) {
        input.aimX = px + x * 20;
        input.aimZ = pz + z * 20;
      }
    }
    input.firing = mouseFires || trigger || fireKey || push.amount > FIRE_ZONE;
  };

  /**
   * Hands the controls over between the run and a panel. The key or button that chooses in a panel
   * is also the brake, so one that is down now has to be let go before it counts in the run again.
   * Anything else still held, such as thrust and fire through an upgrade draft, goes on working.
   */
  const release = (): void => {
    for (const code of selectKeys()) if (held.has(code)) spentKeys.add(code);
    const buttons = activePad()?.buttons ?? [];
    for (const button of selectButtons()) if (buttons[button]?.pressed) spentButtons.add(button);
    touchBrake = false;
    input.firing = input.braking = false;
    input.thrustX = input.thrustZ = 0;
  };

  return { read, release };
}

/** Key code of 0 on the number pad; 1 to 9 follow it. */
const NUMPAD_ZERO = 96;
const DIGIT_ZERO = 48;

/**
 * The upgrade a key picks, counted from 0, or -1. Matched by key code rather than by the character it
 * types, which changes with Shift (the fire key) held and on keyboards whose digits need Shift.
 */
export function pickedUpgrade(keyCode: number): number {
  const onRow = keyCode > NUMPAD_ZERO && keyCode <= NUMPAD_ZERO + 9 ? keyCode - NUMPAD_ZERO + DIGIT_ZERO : keyCode;
  const { pick1, pick2, pick3 } = ownControls('drift', EXTRA_CONTROLS);
  return [pick1, pick2, pick3].findIndex(({ keys = [] }) => keys.some((key) => [keyCode, onRow].includes(keyCodeOf(key) ?? -1)));
}

/** The gamepad buttons that walk through a panel, read as presses rather than holds. */
export function createPadMenu(): () => { move: number; select: boolean; pause: boolean; mute: boolean } {
  let last = { back: false, forward: false, select: false, pause: false, mute: false };
  return () => {
    const pad = activePad();
    const pressed = (button: number): boolean => pad?.buttons[button]?.pressed ?? false;
    const [x, y] = [pad?.axes[0] ?? 0, pad?.axes[1] ?? 0];
    const now = {
      back: stepButtons(-1).some(pressed) || x < -0.5 || y < -0.5,
      forward: stepButtons(1).some(pressed) || x > 0.5 || y > 0.5,
      select: selectButtons().some(pressed),
      pause: pressed(padButtonFor('pause')),
      mute: pressed(padButtonFor('mute')),
    };
    const fresh = (name: keyof typeof now): boolean => now[name] && !last[name];
    const out = { move: Number(fresh('forward')) - Number(fresh('back')), select: fresh('select'), pause: fresh('pause'), mute: fresh('mute') };
    last = now;
    return out;
  };
}
