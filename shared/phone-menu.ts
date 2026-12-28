import Phaser from 'phaser';
import type { ArcadeControls } from './controls';
import { isTouchDevice } from './device';
import { OptionMenu } from './menu';
import type { PausePage } from './pause';
import { PHONE_HOST } from './phone-host';
import { phones, PHONE_ACTIONS, type PhoneProblem, type PhoneState } from './phone-link';
import { showToast } from './toast';
import { hex, MUTED_COLOR, NEON, neonText } from './ui';

/**
 * The same seat picker on the title and pause screens. Each player can pair a phone in
 * addition to their local controls. The connection itself is in shared/phone-link.ts.
 */

/** What a game puts on the phone during play. */
export interface PhonePad {
  move: 'stick' | 'dpad';
  /** The word beside the stick or the cross, e.g. 'STEER'. */
  moves: string;
  /** The word on the action button, in a game that uses it. */
  action?: string;
}

/** The pairing service as players know it, e.g. controller.plus. */
const SERVICE = PHONE_HOST ? new URL(PHONE_HOST).host : '';

const PROBLEMS: Record<PhoneProblem, string> = {
  offline: 'THIS DEVICE IS OFFLINE',
  busy: 'TOO MANY PHONE GAMES ON THIS NETWORK',
  ended: 'THE PHONE SESSION HAS ENDED',
  unreachable: `NO ANSWER FROM ${SERVICE.toUpperCase()}`,
};

/** The size of the white card the QR is on, and of the margin a scanner needs around it. */
const CARD = 190;
const MARGIN = 14;

const color = (game: string, i: number) => i ? NEON.pink : game === 'snake' ? NEON.green : NEON.cyan;
const seat = (game: string, i: number) => ({ playerLabel: `PLAYER ${i + 1}`, playerColor: hex(color(game, i)) });

/** The view for a pad, with the controls it names and no others. `start` is what Start does at the moment, if anything. */
const padView = (game: string, i: number, pad: PhonePad, start?: string) => ({
  kind: 'gamepad',
  layout: 'compact',
  move: pad.move,
  ...(pad.action ? { buttons: [{ id: 'face.south', label: pad.action }] } : { parts: { left: pad.move, right: 'none', shoulders: 'none' } }),
  // The key itself always reads START, so the little screen on the pad says what it does.
  ...(start && { start: true, hint: `START: ${start}` }),
  captions: { [pad.move === 'stick' ? 'stick.left' : 'dpad']: pad.moves, ...(start && { 'menu.start': start }) },
  ...seat(game, i),
});

const MENU_PAD: PhonePad = { move: 'dpad', moves: 'CHOOSE', action: 'OK' };

/** Both players can choose a rematch. */
export function phoneChooses(game: string): void {
  if (PHONE_HOST) phones.forEach((p, i) => p.show(padView(game, i, MENU_PAD)));
}

/** One controls object per player in a match, one shared by everyone in a menu. */
function bind(scene: Phaser.Scene, controls: ArcadeControls[], shared = false): void {
  phones.forEach((phone, i) => {
    const c = controls[shared ? 0 : i];
    if (!c) return phone.end();
    for (const action of PHONE_ACTIONS) c.addVirtual(action, () => phone.isDown(action));
    if (!shared) {
      c.setStick(() => phone.stick);
      c.onRumble = (strength, ms) => phone.rumble(strength, ms);
    }
  });
  const finish = () => phones.forEach((phone) => phone.endFrame());
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, finish);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.POST_UPDATE, finish));
}

export function phoneResults(scene: Phaser.Scene, game: string, controls: ArcadeControls): void {
  if (!PHONE_HOST) return;
  bind(scene, [controls], true);
  phoneChooses(game);
}

const status = (i: number) => {
  const p = phones[i];
  return p.state === 'playing' ? p.name.toUpperCase().slice(0, 16) : p.state === 'off' ? 'LOCAL' : p.state.toUpperCase();
};

/** A separate row keeps the original mode order, spacing and daily links. */
export function phoneLobby(scene: Phaser.Scene, game: string, controls: ArcadeControls, modes: OptionMenu) {
  if (!PHONE_HOST) return;
  // Phones stay paired on the way back to the title, so a change of mode needs no new scan. END does it.
  phoneResults(scene, game, controls);
  const { width, height } = scene.scale.gameSize;
  const x = width / 2;
  const button = neonText(scene, x, 470, isTouchDevice() ? 'PHONES' : 'PHONES [DOWN]', 13, NEON.yellow).setInteractive({ useHandCursor: true });
  const labels = phones.map((_, i) => neonText(scene, x + (i ? 220 : -220), 470, '', 10, color(game, i)));
  const panel = scene.add.container(0, 0, [
    scene.add.rectangle(0, 0, width, height, NEON.bg, 0.96).setOrigin(0),
    neonText(scene, x, 145, 'PHONES', 32, NEON.yellow),
  ]).setDepth(1000).setVisible(false);
  const back = () => {
    picker.show(false);
    panel.setVisible(false);
    modes.setEnabled(true);
  };
  const picker = new PhoneMenu(scene, [controls], { back }, game, 2);
  panel.add(picker.objects);
  const open = () => {
    if (panel.visible) return;
    modes.setEnabled(false);
    panel.setVisible(true);
    picker.show(true);
  };
  button.on('pointerdown', open);
  const update = () => {
    labels.forEach((t, i) => t.setText(`PLAYER ${i + 1}  ${status(i).slice(0, 12)}`));
    if (controls.justPressed('down')) open();
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, update);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, update));
  return (data: object) => {
    if (('players' in data && data.players === 2) || ['off', 'failed'].includes(phones[1].state)) return true;
    showToast('Solo uses player 1', 'End the P2 phone first, or choose two players.');
    open();
    return false;
  };
}

/** Adds phones without replacing any local input or changing the number of players. */
export function phonePage(scene: Phaser.Scene, controls: ArcadeControls[], gameId: string, pad: PhonePad): PausePage | undefined {
  if (!PHONE_HOST) return undefined;
  bind(scene, controls);
  return { label: 'PHONES', create: (everyone, pause) => new PhoneMenu(scene, everyone, pause, gameId, controls.length, pad) };
}

/** One state of the page: a headline of its own, a few words, and the two options under them. */
interface Page {
  lead: string;
  body?: string;
  options: [[string, () => void], [string, () => void]];
}

/** The state last seen, kept between scenes so that a new round does not announce the phone again. */
const seen: PhoneState[] = ['off', 'off'];

class PhoneMenu {
  readonly objects: Phaser.GameObjects.GameObject[];
  private readonly title = document.title.split(' · ')[0];
  private readonly lead: Phaser.GameObjects.Text;
  private readonly body: Phaser.GameObjects.Text;
  private readonly code: Phaser.GameObjects.Text;
  private readonly card: Phaser.GameObjects.Image;
  private readonly menu: OptionMenu;
  private readonly seats: OptionMenu;
  private shown = false;
  private index = -1;
  private roster = '';
  /** The invitation that is on the card. */
  private drawn = '';

  constructor(
    private readonly scene: Phaser.Scene,
    everyone: ArcadeControls<string>[],
    private readonly pause: { back(): void; open?(): boolean },
    private readonly gameId: string,
    private readonly count: number,
    private readonly pad?: PhonePad,
  ) {
    const { width, height } = scene.scale.gameSize;
    const x = width / 2;
    const y = height / 2;
    this.lead = neonText(scene, x, y - 96, '', 13, NEON.bg);
    this.body = scene.add
      .text(x, y + 18, '', { fontFamily: 'system-ui, sans-serif', fontSize: '15px', color: MUTED_COLOR, align: 'center', lineSpacing: 6 })
      .setOrigin(0.5);
    if (!scene.textures.exists('phone-invite')) scene.textures.createCanvas('phone-invite', CARD, CARD);
    this.card = scene.add.image(x, y + 20, 'phone-invite');
    this.code = neonText(scene, x, y + 134, '', 10, NEON.white);
    this.seats = new OptionMenu(scene, everyone, {
      x, y: y + 50, layout: 'column', spacing: 55, enabled: false,
      items: [
        ...phones.map((_, i) => ({ label: '', onSelect: () => this.select(i) })),
        { label: 'BACK', onSelect: pause.back },
      ],
    });
    // Labels are filled in by refresh().
    this.menu = new OptionMenu(scene, everyone, {
      x,
      y: y + 190,
      layout: 'column',
      spacing: 38,
      depth: 1001,
      enabled: false,
      items: [0, 1].map((i) => ({ label: '', onSelect: () => this.page().options[i][1]() })),
    });
    this.objects = [this.lead, this.body, this.card, this.code, ...this.seats.objects, ...this.menu.objects];
    this.show(false);

    const onUpdate = () => this.update();
    scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
      phones.forEach((phone, i) => phone.show({ kind: 'waiting', title: this.title.toUpperCase(), text: 'Next round', ...seat(this.gameId, i) }));
    });
  }

  /** The title and pause menus call this when changing pages. Only a running game needs a play pad. */
  show(on: boolean): void {
    this.shown = on;
    this.select(this.count === 1 ? 0 : -1);
    const paused = this.scene.time.paused;
    const pad = this.pad;
    if (pad) phones.forEach((p, i) => p.show(padView(this.gameId, i, paused ? MENU_PAD : pad, paused ? 'RESUME' : 'PAUSE')));
  }

  private select(index: number): void {
    this.index = index;
    this.lead.setText('');
    const choosing = this.shown && index < 0;
    const detail = this.shown && index >= 0;
    this.lead.setVisible(this.shown);
    this.body.setVisible(detail);
    this.code.setVisible(detail);
    this.seats.setVisible(choosing);
    this.seats.setEnabled(choosing);
    this.menu.setVisible(detail);
    this.menu.setEnabled(detail);
    this.refresh();
  }

  private update(): void {
    phones.forEach((phone, i) => {
      if (phone.lost && (!this.pause.open || this.pause.open())) {
        phone.lost = false;
        if (this.pad) this.select(i);
      }
      if (phone.state !== seen[i] && phone.state === 'playing' && !this.shown) {
        showToast(seen[i] === 'away' ? 'Phone is back' : 'Phone connected', `${phone.name} is player ${i + 1}`);
      }
      seen[i] = phone.state;
    });
    this.refresh();
  }

  private refresh(): void {
    const phone = phones[this.index];
    this.card.setVisible(this.shown && phone?.state === 'waiting' && this.drawn === phone.qr);
    if (!this.shown) return;
    if (!phone) {
      const labels = phones.map((_, i) => `PLAYER ${i + 1}   ${status(i)}`);
      if (this.lead.text && this.roster === labels.join('\n')) return;
      this.roster = labels.join('\n');
      this.lead.setColor(hex(NEON.white)).setText('P1: ANY MODE   /   P2: TWO PLAYERS ONLY');
      labels.forEach((label, i) => this.seats.setLabel(i, label));
      return;
    }
    const { lead: message, body = '', options } = this.page();
    const player = seat(this.gameId, this.index);
    const lead = `${player.playerLabel}  /  ${message}`;
    // The headline names both the seat and its current state.
    if (lead === this.lead.text) return;
    this.lead.setColor(player.playerColor).setText(lead);
    this.body.setText(body);
    const fallback = phone.code ? `NO CAMERA? ENTER CODE ${phone.code} AT ${SERVICE.toUpperCase()}` : 'CAMERA REQUIRED: NO CODE AVAILABLE';
    this.code.setText(phone.state === 'waiting' ? fallback : '');
    options.forEach(([label], i) => this.menu.setLabel(i, label));
    if (phone.state === 'waiting') this.drawInvite(phone.qr);
  }

  private page(): Page {
    const phone = phones[this.index];
    const connect = () => phone.connect({ id: `gh-arcade-${this.gameId}`, name: `${this.title} P${this.index + 1}` });
    const back = this.count === 1 ? this.pause.back : () => this.select(-1);
    const { end } = phone;
    const options: Page['options'] = [['BACK', back], [`END P${this.index + 1} PHONE`, end]];
    const name = phone.name.toUpperCase().slice(0, 16);
    switch (phone.state) {
      case 'off':
        return {
          lead: 'ADD A PHONE',
          body:
            `This uses ${SERVICE}, an outside service. Kids: ask a grown-up first.\n` +
            "It sees both devices' network addresses, this game's name, the name typed\n" +
            'on the phone and, at times, the button presses. Its page on the phone also\n' +
            'counts visits and minutes played. You can skip the name.\n' +
            'Nothing is sent until you choose CONNECT.',
          options: [['CONNECT', connect], ['BACK', back]],
        };
      case 'connecting':
        // BACK takes the place of CONNECT, so that pressing it twice does not cancel.
        return { lead: `CONNECTING TO ${SERVICE.toUpperCase()}`, options: [['BACK', back], ['CANCEL', end]] };
      case 'waiting':
        return { lead: 'SCAN TO JOIN', options };
      case 'playing':
        return { lead: `${name} CONNECTED`, body: 'Keys and gamepads still work.\nDisconnect on the phone or end phone play here.', options };
      case 'away':
        return phone.online
          ? { lead: `${name} DROPPED OUT`, body: 'The seat is kept for a few minutes.\nThe same page on the phone takes it back by itself.', options }
          : { lead: 'CONNECTION LOST', body: `Trying to reach ${SERVICE} again.`, options };
      case 'failed':
        return { lead: PROBLEMS[phone.problem], body: 'Keys and gamepads work as always.', options: [['TRY AGAIN', connect], ['BACK', back]] };
    }
  }

  /** Puts the invitation on its card. The service's SVG is only ever decoded as a picture, never made part of the page. */
  private drawInvite(svg: string): void {
    const qr = new Image();
    qr.onload = () => {
      if (!this.card.scene || phones[this.index]?.qr !== svg) return;
      const texture = this.card.texture as Phaser.Textures.CanvasTexture;
      texture.context.fillStyle = '#ffffff';
      texture.context.fillRect(0, 0, CARD, CARD);
      texture.context.drawImage(qr, MARGIN, MARGIN, CARD - 2 * MARGIN, CARD - 2 * MARGIN);
      texture.refresh();
      this.drawn = svg;
    };
    qr.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
}
