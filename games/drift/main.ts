import '../../shared/game-shell.css';
import './styles.css';
import { clearRecentUnlocks, getAssistScores, getHighScore, TOP_SIZE, trophiesFor } from '../../shared/achievements';
import { nameCanvas } from '../../shared/announce';
import { bootPage, followGameSpeed } from '../../shared/boot';
import { hideLoader, initGameChrome } from '../../shared/chrome';
import { isTouchDevice } from '../../shared/device';
import { markRunStart, notePlayedFrame, runAssisted, simDelta } from '../../shared/frame';
import { linkedDay, modeAsked, scoreToBeat, takeBeatResult } from '../../shared/modes';
import { ownHelp } from '../../shared/own-controls';
import { announcePause, PAUSE_REQUEST_EVENT } from '../../shared/pause-events';
import { DAILY_KEEP, DAILY_MODE_LABEL, dailyOutcome, type DailyRun, dailyRunFrom, dailySeed, dropPlayedDay, getDailyBest, playedDaily } from '../../shared/rng';
import { recordGameOver } from '../../shared/run-record';
import { getSettings, helpKeys, keyCodesFor, keyLabel, nextGameSpeed, nextTouchScale, onSettingsChange, type TouchSettings, updateSettings } from '../../shared/settings';
import { isMuted, setMuted, tone } from '../../shared/sfx';
import { canShare } from '../../shared/share';
import { shareRun } from '../../shared/share-run';
import { upgradeById } from './content/upgrades';
import { EXTRA_CONTROLS } from './controls';
import { attachPlayerInput, createPadMenu, pickedUpgrade } from './player-input';
import { createScene } from './render/scene';
import { rememberPositions } from './render/smooth';
import { snapCamera, syncScene } from './render/sync';
import { pickDraft } from './sim/draft';
import { resetInput } from './sim/input';
import { startLoop } from './sim/loop';
import { stepWorld } from './sim/step';
import { generateAsteroidField } from './sim/systems/asteroids';
import { createRun, type GameWorld } from './sim/world';
import type { TROPHIES } from './trophies';
import { createFeedback } from './ui/feedback';
import { createHud } from './ui/hud';
import { createPanel, type PanelItem } from './ui/panel';

const GAME = 'drift';
const ARCADE = '../../';
const { reach, addCounter } = trophiesFor<typeof TROPHIES>();

type Mode = 'menu' | 'playing' | 'paused' | 'over';

/** A run of the day's challenge, which is the same for everyone, or one of its own. */
function newRun(daily: DailyRun | null = null): GameWorld {
  const ctx = createRun(daily ? `${GAME}:${daily.day}` : (Math.random() * 2 ** 32) >>> 0);
  generateAsteroidField(ctx);
  return ctx;
}

/** The end screen's shared lines are written for the Phaser games' capitals: "DAILY 2026-12-27   NEW BEST TODAY" reads "Daily 2026-12-27: new best today" here. */
function sentence(line: string): string {
  return line[0] + line.slice(1).toLowerCase().replace(/ {3}/, ': ');
}

/** "2:05" */
function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function start(): void {
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  const hudRoot = document.getElementById('hud') as HTMLElement;
  const build = document.getElementById('build') as HTMLElement;
  const brake = document.getElementById('brake') as HTMLButtonElement;
  const panel = createPanel(document.getElementById('panel') as HTMLElement);

  nameCanvas(canvas);
  const view = createScene(canvas);
  const controls = attachPlayerInput(canvas, brake, view);
  const padMenu = createPadMenu();
  const updateHud = createHud();

  let mode: Mode = 'menu';
  /** The daily challenge being played, or null for a normal run. */
  let daily: DailyRun | null = null;
  let ctx = newRun();
  let feedback = createFeedback(ctx);
  snapCamera(ctx, view);

  const setMode = (next: Mode): void => {
    mode = next;
    const inRun = mode === 'playing' || mode === 'paused';
    hudRoot.hidden = build.hidden = !inRun;
    announcePause({ paused: mode === 'paused', available: inRun });
    brake.hidden = mode !== 'playing' || !isTouchDevice();
    brake.classList.toggle('mirrored', getSettings().touch.mirrored);
    brake.style.setProperty('--scale', String(getSettings().touch.scale));
    canvas.classList.toggle('aiming', mode === 'playing');
    controls.release();
  };

  const play = (asDaily: boolean): void => {
    clearRecentUnlocks();
    markRunStart();
    resetInput();
    daily = dailyRunFrom({ daily: asDaily }, GAME);
    ctx = newRun(daily);
    feedback = createFeedback(ctx);
    snapCamera(ctx, view);
    panel.hide();
    setMode('playing');
  };

  const again = (): void => play(daily !== null);
  const arcade: PanelItem = { label: 'Arcade', href: ARCADE };

  /** Shown during a run while the sound is off, as in the other games. */
  const mutedMark = document.getElementById('muted') as HTMLElement;
  const showMuted = (): void => {
    mutedMark.hidden = !isMuted();
    mutedMark.textContent = `Muted (${keyLabel('mute', true)})`;
  };

  /** The best run so far, once there is one. */
  const bestLine = (): string[] => (getHighScore(GAME) > 0 ? [`Best: ${getHighScore(GAME)} ore`] : []);

  /** The score a shared link asks the player to beat. */
  const beatLine = (): string[] => {
    const target = scoreToBeat();
    return target === null ? [] : [`To beat: ${target.toLocaleString()} ore`];
  };

  /** What the Daily item says about the challenge it starts. */
  const dailyDetail = (): string => {
    const linked = linkedDay(window.location.search, dailySeed(), DAILY_KEEP);
    if (linked && linked !== dailySeed()) return `The challenge of ${linked}`;
    return playedDaily(GAME) ? `Best today: ${getDailyBest(GAME)} ore` : 'The same field for everyone today';
  };

  const showMenu = (): void => {
    // An abandoned run's trophies belong to no end screen.
    clearRecentUnlocks();
    dropPlayedDay();
    const steer = isTouchDevice()
      ? 'Drag on the left to thrust. Drag on the right to aim and fire.'
      : `Thrust with ${helpKeys(['up', 'left', 'down', 'right'], 'WASD or the arrow keys')}. Aim and fire with the mouse, or hold ${keyLabel('alt', true)} to fire at the nearest wreck. ${keyLabel('action', true)} brakes.`;
    panel.show({
      title: 'Drift Rig',
      lines: [steer, 'The drill cuts by itself when you match speed with a rock. Collect the ore and it buys upgrades.', ...bestLine(), ...beatLine()],
      items: [{ label: 'Undock', onSelect: () => play(false) }, { label: 'Daily', detail: dailyDetail(), onSelect: () => play(true) }, arcade],
      // A link such as "?mode=daily" opens the menu on that choice, as in the other games.
      focus: modeAsked(window.location.search, DAILY_MODE_LABEL) ? 1 : 0,
    });
    setMode('menu');
  };

  /** The key that picks an upgrade, for its card. */
  const pickKey = (index: number): string => ownHelp(GAME, EXTRA_CONTROLS).key((['pick1', 'pick2', 'pick3'] as const)[index], String(index + 1));

  const showDraft = (): void => {
    const { draft, stacks } = ctx.run;
    if (!draft) return;
    controls.release();
    tone({ freq: 520, toFreq: 880, duration: 0.18, type: 'triangle', volume: 0.07 });
    panel.show({
      title: 'Fit an upgrade',
      layout: 'cards',
      items: draft.offers.map((id, index) => {
        const upgrade = upgradeById(id);
        const fitted = stacks[id] ?? 0;
        return {
          label: upgrade?.label ?? id,
          detail: upgrade?.description,
          note: fitted > 0 ? `${pickKey(index)}   fitted ${fitted} of ${upgrade?.maxStacks}` : pickKey(index),
          onSelect: () => {
            pickDraft(ctx, index);
            panel.hide();
            controls.release();
            reach('drift.fitted', Object.values(ctx.run.stacks).reduce((sum, count) => sum + count, 0));
          },
        };
      }),
    });
  };

  const resume = (): void => {
    panel.hide();
    setMode('playing');
    // Paused in the middle of a draft: the choice is still to be made.
    showDraft();
  };

  const soundLabel = (): string => `Sound: ${isMuted() ? 'off' : 'on'}`;
  const speedLabel = (): string => `Speed: ${Math.round(getSettings().gameSpeed * 100)}%`;
  const setTouch = (patch: Partial<TouchSettings>): void => void updateSettings({ touch: { ...getSettings().touch, ...patch } });

  /** The pause menu's second page. The size and side of the touch controls apply when play resumes. */
  const showSettings = (): void => {
    const touch: PanelItem[] = [
      { label: () => `Buttons: ${Math.round(getSettings().touch.scale * 100)}%`, onSelect: () => setTouch({ scale: nextTouchScale(getSettings().touch.scale) }) },
      { label: () => `Layout: ${getSettings().touch.mirrored ? 'left-handed' : 'right-handed'}`, onSelect: () => setTouch({ mirrored: !getSettings().touch.mirrored }) },
      { label: () => `Vibration: ${getSettings().touch.haptics ? 'on' : 'off'}`, onSelect: () => setTouch({ haptics: !getSettings().touch.haptics }) },
    ];
    panel.show({
      title: 'Settings',
      lines: ['Below 100% speed a run sets no records.'],
      layout: 'grid',
      items: [
        // Up by 20% each time, and from 100% back to 0, as in the other games.
        { label: () => `Volume: ${Math.round(getSettings().volume * 100)}%`, onSelect: () => void updateSettings({ volume: (Math.round(getSettings().volume * 5) + 1) % 6 / 5 }) },
        { label: soundLabel, onSelect: () => setMuted(!isMuted()) },
        { label: () => `Colors: ${getSettings().palette === 'colorblind' ? 'colorblind' : 'neon'}`, onSelect: () => void updateSettings({ palette: getSettings().palette === 'neon' ? 'colorblind' : 'neon' }) },
        { label: () => `Rumble: ${getSettings().rumble ? 'on' : 'off'}`, onSelect: () => void updateSettings({ rumble: !getSettings().rumble }) },
        { label: speedLabel, onSelect: () => void updateSettings({ gameSpeed: nextGameSpeed(getSettings().gameSpeed) }) },
        ...(isTouchDevice() ? touch : []),
        { label: 'Back', onSelect: () => showPause(2) },
      ],
    });
  };

  const showPause = (focus = 0): void =>
    panel.show({
      title: 'Paused',
      lines: daily ? [`Daily ${daily.day}`] : [],
      items: [
        { label: 'Resume', onSelect: resume },
        { label: 'Restart', onSelect: again },
        { label: 'Settings', onSelect: showSettings },
        { label: 'Main menu', onSelect: showMenu },
        arcade,
      ],
      focus,
    });

  const pause = (): void => {
    if (mode !== 'playing') return;
    setMode('paused');
    showPause();
  };

  const togglePause = (): void => {
    if (mode === 'paused') resume();
    else pause();
  };

  /** True while a result is being shared, when the gamepad must leave the end panel alone. */
  let sharing = false;
  const share = async (score: number, day?: string): Promise<void> => {
    if (sharing) return;
    sharing = true;
    const opened = await shareRun({ score, daily: day }, { onPanel: () => mode === 'over', onPanelClose: () => (sharing = false) });
    if (!opened) sharing = false;
  };

  const endRun = (): void => {
    const { oreLifetime: score, elapsed } = ctx.run;
    const assisted = runAssisted();
    const lines = [`${score} ore in ${clock(elapsed)}`];
    // A run slowed by the speed assist counts as a play with scores of its own, and sets no record (shared/frame.ts).
    const { isRecord, rank, earned, detail } = recordGameOver({ gameId: GAME, score, assisted, ...dailyOutcome(daily) });
    if (detail) lines.push(sentence(detail));
    const beatResult = takeBeatResult(score);
    if (beatResult) lines.push(sentence(beatResult));
    if (assisted) lines.push(`Assist best ${getAssistScores(GAME)[0]?.score ?? score}`);
    else {
      // Not a record, but a run that made the game's top scores still gets a mention.
      if (!isRecord && rank > 1) lines.push(`No. ${rank} in your top ${TOP_SIZE}`);
      lines.push(...(isRecord ? ['New best'] : bestLine()));
      if (earned.length > 0) lines.push(`Trophies: ${earned.map((trophy) => trophy.title).join(', ')}`);
    }
    setMode('over');
    // An assisted run is not the day's result, so its shared text does not claim to be.
    const day = assisted ? undefined : daily?.day;
    panel.show({
      title: 'Hull lost',
      lines,
      items: [
        { label: 'Play again', onSelect: again },
        { label: 'Menu', onSelect: showMenu },
        ...(canShare() ? [{ label: 'Share', onSelect: () => void share(score, day) }] : []),
        arcade,
      ],
    });
  };

  const step = (dt: number): void => {
    const before = ctx.run.oreLifetime;
    controls.read(ctx);
    rememberPositions();
    stepWorld(ctx, dt);
    feedback();
    const { run } = ctx;
    if (run.oreLifetime > before) {
      addCounter('drift.total', run.oreLifetime - before);
      reach('drift.ore', run.oreLifetime);
    }
    reach('drift.time', run.elapsed / 60);
    if (run.draft) showDraft();
    if (run.over) endRun();
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (keyCodesFor('mute').includes(e.keyCode)) setMuted(!isMuted());
    if (keyCodesFor('pause').includes(e.keyCode)) togglePause();
    if (mode !== 'playing' || !ctx.run.draft) return;
    const choice = pickedUpgrade(e.keyCode);
    if (choice >= 0) panel.select(choice);
  });
  // The run waits when the player looks away, or when the gamepad they were playing on drops out.
  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => document.hidden && pause());
  window.addEventListener('gamepaddisconnected', pause);
  // The page's own Pause button.
  window.addEventListener(PAUSE_REQUEST_EVENT, togglePause);

  followGameSpeed();
  // The mute key and button work while paused as well, so the labels follow the settings themselves.
  onSettingsChange(() => {
    panel.refresh();
    showMuted();
  });
  showMuted();

  showMenu();
  // Handy for debugging and automated tests in `npm run dev`; stripped from production builds.
  if (import.meta.env.DEV) Object.assign(window, { game: { run: () => ctx } });
  startLoop(
    (frame) => {
      const pad = padMenu();
      if (pad.mute) setMuted(!isMuted());
      if (pad.pause) togglePause();
      else if (panel.isOpen() && !sharing) {
        if (pad.move !== 0) panel.move(pad.move);
        if (pad.select) panel.select();
      }
      if (mode !== 'playing' || ctx.run.draft) return 0;
      notePlayedFrame(frame * 1000);
      return simDelta(frame);
    },
    (dt) => {
      // One frame can hold several steps; the ones after a draft opens or the run ends are not played.
      if (mode === 'playing' && !ctx.run.draft) step(dt);
    },
    (frame, blend) => {
      syncScene(ctx, view, frame, blend);
      updateHud(ctx);
      view.renderer.render(view.scene, view.camera);
      hideLoader();
    },
  );
}

bootPage();
// The field fills the window at any shape, so the page buttons need no room made for them.
initGameChrome();
start();
