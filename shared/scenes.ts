import Phaser from 'phaser';
import { clearRecentUnlocks, drainRecentUnlocks, getHighScore, recordDailyPlay, recordRun, TOP_SIZE, type Trophy } from './achievements';
import { ArcadeControls } from './controls';
import { runAssisted } from './frame';
import { OptionMenu } from './menu';
import { modeIndex, modeQuery, withoutDay } from './modes';
import { DAILY_MODE_LABEL, dailyResult, pastDailyLine, playedDaily, takeLinkedDayPlayed } from './rng';
import { playNotes, SUCCESS_NOTES } from './sfx';
import { keyLabel } from './settings';
import { requestPersistence } from './storage';
import { canShare, resultText, shareResult } from './share';
import { openSharePanel } from './share-panel';
import { showToast } from './toast';
import { isTouchDevice } from './touch';
import { secondTurnData, setTurnRun, type Turn, turnFrom, TURNS_START, turnsResult, withTurns } from './turns';
import { blinkingPrompt, fadeInScene, fadeToScene, MUTED_COLOR, NEON, neonText, onStart } from './ui';

/**
 * Scene keys the shared modules rely on. Every game registers a menu scene as 'Menu', its gameplay
 * scene as 'Game' and the shared ArcadeGameOverScene ('GameOver'); the pause menu, the menu's start
 * prompt and the game-over options all navigate by these keys.
 */
export const SCENE = { menu: 'Menu', game: 'Game', gameOver: 'GameOver' } as const;

export interface MenuOptions {
  gameId: string;
  /** Two title lines, drawn large in two neon colors. */
  title: [string, string];
  colors?: [number, number];
  /** Controls help shown at the bottom. Use \n for a second line. */
  help: string;
  /** Scene to start (defaults to 'Game') and the data to start it with. */
  startScene?: string;
  startData?: object;
  /**
   * Optional choices shown instead of the "press start" prompt, e.g. one or two players.
   * Players pick with left/right (keys, d-pad or stick) and confirm with Space, Enter or A, or click one.
   */
  modes?: { label: string; data: object }[];
  /**
   * Adds a TURNS choice: two players play one run each, passing the controller, and the scores are
   * compared (shared/turns.ts). endRun() does the hand-over and the result; the game scene reads its
   * turn with turnFrom(), and such a run sets no high score, daily result or trophy.
   */
  turns?: boolean;
}

/**
 * Draws the standard menu (title, best score, blinking prompt, help text) and starts the game
 * on click, tap, Space, Enter or any gamepad button. Draw any background decoration before calling this.
 */
export function buildMenu(scene: Phaser.Scene, opts: MenuOptions): void {
  // Back at the menu: anything unlocked in a run that was abandoned belongs to no end screen.
  clearRecentUnlocks();
  // Nor is a turn run being played any more; picking a mode below says whether the next run is one.
  setTurnRun(false);
  const { width, height } = scene.scale.gameSize;
  const [top, bottom] = opts.title;
  const [c1, c2] = opts.colors ?? [NEON.pink, NEON.cyan];
  neonText(scene, width / 2, 170, top, 56, c1);
  neonText(scene, width / 2, 240, bottom, 56, c2);

  const best = getHighScore(opts.gameId);
  if (best > 0) neonText(scene, width / 2, 320, `BEST ${best.toLocaleString()}`, 16, NEON.yellow);

  scene.add
    .text(width / 2, height - 60, opts.help, {
      fontFamily: 'system-ui, sans-serif',
      fontSize: '15px',
      color: MUTED_COLOR,
      align: 'center',
      lineSpacing: 6,
    })
    .setOrigin(0.5);

  const startScene = opts.startScene ?? SCENE.game;
  // Back on the menu after a run from a linked day: the link has done its job, so DAILY is today's again.
  if (takeLinkedDayPlayed()) {
    const { pathname, search, hash } = window.location;
    window.history.replaceState(window.history.state, '', pathname + withoutDay(search) + hash);
  }
  const modes = opts.turns ? withTurns(opts.modes, opts.startData) : opts.modes;
  if (modes) {
    let started = false;
    new OptionMenu(scene, new ArcadeControls(scene), {
      x: width / 2,
      y: 410,
      // Three or more choices sit closer together to fit the screen.
      spacing: modes.length > 3 ? 190 : modes.length > 2 ? 230 : 300,
      // A link such as "?mode=daily" opens the menu on that mode (shared/modes.ts).
      selected: modeIndex(
        modes.map((m) => m.label),
        window.location.search,
      ),
      items: modes.map((m) => ({
        label: m.label,
        onSelect: () => {
          if (started) return;
          started = true;
          setTurnRun(turnFrom(m.data) !== null);
          fadeToScene(scene, startScene, m.data);
        },
      })),
    });
    return;
  }
  blinkingPrompt(scene, width / 2, 410, isTouchDevice() ? 'TAP TO START' : `CLICK OR PRESS ${keyLabel('action', true)}`);
  onStart(scene, () => fadeToScene(scene, startScene, opts.startData ?? {}));
}

/**
 * Records a finished run: counts the play, keeps the score if it is a new best or makes the game's
 * top scores (`rank` is its place there, or 0), and returns the trophies earned during the run.
 * Leave `score` out for matches that have none (two-player versus); the play still counts but
 * cannot be a record.
 */
export function finishRun(gameId: string, score?: number): { isRecord: boolean; rank: number; earned: Trophy[] } {
  // A run slowed by the speed assist sets no record and counts for nothing (see runAssisted in frame.ts).
  if (runAssisted()) {
    clearRecentUnlocks();
    return { isRecord: false, rank: 0, earned: [] };
  }
  const { isRecord, rank } = recordRun(gameId, score);
  // There is now progress worth keeping: ask the browser not to clear it (once per device).
  requestPersistence();
  return { isRecord: isRecord && score !== undefined, rank: score === undefined ? 0 : rank, earned: drainRecentUnlocks() };
}

/** What the game-over screen says in place of a run's own detail line when the speed assist was on. */
export const ASSIST_LINE = 'ASSIST RUN: NO RECORDS';

/**
 * Records the run the game-over screen is about to show, and returns what to say about it. A daily
 * run (one that carries its day) is recorded as that day's result here as well, for every game, and
 * its daily line takes the place of the game's own detail line. A replay of an earlier day
 * (`dailyPast`) is a normal run as far as the records go: it leaves the daily results alone.
 */
export function recordGameOver(data: GameOverData): { isRecord: boolean; rank: number; earned: Trophy[]; detail?: string } {
  // The assist mark is read when the run ends (endRun); by now the game-over screen has reset it.
  if (data.assisted) {
    clearRecentUnlocks();
    return { isRecord: false, rank: 0, earned: [], detail: ASSIST_LINE };
  }
  let detail = data.detail;
  if (data.daily && data.dailyPast) detail = pastDailyLine(data.daily);
  else if (data.daily) {
    // The day's result comes before the run, so an arcade trophy for daily play is among the trophies this run earned.
    const first = !playedDaily(data.gameId, data.daily);
    detail = dailyResult(data.gameId, data.score, data.daily);
    recordDailyPlay(data.daily, first);
  }
  return { ...finishRun(data.gameId, data.score), detail };
}

const restartData = new WeakMap<Phaser.Scene, object>();

/**
 * Sets the data a scene is restarted with (pause menu RESTART, game over PLAY AGAIN). PauseController
 * calls this with its `restartData` option, so each game states it once. Pass undefined to clear it.
 */
export function setRestartData(scene: Phaser.Scene, data: object | undefined): void {
  if (data) restartData.set(scene, data);
  else restartData.delete(scene);
}

/** The data to restart a scene with: what setRestartData recorded, else whatever the scene was started with. */
export function restartDataFor(scene: Phaser.Scene): object {
  return restartData.get(scene) ?? (scene.sys.settings.data as object | undefined) ?? {};
}

const endedScenes = new WeakSet<Phaser.Scene>();

/**
 * True once endRun() has been called for the scene's current run, until the scene shuts down. The
 * pause menu uses it, so a game that is over cannot be paused whatever else the game allows.
 */
export function hasEnded(scene: Phaser.Scene): boolean {
  return endedScenes.has(scene);
}

/**
 * Ends a run: after `delayMs` (time for the death effects to play), hands over to the shared
 * game-over screen. Only the first call per run counts, so two things ending the run in the same
 * moment cannot start the screen twice. PLAY AGAIN restarts with `data.restartData`, or with the
 * same data the pause menu's RESTART uses.
 *
 * A turn run (the scene was started by the menu's TURNS mode, see shared/turns.ts) does not reach
 * the game-over screen: player 1's run hands over to player 2, and player 2's run ends in the match
 * result. Neither sets a high score or a daily result.
 */
export function endRun(scene: Phaser.Scene, data: GameOverData, delayMs = 0): void {
  if (endedScenes.has(scene)) return;
  endedScenes.add(scene);
  // Scene instances are reused, so the guard is lifted when this run's scene shuts down.
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => endedScenes.delete(scene));
  const payload: GameOverData = { ...data, assisted: runAssisted(), restartData: data.restartData ?? restartDataFor(scene) };
  const turn = turnFrom(scene.sys.settings.data);
  const start = turn ? () => endTurn(scene, turn, payload) : () => scene.scene.start(SCENE.gameOver, payload);
  if (delayMs > 0) scene.time.delayedCall(delayMs, start);
  else start();
}

/** Colors of the two players in the TURNS mode (index 1 and 2), for the turn screens and a game's HUD; a draw is yellow. */
export const TURN_COLORS = [NEON.yellow, NEON.cyan, NEON.pink] as const;

/**
 * Ends one player's turn, over the finished game. After player 1: their score and a "PLAYER 2 READY"
 * prompt that waits for a press, so the device can change hands, then the game again for player 2.
 * After player 2: the shared match result, with a rematch that starts again from player 1.
 */
function endTurn(scene: Phaser.Scene, turn: Turn, run: GameOverData): void {
  if (turn.toBeat !== undefined) {
    const { winner, title, tally } = turnsResult(turn.toBeat, run.score);
    showMatchResult(scene, new ArcadeControls(scene), { gameId: run.gameId, title, color: TURN_COLORS[winner], tally, rematchData: TURNS_START });
    return;
  }
  const { width, height } = scene.scale.gameSize;
  scene.add.rectangle(0, 0, width, height, NEON.bg, 0.8).setOrigin(0).setDepth(40);
  neonText(scene, width / 2, 200, `PLAYER 1  ${run.score.toLocaleString()}`, 28, TURN_COLORS[1]).setDepth(41);
  neonText(scene, width / 2, 280, 'PLAYER 2 READY', 36, TURN_COLORS[2]).setDepth(41);
  const next = secondTurnData(run.restartData ?? {}, run.score);
  // Short delay so the input that ended the run doesn't start the next one before the device has changed hands.
  scene.time.delayedCall(700, () => {
    blinkingPrompt(scene, width / 2, 400, isTouchDevice() ? 'TAP TO START' : `CLICK OR PRESS ${keyLabel('action', true)}`).setDepth(41);
    onStart(scene, () => fadeToScene(scene, scene.scene.key, next));
  });
}

/** Leaves the game page for the hub, which is two folders up from every game. */
export function toArcade(): void {
  window.location.assign('../../');
}

/** The end screens' trophy line: up to two names, then a count of the rest. Exported for its test. */
export function trophyLine(earned: Trophy[]): string {
  const names = earned.map((t) => t.title.toUpperCase());
  return `TROPHY: ${names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2} MORE` : names.join(', ')}`;
}

export interface MatchResultOptions {
  gameId: string;
  /** Headline, e.g. "PLAYER 1 WINS!". */
  title: string;
  color: number;
  /** Final tally, e.g. "7 - 4". */
  tally: string;
  /** Data the Game scene is restarted with for a rematch. */
  rematchData: object;
}

/**
 * End screen for two-player matches, drawn over the finished game: who won, the tally, any trophies
 * earned, and Rematch / Menu / Arcade options that work with keyboard, gamepad and touch. Records the play.
 * A match of turns ends here too (endRun), which is why a turn run counts as a play and nothing more.
 */
export function showMatchResult(
  scene: Phaser.Scene,
  controls: ArcadeControls<string> | ArcadeControls<string>[],
  opts: MatchResultOptions,
): void {
  const { width, height } = scene.scale.gameSize;
  const { earned } = finishRun(opts.gameId);
  scene.add.rectangle(0, 0, width, height, NEON.bg, 0.8).setOrigin(0).setDepth(40);
  neonText(scene, width / 2, 200, opts.title, 36, opts.color).setDepth(41);
  neonText(scene, width / 2, 270, opts.tally, 28, NEON.white).setDepth(41);
  if (earned.length) neonText(scene, width / 2, 330, trophyLine(earned), 11, NEON.green).setDepth(41);
  playNotes(scene, SUCCESS_NOTES, { stepMs: 110, duration: 0.18, type: 'triangle', volume: 0.09 });
  // Short delay so the input that ended the match doesn't instantly pick an option.
  scene.time.delayedCall(700, () => {
    let chosen = false;
    const go = (key: string, data?: object) => {
      if (chosen) return;
      chosen = true;
      fadeToScene(scene, key, data);
    };
    new OptionMenu(scene, controls, {
      x: width / 2,
      y: 400,
      spacing: 240,
      depth: 41,
      items: [
        { label: 'REMATCH', onSelect: () => go(SCENE.game, opts.rematchData) },
        { label: 'MENU', onSelect: () => go(SCENE.menu) },
        { label: 'ARCADE', onSelect: toArcade },
      ],
    });
  });
}

export interface GameOverData {
  gameId: string;
  score: number;
  /** Optional extra line, e.g. "REACHED LEVEL 4". */
  detail?: string;
  /**
   * The UTC date of the daily challenge this run was, if it was one. The game-over screen records
   * the score as that day's result and names the day in the shared result.
   */
  daily?: string;
  /** True when `daily` is an earlier day replayed from a shared link, which is not recorded. */
  dailyPast?: boolean;
  /** True when any part of the run was slowed by the speed assist: it is shown but sets no record, daily result or trophy. */
  assisted?: boolean;
  restartScene?: string;
  restartData?: object;
}

/**
 * Shared game-over screen: final score, high-score check, any trophies earned this run, and
 * Play again / Menu / Arcade options, plus Share where the browser can share or copy text.
 * Its key is SCENE.gameOver.
 */
export class ArcadeGameOverScene extends Phaser.Scene {
  constructor() {
    super(SCENE.gameOver);
  }

  create(data: GameOverData): void {
    const { width } = this.scale.gameSize;
    const { isRecord, rank, earned, detail } = recordGameOver(data);
    fadeInScene(this);

    neonText(this, width / 2, 130, 'GAME OVER', 48, NEON.pink);
    neonText(this, width / 2, 220, data.score.toLocaleString(), 40, NEON.cyan);
    if (detail) neonText(this, width / 2, 270, detail, 14, NEON.white);

    if (isRecord) {
      const record = neonText(this, width / 2, 315, 'NEW HIGH SCORE!', 18, NEON.yellow);
      this.tweens.add({ targets: record, scale: 1.15, duration: 400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else {
      // Not a record, but a run that made the game's top scores still gets a mention.
      const placed = rank > 1 ? `NO. ${rank} IN YOUR TOP ${TOP_SIZE}   ` : '';
      neonText(this, width / 2, 315, `${placed}BEST ${getHighScore(data.gameId).toLocaleString()}`, 14, NEON.yellow);
    }

    if (earned.length) neonText(this, width / 2, 365, trophyLine(earned), 11, NEON.green);

    // Short delay so the input that ended the run doesn't instantly pick an option.
    this.time.delayedCall(600, () => {
      let chosen = false;
      const go = (key: string, payload?: object) => {
        if (chosen) return;
        chosen = true;
        fadeToScene(this, key, payload);
      };
      // Sharing stays on this screen, so the player can still pick where to go next.
      let sharing = false;
      // An assisted run is not the day's result, so its shared text does not claim to be.
      const sharedDaily = data.assisted ? undefined : data.daily;
      const share = async () => {
        if (chosen || sharing) return;
        sharing = true;
        // The page is titled "<game> · GH Arcade" (build/game-pages.ts).
        const text = resultText({ title: document.title.split(' · ')[0], score: data.score, daily: sharedDaily });
        // A daily result links to its day, so whoever opens it gets the same board even after midnight UTC.
        const page = window.location.origin + window.location.pathname;
        const url = sharedDaily ? page + modeQuery(DAILY_MODE_LABEL, sharedDaily) : page;
        const outcome = await shareResult(text, url);
        if (outcome === 'copied') showToast('Copied', 'Paste your result anywhere');
        if (outcome !== 'failed' || chosen) {
          sharing = false;
          return;
        }
        // The browser refused (it does for a gamepad press): show the result to copy by hand. The
        // options wait under the panel until B, Esc or CLOSE hands them back.
        menu.setEnabled(false);
        let leaving = false;
        const panel = openSharePanel(text, url, () => {
          sharing = false;
          this.events.off(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
          if (!leaving) menu.setEnabled(true);
        });
        // The panel is not part of the scene, so it has to be taken down with it.
        const onShutdown = () => {
          leaving = true;
          panel.close();
        };
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
      };
      const shareable = canShare();
      const menu = new OptionMenu(this, new ArcadeControls(this), {
        x: width / 2,
        y: 450,
        // Four options need to sit closer together to fit the screen.
        spacing: shareable ? 180 : 240,
        size: 16,
        items: [
          { label: 'PLAY AGAIN', onSelect: () => go(data.restartScene ?? SCENE.game, data.restartData ?? {}) },
          { label: 'MENU', onSelect: () => go(SCENE.menu) },
          ...(shareable ? [{ label: 'SHARE', onSelect: () => void share() }] : []),
          // The natural exit point: back to the hub without starting another run first.
          { label: 'ARCADE', onSelect: toArcade },
        ],
      });
    });
  }
}
