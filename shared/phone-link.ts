import { PAD, rumbleEffect } from './gamepad';

/**
 * A phone in one seat: the game's end of the line to phone.html, the sandboxed page that runs
 * the pairing SDK (build/phone-page.ts). Neither it nor the service behind it is trusted here. What it says is checked
 * and cut down to a name, a stick and the six actions below, and a phone that goes quiet, drops out or
 * leaves lets go of everything at once. The line outlives the scenes, so a rematch keeps the phone.
 * No Phaser here.
 */

/** What a phone can press, by the button of the standard gamepad layout it arrives as. */
const BUTTONS = { left: PAD.left, right: PAD.right, up: PAD.up, down: PAD.down, action: PAD.a, pause: PAD.start } as const;
export type PhoneAction = keyof typeof BUTTONS;
export const PHONE_ACTIONS = Object.keys(BUTTONS) as PhoneAction[];

/**
 * off: nobody asked for a phone. connecting: the service is being reached. waiting: the invitation is up
 * and the seat is free. playing: a phone has the seat. away: the seat is kept for a phone that dropped
 * out. failed: see `problem`.
 */
export type PhoneState = 'off' | 'connecting' | 'waiting' | 'playing' | 'away' | 'failed';

/** Why phone play failed. Whatever else the service answers counts as 'unreachable'. */
export type PhoneProblem = 'offline' | 'busy' | 'ended' | 'unreachable';
const PROBLEMS = new Map<unknown, PhoneProblem>([['room_limit', 'busy'], ['rate_limited', 'busy'], ['ended', 'ended']]);

/** How long the service gets to open a room. */
const CONNECT_MS = 15_000;
/** The page reports four times a second. This many missing in a row let go of the controls, and then give up. */
const TICK_MS = 250;
const STALE_TICKS = 4;
const DEAD_TICKS = 40;

/** The line to an open phone.html. */
export interface PhoneLine {
  send(message: object): void;
  close(): void;
}

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields | null => (typeof value === 'object' && value !== null ? (value as Fields) : null);
const axis = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0);
/** Text for the screen, without control characters (some reorder or hide what follows) and no longer than there is room for. */
const label = (value: unknown, length: number): string => (typeof value === 'string' ? [...value.replace(/\p{C}/gu, '')].slice(0, length).join('').trim() : '');

/** Opens phone.html in a frame that may run scripts and nothing else, and asks it for a room. */
function openPage(game: { id: string; name: string }, hear: (message: unknown) => void): PhoneLine {
  const { port1, port2 } = new MessageChannel();
  const frame = document.createElement('iframe');
  // Without allow-same-origin the page has no origin: no storage, no cookies and no way into this one.
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  // Two folders up from every game, like the hub.
  frame.src = '../../phone.html';
  // One clear pixel on the screen, because browsers may slow down the timers of a frame that is hidden.
  Object.assign(frame.style, { position: 'fixed', left: '0', bottom: '0', width: '1px', height: '1px', border: '0', opacity: '0', pointerEvents: 'none' });
  // The frame has no origin to address the message to. Its script checks where the message came from.
  frame.addEventListener('load', () => frame.contentWindow?.postMessage({ game }, '*', [port2]), { once: true });
  port1.onmessage = (e) => hear(e.data);
  document.body.append(frame);
  return {
    send: (message) => port1.postMessage(message),
    close: () => {
      // The page first ends the room on the service, so the phone hears of it, and then goes.
      port1.onmessage = (e) => fields(e.data)?.closed && frame.remove();
      port1.postMessage({ close: true });
      window.setTimeout(() => frame.remove(), 5000);
    },
  };
}

export class PhoneLink {
  state: PhoneState = 'off';
  problem: PhoneProblem = 'unreachable';
  /** False while the page has lost the service and is trying to get it back. */
  online = true;
  /** What the friend called themselves. */
  name = '';
  /** The invitation: the QR as SVG text, and the code to type instead of scanning it ('' if there is none). */
  qr = '';
  code = '';
  /** True once a phone that was playing is gone, until the game has dealt with it or the phone is back. */
  lost = false;
  /** The phone's stick, -1 to 1 each way. */
  stick = { x: 0, y: 0 };

  private line: PhoneLine | null = null;
  private blocked = false;
  private held = 0;
  private tapped = 0;
  private missed = 0;
  private view: object | null = null;
  private sent = '';
  private sending: number | undefined;
  private timeout: number | undefined;
  private ticker: number | undefined;

  constructor(private readonly open: typeof openPage = openPage) {}

  /** Asks the service for a room. Nothing is loaded from outside before this. */
  connect(game: { id: string; name: string }): void {
    this.end();
    if (!navigator.onLine) return this.fail('offline');
    this.state = 'connecting';
    const line = this.open(game, (message) => {
      // A page that is being closed may still have something to say.
      if (line === this.line) this.hear(message);
    });
    this.line = line;
    this.timeout = window.setTimeout(() => this.fail('unreachable'), CONNECT_MS);
    window.addEventListener('pagehide', this.end);
  }

  /** Ends phone play: the room on the service, the page, and whatever the phone was holding. */
  readonly end = (): void => {
    window.clearTimeout(this.timeout);
    window.clearInterval(this.ticker);
    window.removeEventListener('pagehide', this.end);
    this.line?.close();
    this.line = null;
    this.blocked = false;
    this.state = 'off';
    this.online = true;
    this.name = this.qr = this.code = this.sent = '';
    this.lost = false;
    this.letGo();
  };

  /** True while the phone holds an action, and for one frame after a tap that was over before the frame began. */
  isDown(action: PhoneAction): boolean {
    return ((this.held | this.tapped) & (1 << BUTTONS[action])) !== 0;
  }

  /** To be called once a frame has read the controls. */
  endFrame(): void {
    this.tapped = 0;
    // Retire an invitation after a deliberate leave or an expired reservation.
    // If a round is changing, keep the pause request until it can be handled.
    if (this.state === 'waiting' && this.name) {
      const lost = this.lost;
      this.end();
      this.lost = lost;
    }
  }

  /** Changes what the phone shows. It goes out a moment later, so a round that ends and starts again changes nothing. */
  show(view: object): void {
    // A held OK must not fire a shot or choose a second option on the next screen.
    if (this.view && JSON.stringify(this.view) !== JSON.stringify(view) && (this.held || this.stick.x || this.stick.y)) {
      this.blocked = true;
      this.letGo();
    }
    this.view = view;
    this.sending ??= window.setTimeout(() => {
      this.sending = undefined;
      const text = JSON.stringify(this.view);
      if (!this.line || this.state === 'connecting' || text === this.sent) return;
      this.sent = text;
      this.line.send({ view: this.view });
    }, 50);
  }

  /** Rumbles the phone, if it can, as ArcadeControls.rumble() does a gamepad. */
  rumble(strength: number, ms: number): void {
    const { duration, strongMagnitude, weakMagnitude } = rumbleEffect(strength, ms);
    if (this.state === 'playing') this.line?.send({ rumble: { low: strongMagnitude, high: weakMagnitude, durationMs: duration } });
  }

  private letGo(): void {
    this.held = 0;
    this.tapped = 0;
    this.stick = { x: 0, y: 0 };
  }

  private fail(problem: PhoneProblem): void {
    const lost = this.lost || this.state === 'playing';
    this.end();
    this.state = 'failed';
    this.problem = problem;
    this.lost = lost;
  }

  private hear(message: unknown): void {
    const said = fields(message);
    if (!said) return;
    if (said.error !== undefined) return this.fail(PROBLEMS.get(said.error) ?? 'unreachable');
    if (this.state === 'connecting') {
      const room = fields(said.room);
      if (typeof room?.qr !== 'string') return;
      window.clearTimeout(this.timeout);
      this.missed = 0;
      this.ticker = window.setInterval(() => this.tick(), TICK_MS);
      this.state = 'waiting';
      this.qr = room.qr;
      this.code = label(room.code, 8);
      if (this.view) this.show(this.view);
      return;
    }
    if (said.phone === undefined) return;
    this.missed = 0;
    this.online = said.online === true;
    const phone = fields(said.phone);
    if (this.online && phone?.connected === true) {
      this.state = 'playing';
      this.lost = false;
      this.name = label(phone.name, 16) || 'PHONE';
      this.stick = { x: axis(phone.x), y: axis(phone.y) };
      const held = typeof phone.buttons === 'number' ? phone.buttons : 0;
      if (this.blocked) {
        this.blocked = !!(held || this.stick.x || this.stick.y);
        return this.letGo();
      }
      // A tap can begin and end between two frames, and must count all the same.
      this.tapped |= held & ~this.held;
      this.held = held;
      return;
    }
    if (this.state === 'playing') this.lost = this.blocked = true;
    this.state = phone || !this.online ? 'away' : 'waiting';
    this.letGo();
  }

  private tick(): void {
    this.missed++;
    if (this.missed === STALE_TICKS) {
      if (this.state === 'playing') {
        this.lost = this.blocked = true;
        this.state = 'away';
      }
      this.letGo();
    }
    if (this.missed === DEAD_TICKS) this.fail('unreachable');
  }
}

/** Separate one-seat invitations: neither join order nor a reconnect can swap players. */
export const phones = [/* @__PURE__ */ new PhoneLink(), /* @__PURE__ */ new PhoneLink()];
