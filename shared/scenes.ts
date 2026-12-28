import Phaser from 'phaser';
import { clearRecentUnlocks, getAssistScores, getHighScore, TOP_SIZE, type Trophy } from './achievements';
import { announce } from './announce';
import { ArcadeControls } from './controls';
import { markRunStart, runAssisted } from './frame';
import { OptionMenu } from './menu';
import { modeIndex, scoreToBeat, takeBeatResult } from './modes';
import { dropPlayedDay } from './rng';
import { ASSIST_LINE, type EndedRun, finishRun, recordGameOver } from './run-record';
import { playNotes, SUCCESS_NOTES } from './sfx';
import { keyLabel } from './settings';
import { canShare } from './share';
import { shareRun } from './share-run';
import { isTouchDevice } from './touch';
import { beatLine, secondTurnData, setTurnRun, type Turn, turnFrom, TURNS_START, turnsResult, withTurns } from './turns';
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
  /** An optional setup screen beside the mode picker. It can hold a start for a seat change. */
  lobby?: (scene: Phaser.Scene, gameId: string, controls: ArcadeControls, modes: OptionMenu) => ((data: object) => boolean) | undefined;
}

/** What starts a run where there is nothing to choose. */
function startPrompt(): string {
  return isTouchDevice() ? 'TAP TO START' : `CLICK OR PRESS ${keyLabel('action', true)}`;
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

  announce(`${top} ${bottom}`);
  const best = getHighScore(opts.gameId);
  const beat = scoreToBeat();
  const lines = [...(best > 0 ? [`BEST ${best.toLocaleString()}`] : []), ...(beat === null ? [] : [beatLine(beat)])];
  // One line for both: some games write their own just below it.
  if (lines.length) neonText(scene, width / 2, 320, lines.join('   '), 16, NEON.yellow);
  for (const line of lines) announce(line);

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
  dropPlayedDay();
  const modes = opts.turns ? withTurns(opts.modes, opts.startData) : opts.modes;
  if (modes) {
    let started = false;
    const controls = new ArcadeControls(scene);
    const menu = new OptionMenu(scene, controls, {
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
          if (started || (ready && !ready(m.data))) return;
          started = true;
          setTurnRun(turnFrom(m.data) !== null);
          fadeToScene(scene, startScene, m.data);
        },
      })),
    });
    const ready = opts.lobby?.(scene, opts.gameId, controls, menu);
    return;
  }
  const prompt = startPrompt();
  blinkingPrompt(scene, width / 2, 410, prompt);
  announce(prompt);
  onStart(scene, () => fadeToScene(scene, startScene, opts.startData ?? {}));
}

export { ASSIST_LINE, finishRun, recordGameOver };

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
    // The match is recorded here, like a versus match. Only its two runs were turn runs, and so is a rematch.
    setTurnRun(false);
    showMatchResult(scene, new ArcadeControls(scene), { gameId: run.gameId, title, color: TURN_COLORS[winner], tally, rematchData: TURNS_START });
    setTurnRun(true);
    return;
  }
  const { width, height } = scene.scale.gameSize;
  scene.add.rectangle(0, 0, width, height, NEON.bg, 0.8).setOrigin(0).setDepth(40);
  neonText(scene, width / 2, 200, `PLAYER 1  ${run.score.toLocaleString()}`, 28, TURN_COLORS[1]).setDepth(41);
  neonText(scene, width / 2, 280, 'PLAYER 2 READY', 36, TURN_COLORS[2]).setDepth(41);
  announce(`PLAYER 1, ${run.score.toLocaleString()}`);
  announce('PLAYER 2 READY');
  const next = secondTurnData(run.restartData ?? {}, run.score);
  // Short delay so the input that ended the run doesn't start the next one before the device has changed hands.
  scene.time.delayedCall(700, () => {
    const prompt = startPrompt();
    blinkingPrompt(scene, width / 2, 400, prompt).setDepth(41);
    announce(prompt);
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
  /** Pass false to leave out the winner's jingle, for a run that ended in a loss. */
  jingle?: boolean;
}

/**
 * End screen for two-player matches, drawn over the finished game: who won, the tally, any trophies
 * earned, and Rematch / Menu / Arcade options that work with keyboard, gamepad and touch. Records the play.
 * A match of turns ends here too (endRun), and counts as one play like any other match.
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
  for (const line of [opts.title, opts.tally, ...(earned.length ? [trophyLine(earned)] : [])]) announce(line);
  if (opts.jingle !== false) playNotes(scene, SUCCESS_NOTES, { stepMs: 110, duration: 0.18, type: 'triangle', volume: 0.09 });
  // Short delay so the input that ended the match doesn't instantly pick an option.
  scene.time.delayedCall(700, () => {
    let chosen = false;
    const go = (key: string, data?: object) => {
      if (chosen) return;
      chosen = true;
      fadeToScene(scene, key, data, key === SCENE.game ? markRunStart : undefined);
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

export interface GameOverData extends EndedRun {
  /** Carry extra controllers into PLAY AGAIN without changing the next run's data. */
  menuControls?: (scene: Phaser.Scene, gameId: string, controls: ArcadeControls) => void;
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
    for (const line of ['GAME OVER', `SCORE ${data.score.toLocaleString()}`, ...(detail ? [detail] : [])]) announce(line);
    if (data.note) {
      neonText(this, width / 2, 292, data.note, 11, NEON.white);
      announce(data.note);
    }

    const outcome = takeBeatResult(data.score);
    if (outcome) {
      neonText(this, width / 2, 315, isRecord ? `${outcome}   NEW HIGH SCORE!` : outcome, 16, NEON.yellow);
      announce(outcome);
      if (isRecord) announce('NEW HIGH SCORE');
    } else if (isRecord) {
      const record = neonText(this, width / 2, 315, 'NEW HIGH SCORE!', 18, NEON.yellow);
      announce('NEW HIGH SCORE');
      this.tweens.add({ targets: record, scale: 1.15, duration: 400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else if (!data.ownScore) {
      // Not a record, but a run that made the game's top scores still gets a mention.
      const placed = rank > 1 ? `NO. ${rank} IN YOUR TOP ${TOP_SIZE}   ` : '';
      const best = data.assisted ? `ASSIST BEST ${(getAssistScores(data.gameId)[0]?.score ?? 0).toLocaleString()}` : `${placed}BEST ${getHighScore(data.gameId).toLocaleString()}`;
      neonText(this, width / 2, 315, best, 14, NEON.yellow);
      announce(best);
    }

    if (earned.length) {
      neonText(this, width / 2, 365, trophyLine(earned), 11, NEON.green);
      announce(trophyLine(earned));
    }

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
        // The options wait under the panel until B, Esc or CLOSE hands them back.
        let leaving = false;
        const panel = await shareRun({ score: data.score, daily: sharedDaily }, {
          onPanel: () => {
            if (!chosen) menu.setEnabled(false);
            return !chosen;
          },
          onPanelClose: () => {
            sharing = false;
            this.events.off(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
            if (!leaving) menu.setEnabled(true);
          },
        });
        // The panel is not part of the scene, so it has to be taken down with it.
        const onShutdown = () => {
          leaving = true;
          panel?.close();
        };
        if (panel) this.events.once(Phaser.Scenes.Events.SHUTDOWN, onShutdown);
        else sharing = false;
      };
      const shareable = canShare();
      const controls = new ArcadeControls(this);
      data.menuControls?.(this, data.gameId, controls);
      const menu = new OptionMenu(this, controls, {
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
