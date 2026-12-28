import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAD } from './gamepad';
import { PhoneLink } from './phone-link';

const GAME = { id: 'gh-arcade-pong', name: 'Neon Pong' };
const INVITE = { room: { qr: '<svg/>', code: 'ABCDEF' } };
const bits = (...buttons: number[]) => buttons.reduce((sum, b) => sum | (1 << b), 0);
/** What phone.html reports about a phone that is playing. */
const playing = (phone: object = {}, online = true) => ({ online, phone: { name: 'Kim', connected: true, x: 0, y: 0, buttons: 0, ...phone } });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout, setInterval, clearInterval }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A link whose page is a stand-in: `say` speaks for the page, `sent` is what the page was told. */
function setup() {
  const pages: { say: (message: unknown) => void; sent: Record<string, unknown>[]; closed: boolean }[] = [];
  const link = new PhoneLink((_game, say) => {
    const page = { say, sent: [] as Record<string, unknown>[], closed: false };
    pages.push(page);
    return { send: (m) => void page.sent.push(m as Record<string, unknown>), close: () => void (page.closed = true) };
  });
  /** Connects, and lets the page say the given things. */
  const connect = (...messages: unknown[]) => {
    link.connect(GAME);
    for (const m of messages) pages.at(-1)!.say(m);
    return pages.at(-1)!;
  };
  return { link, pages, connect };
}

describe('connecting', () => {
  it('runs the page in a frame that may run scripts and nothing else', () => {
    const attributes: Record<string, string> = {};
    const frame = { style: {}, src: '', setAttribute: (name: string, value: string) => void (attributes[name] = value), addEventListener: vi.fn() };
    vi.stubGlobal('document', { createElement: () => frame, body: { append: vi.fn() } });
    vi.stubGlobal('MessageChannel', class { port1 = {}; port2 = {}; });
    new PhoneLink().connect(GAME);
    expect(attributes.sandbox).toBe('allow-scripts');
    expect(frame.src).toBe('../../phone.html');
  });

  it('opens nothing on a device that is offline', () => {
    const { link, pages, connect } = setup();
    vi.stubGlobal('navigator', { onLine: false });
    link.connect(GAME);
    expect(link).toMatchObject({ state: 'failed', problem: 'offline' });
    expect(pages).toHaveLength(0);
    vi.stubGlobal('navigator', { onLine: true });
    connect(INVITE);
    expect(link).toMatchObject({ state: 'waiting', qr: '<svg/>', code: 'ABCDEF' });
  });

  it('gives up after 15 seconds, closes the page and can be tried again', () => {
    const { link, pages, connect } = setup();
    connect();
    vi.advanceTimersByTime(14_999);
    expect(link.state).toBe('connecting');
    vi.advanceTimersByTime(1);
    expect(link).toMatchObject({ state: 'failed', problem: 'unreachable' });
    expect(pages[0].closed).toBe(true);
    connect(INVITE);
    // The first page no longer has a say.
    pages[0].say({ error: 'ended' });
    vi.advanceTimersByTime(500);
    expect(link.state).toBe('waiting');
  });

  it.each([['room_limit', 'busy'], ['rate_limited', 'busy'], ['ended', 'ended'], ['constructor', 'unreachable'], [{}, 'unreachable']])(
    'understands the problem %s as %s',
    (error, problem) => {
      const { link, connect } = setup();
      connect({ error });
      expect(link).toMatchObject({ state: 'failed', problem });
    },
  );

  it('closes the page when phone play ends and when the player leaves', () => {
    const { link, connect } = setup();
    const first = connect(INVITE, playing({ x: 1 }));
    link.end();
    expect(first.closed).toBe(true);
    expect(link).toMatchObject({ state: 'off', name: '', qr: '', code: '', lost: false, stick: { x: 0, y: 0 } });
    const second = connect(INVITE);
    window.dispatchEvent(new Event('pagehide'));
    expect(second.closed).toBe(true);
  });
});

describe('playing', () => {
  it('waits for release after a layout change, even if the old input repeats', () => {
    const { link, connect } = setup();
    link.show({ kind: 'menu' });
    const held = playing({ x: 1, buttons: bits(PAD.a) });
    const page = connect(INVITE, held);
    link.show({ kind: 'game' });
    page.say(held);
    expect(link.isDown('action')).toBe(false);
    expect(link.stick.x).toBe(0);
    page.say(playing());
    page.say(held);
    expect(link.isDown('action')).toBe(true);
  });

  it('holds several actions at once, beside the stick', () => {
    const { link, connect } = setup();
    connect(INVITE, playing({ x: -0.5, buttons: bits(PAD.a, PAD.up) }));
    expect(link).toMatchObject({ state: 'playing', name: 'Kim', stick: { x: -0.5, y: 0 } });
    expect(['left', 'right', 'up', 'down', 'action', 'pause'].filter((a) => link.isDown(a as 'up'))).toEqual(['up', 'action']);
  });

  it('counts a tap that is over before the frame that reads it, for one frame', () => {
    const { link, connect } = setup();
    connect(INVITE, playing({ buttons: bits(PAD.a) }), playing());
    expect(link.isDown('action')).toBe(true);
    link.endFrame();
    expect(link.isDown('action')).toBe(false);
  });

  it('takes nothing from the page as it comes', () => {
    const { link, connect } = setup();
    const { say } = connect({ room: { qr: '<svg/>', code: 'ABCDEFGHIJKL' } }, playing({ name: ' \u202eKim\u0000 with a very long name', x: 7, y: Number.NaN, buttons: 'all' }));
    expect(link).toMatchObject({ code: 'ABCDEFGH', name: 'Kim with a very', stick: { x: 1, y: 0 } });
    expect(link.isDown('action')).toBe(false);
    for (const nonsense of [null, 'text', 7, {}, { room: null }]) say(nonsense);
    expect(link.state).toBe('playing');
    say(playing({ name: 12, x: '1' }));
    expect(link).toMatchObject({ name: 'PHONE', stick: { x: 0, y: 0 } });
  });

  it.each([
    ['drops out', { online: true, phone: { name: 'Kim', connected: false, x: 1, y: 0, buttons: 1 } }, 'away'],
    ['leaves', { online: true, phone: null }, 'waiting'],
    ['is cut off with the page', playing({ x: 1, buttons: 1 }, false), 'away'],
  ])('lets go of everything at once when the phone %s', (_what, message, state) => {
    const { link, connect } = setup();
    const { say } = connect(INVITE, playing({ x: 1, buttons: bits(PAD.a) }), message);
    expect(link).toMatchObject({ state, lost: true, stick: { x: 0, y: 0 } });
    expect(link.isDown('action')).toBe(false);
    say(playing());
    expect(link).toMatchObject({ state: 'playing', lost: false });
  });

  it('closes a vacated room without losing a pending pause', () => {
    const { link, connect } = setup();
    const page = connect(INVITE, playing(), { online: true, phone: null });
    link.endFrame();
    expect(page.closed).toBe(true);
    expect(link).toMatchObject({ state: 'off', lost: true, code: '', qr: '' });
  });

  it('lets go when the page goes quiet, and gives it up after ten seconds', () => {
    const { link, connect } = setup();
    const page = connect(INVITE, playing({ x: 1, buttons: bits(PAD.a) }));
    vi.advanceTimersByTime(750);
    expect(link.stick.x).toBe(1);
    vi.advanceTimersByTime(250);
    expect(link.stick.x).toBe(0);
    expect(link.isDown('action')).toBe(false);
    expect(link).toMatchObject({ state: 'away', lost: true });
    vi.advanceTimersByTime(9_000);
    expect(link).toMatchObject({ state: 'failed', problem: 'unreachable', lost: true });
    expect(page.closed).toBe(true);
  });
});

describe('what the phone gets', () => {
  it('is only the last of several quick changes, and nothing it has already', () => {
    const { link, connect } = setup();
    link.show({ kind: 'early' });
    vi.advanceTimersByTime(50);
    const page = connect(INVITE);
    vi.advanceTimersByTime(50);
    link.show({ kind: 'result' });
    link.show({ kind: 'round' });
    vi.advanceTimersByTime(50);
    link.show({ kind: 'result' });
    link.show({ kind: 'round' });
    vi.advanceTimersByTime(50);
    expect(page.sent).toEqual([{ view: { kind: 'early' } }, { view: { kind: 'round' } }]);
  });

  it('includes the rumble, while it plays', () => {
    const { link, connect } = setup();
    const page = connect(INVITE);
    link.rumble(0.5, 100);
    expect(page.sent).toEqual([]);
    page.say(playing());
    link.rumble(0.5, 100);
    expect(page.sent).toEqual([{ rumble: { low: expect.any(Number), high: expect.any(Number), durationMs: expect.any(Number) } }]);
  });
});
