import Phaser from 'phaser';
import { clearRecentUnlocks } from './achievements';
import { announce } from './announce';
import type { ArcadeControls } from './controls';
import { isTouchDevice } from './device';
import { markRunStart, notePlayedFrame } from './frame';
import { type MenuItem, OptionMenu } from './menu';
import { announcePause, PAUSE_REQUEST_EVENT } from './pause-events';
import { hasEnded, restartDataFor, SCENE, setRestartData, toArcade } from './scenes';
import {
  getSettings,
  keyLabel,
  nextGameSpeed,
  nextTouchScale,
  padButtonFor,
  padButtonLabel,
  type SharedAction,
  sharedKeyLabel,
  type TouchSettings,
  updateSettings,
} from './settings';
import { isMuted, setMuted } from './sfx';
import { HUD_LABEL_STYLE, NEON, neonText } from './ui';

export interface PauseOptions {
  /**
   * Return false while pausing makes no sense (a level transition, a death animation). A run that
   * has ended (endRun was called) can never be paused, so games only need this for their own states.
   */
  canPause?: () => boolean;
  onChange?: (paused: boolean) => void;
  /** Data for "Restart"; defaults to whatever the scene was started with. */
  restartData?: object;
  /** One more page, opened from the main one: phone controllers (shared/phone-menu.ts). */
  page?: PausePage;
}

/** A page that a game adds to the pause menu. */
export interface PausePage {
  /** Its option on the main page, and its title. */
  label: string;
  /** Draws the page hidden, for every player's controls. `pause.open` pauses the game on it, if the game can be paused. */
  create(
    controls: ArcadeControls<string>[],
    pause: { open(): boolean; back(): void; resume(): void },
  ): { objects: Phaser.GameObjects.GameObject[]; show(on: boolean): void };
}

/** Shown on the settings page while the game is slowed: a run played that way is an assisted one. */
export const ASSIST_HINT = 'ASSIST RUNS SET NO RECORDS, DAILY RESULTS OR TROPHIES';

/** The pages of the pause overlay; 'none' while the game is running. */
type Page = 'main' | 'settings' | 'touch' | 'extra' | 'none';

/**
 * Standard pause and mute behavior: P / Esc / Start (or the on-screen pause button) toggle pause,
 * M / Back toggle mute, and the game pauses itself when the tab or window is hidden, loses focus,
 * or a gamepad disconnects.
 * Pausing freezes physics, tweens and timers and shows a menu: Resume, Restart, Settings, Main menu,
 * Arcade. Settings opens a second page for volume, sound, motion, colors, rumble and game speed, so players
 * (touch players included) can change them without leaving the game. On touch screens it also leads to a
 * page for the on-screen controls: button size, left-handed layout and vibration.
 */

export class PauseController {
  private paused = false;
  /** Set on resume and cleared after the frame, so the input that chose RESUME never reaches the game. */
  private resuming = false;
  private readonly overlay: Phaser.GameObjects.Container;
  private readonly muteText: Phaser.GameObjects.Text;
  private readonly menu: OptionMenu;
  private readonly settingsMenu: OptionMenu;
  /** Options for the on-screen controls; only built where there is a touch screen. */
  private readonly touchMenu?: OptionMenu;
  /** The page the game added, if any (PauseOptions.page). */
  private readonly extra?: ReturnType<PausePage['create']>;
  private readonly title: Phaser.GameObjects.Text;
  private readonly hint: Phaser.GameObjects.Text;
  private readonly resumeHint: string;
  /** Two-player modes share Pause and Mute, which can differ from the solo keys. */
  private readonly seated: boolean;

  constructor(
    private readonly scene: Phaser.Scene,
    controls: ArcadeControls<string> | ArcadeControls<string>[],
    private readonly opts: PauseOptions = {},
  ) {
    const { width, height } = scene.scale.gameSize;
    const all = Array.isArray(controls) ? controls : [controls];
    this.seated = all.some((c) => c.seated);
    // Recorded for the game-over screen too, so RESTART and PLAY AGAIN always agree.
    setRestartData(scene, opts.restartData);
    const restartData = restartDataFor(scene);

    // Dark enough that in-game banners behind it never compete with the menu text.
    const dim = scene.add.rectangle(0, 0, width, height, NEON.bg, 0.9).setOrigin(0);
    this.title = neonText(scene, width / 2, height / 2 - 150, 'PAUSED', 36, NEON.yellow);
    const leave = (fn: () => void) => {
      // Unfreeze first so the next scene doesn't start with paused timers and tweens.
      this.toggle(true);
      // The run is being abandoned, so its trophies must not show up on a later run's end screen.
      clearRecentUnlocks();
      fn();
    };
    const items: MenuItem[] = [
      { label: 'RESUME', onSelect: () => this.toggle() },
      {
        label: 'RESTART',
        onSelect: () =>
          leave(() => {
            // A new run: it is an assisted one only if the game is slowed from here on.
            markRunStart();
            scene.scene.restart(restartData);
          }),
      },
      ...(opts.page ? [{ label: opts.page.label, onSelect: () => this.showPage('extra') }] : []),
      { label: 'SETTINGS', onSelect: () => this.showPage('settings') },
      { label: 'MAIN MENU', onSelect: () => leave(() => scene.scene.start(SCENE.menu)) },
      { label: 'ARCADE', onSelect: () => leave(toArcade) },
    ];
    // A game without a menu scene has nowhere for MAIN MENU to go; starting a missing scene leaves a blank canvas.
    const hasMenu = scene.scene.manager.keys[SCENE.menu] !== undefined;
    // Whoever paused should be able to work the menu, so it listens to every player's controls.
    const layout = { x: width / 2, y: height / 2 + 20, layout: 'column', spacing: 44, size: 16, depth: 1001, enabled: false } as const;
    this.menu = new OptionMenu(scene, all, { ...layout, items: hasMenu ? items : items.filter((item) => item.label !== 'MAIN MENU') });
    // Labels are filled in by refreshSettings(), which shows each option's current value.
    this.settingsMenu = new OptionMenu(scene, all, {
      ...layout,
      // One option more on touch screens, so the rows sit closer there to stay clear of the title and the hint.
      spacing: isTouchDevice() ? 38 : layout.spacing,
      items: [
        // Each choice steps the volume up by 20%, wrapping back to 0 after 100.
        { label: 'VOLUME', onSelect: () => this.change({ volume: (Math.round(getSettings().volume * 5) + 1) % 6 / 5 }) },
        { label: 'SOUND', onSelect: () => this.change({ muted: !getSettings().muted }) },
        { label: 'MOTION', onSelect: () => this.change({ reducedMotion: !getSettings().reducedMotion }) },
        { label: 'COLORS', onSelect: () => this.change({ palette: getSettings().palette === 'neon' ? 'colorblind' : 'neon' }) },
        { label: 'RUMBLE', onSelect: () => this.change({ rumble: !getSettings().rumble }) },
        // Each choice slows the game a step (100%, 85%, 70%), wrapping back to full speed. It applies as soon as play resumes.
        { label: 'SPEED', onSelect: () => this.change({ gameSpeed: nextGameSpeed(getSettings().gameSpeed) }) },
        // Only worth offering where there is a touch screen to use them on, as in the hub's settings.
        ...(isTouchDevice() ? [{ label: 'TOUCH CONTROLS', onSelect: () => this.showPage('touch') }] : []),
        { label: 'BACK', onSelect: () => this.showPage('main') },
      ],
    });
    this.settingsMenu.setVisible(false);
    if (isTouchDevice()) {
      // Labels are filled in by refreshTouch().
      this.touchMenu = new OptionMenu(scene, all, {
        ...layout,
        items: [
          // Each choice makes the buttons 10% bigger, wrapping back to the smallest after the largest.
          { label: 'BUTTONS', onSelect: () => this.changeTouch({ scale: nextTouchScale(getSettings().touch.scale) }) },
          { label: 'LAYOUT', onSelect: () => this.changeTouch({ mirrored: !getSettings().touch.mirrored }) },
          { label: 'VIBRATION', onSelect: () => this.changeTouch({ haptics: !getSettings().touch.haptics }) },
          { label: 'BACK', onSelect: () => this.showPage('settings') },
        ],
      });
      this.touchMenu.setVisible(false);
    }
    this.extra = opts.page?.create(all, {
      open: () => {
        if (!this.paused) this.toggle();
        if (this.paused) this.showPage('extra');
        return this.paused;
      },
      back: () => this.showPage('main'),
      resume: () => this.toggle(true),
    });
    // Names the gamepad button the player chose for Pause, like the key beside it.
    this.resumeHint = `${this.label('pause')} / ${padButtonLabel(padButtonFor('pause')).toUpperCase()} TO RESUME`;
    this.hint = neonText(scene, width / 2, height / 2 + 170, this.resumeHint, 10, NEON.white).setAlpha(0.6);
    this.overlay = scene.add
      .container(0, 0, [dim, this.title, this.hint, ...this.menu.objects, ...this.settingsMenu.objects, ...(this.touchMenu?.objects ?? []), ...(this.extra?.objects ?? [])])
      .setDepth(1000)
      .setVisible(false);
    this.muteText = scene.add
      .text(width - 16, height - 12, '', HUD_LABEL_STYLE)
      .setOrigin(1, 0.5)
      .setDepth(1000);
    this.updateMuteText();

    // In local multiplayer every player can pause or mute.
    const onPreUpdate = (_time: number, deltaMs: number) => {
      // Physics and timers run before the update listener can handle a pause key.
      if (!this.paused && !hasEnded(scene)) notePlayedFrame(deltaMs);
    };
    const onUpdate = () => {
      if (all.some((c) => c.justPressed('pause'))) this.toggle();
      if (all.some((c) => c.justPressed('mute'))) {
        setMuted(!isMuted());
        this.refreshSettings();
        this.updateMuteText();
      }
    };
    const onBlur = () => {
      if (!this.paused) this.toggle();
    };
    // A gamepad that drops out mid-run (flat battery, lost connection) would leave the game running
    // with nobody steering, so that pauses too.
    const onPadLost = () => onBlur();
    const onRequest = () => this.toggle();
    const onPostUpdate = () => {
      this.resuming = false;
    };
    // scene.events outlives a scene restart, so every listener added here is removed on shutdown.
    scene.events.on(Phaser.Scenes.Events.PRE_UPDATE, onPreUpdate);
    scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, onPostUpdate);
    scene.game.events.on(Phaser.Core.Events.BLUR, onBlur);
    scene.game.events.on(Phaser.Core.Events.HIDDEN, onBlur);
    window.addEventListener(PAUSE_REQUEST_EVENT, onRequest);
    window.addEventListener('gamepaddisconnected', onPadLost);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.PRE_UPDATE, onPreUpdate);
      scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, onPostUpdate);
      scene.game.events.off(Phaser.Core.Events.BLUR, onBlur);
      scene.game.events.off(Phaser.Core.Events.HIDDEN, onBlur);
      window.removeEventListener(PAUSE_REQUEST_EVENT, onRequest);
      window.removeEventListener('gamepaddisconnected', onPadLost);
      announcePause({ paused: false, available: false });
    });
    // Let the page's pause button know a pausable game is running.
    announcePause({ paused: false, available: true });
  }

  /**
   * True while paused, and for the rest of the frame in which the game was resumed: the key, button
   * or tap that resumed is still "just pressed" then, and must not also act in the game.
   */
  get isPaused(): boolean {
    return this.paused || this.resuming;
  }

  /** Toggles pause. `forceResume` unpauses unconditionally (used before leaving the scene). */
  toggle(forceResume = false): void {
    if (forceResume && !this.paused) return;
    if (!forceResume && !this.paused && (hasEnded(this.scene) || this.opts.canPause?.() === false)) return;
    this.paused = !this.paused;
    this.resuming = !this.paused;
    const { scene } = this;
    if (this.paused) {
      scene.physics?.world?.pause();
      scene.tweens.pauseAll();
    } else {
      scene.physics?.world?.resume();
      scene.tweens.resumeAll();
    }
    scene.time.paused = this.paused;
    this.overlay.setVisible(this.paused);
    // Always open on the main page, and switch both pages off when resuming.
    this.showPage(this.paused ? 'main' : 'none');
    announcePause({ paused: this.paused, available: true });
    this.opts.onChange?.(this.paused);
  }

  /** Shows one page of the pause overlay (or none, when resuming). */
  private showPage(page: Page): void {
    const main = page === 'main';
    const settings = page === 'settings';
    const touch = page === 'touch';
    const extra = page === 'extra';
    const title = touch ? 'TOUCH CONTROLS' : settings ? 'SETTINGS' : extra ? this.opts.page!.label : 'PAUSED';
    // Before the menu below says which option it is on.
    announce(page === 'none' ? 'RESUMED' : title);
    // Disable before enabling, so the newly shown page starts with a clean selection.
    if (!main) this.menu.setEnabled(false);
    if (!settings) this.settingsMenu.setEnabled(false);
    if (!touch) this.touchMenu?.setEnabled(false);
    this.extra?.show(extra);
    this.menu.setVisible(main);
    this.settingsMenu.setVisible(settings);
    this.touchMenu?.setVisible(touch);
    if (main) this.menu.setEnabled(true);
    if (settings) {
      this.refreshSettings();
      this.settingsMenu.setEnabled(true);
    }
    if (touch) {
      this.refreshTouch();
      this.touchMenu?.setEnabled(true);
    }
    this.title.setText(title);
    this.hint.setText(touch ? 'SIZE AND LAYOUT CHANGE WHEN THE GAME RESTARTS' : settings ? this.settingsHint() : extra ? '' : this.resumeHint);
  }

  /** What the settings page says under its options: what a slowed game costs, once the game is slowed. */
  private settingsHint(): string {
    return getSettings().gameSpeed < 1 ? ASSIST_HINT : 'COLORS CHANGE WHEN THE GAME RELOADS';
  }

  /** Applies a settings change made from the pause menu. Volume, sound, motion and speed take effect at once. */
  private change(patch: Parameters<typeof updateSettings>[0]): void {
    updateSettings(patch);
    this.refreshSettings();
    this.hint.setText(this.settingsHint());
    this.updateMuteText();
  }

  private refreshSettings(): void {
    const s = getSettings();
    this.settingsMenu.setLabel(0, `VOLUME  ${Math.round(s.volume * 100)}%`);
    this.settingsMenu.setLabel(1, `SOUND  ${s.muted ? 'OFF' : 'ON'}`);
    this.settingsMenu.setLabel(2, `MOTION  ${s.reducedMotion ? 'REDUCED' : 'FULL'}`);
    this.settingsMenu.setLabel(3, `COLORS  ${s.palette === 'colorblind' ? 'COLORBLIND' : 'NEON'}`);
    this.settingsMenu.setLabel(4, `RUMBLE  ${s.rumble ? 'ON' : 'OFF'}`);
    this.settingsMenu.setLabel(5, `SPEED  ${Math.round(s.gameSpeed * 100)}%${s.gameSpeed < 1 ? ' ASSIST' : ''}`);
  }

  /** Applies a change to the on-screen controls. Vibration takes effect at once; size and layout on the next run. */
  private changeTouch(patch: Partial<TouchSettings>): void {
    updateSettings({ touch: { ...getSettings().touch, ...patch } });
    this.refreshTouch();
  }

  private refreshTouch(): void {
    const t = getSettings().touch;
    this.touchMenu?.setLabel(0, `BUTTONS  ${Math.round(t.scale * 100)}%`);
    this.touchMenu?.setLabel(1, `LAYOUT  ${t.mirrored ? 'LEFT-HANDED' : 'RIGHT-HANDED'}`);
    this.touchMenu?.setLabel(2, `VIBRATION  ${t.haptics ? 'ON' : 'OFF'}`);
  }

  private updateMuteText(): void {
    this.muteText.setText(isMuted() ? `MUTED (${this.label('mute')})` : '');
  }

  /** The key that works for a shared action in this mode. */
  private label(action: SharedAction): string {
    return this.seated ? sharedKeyLabel(action) : keyLabel(action);
  }
}
