import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { customId, loadCustom, loadCustomBests, readCustom, saveCustom } from '../custom';
import { type CustomPanel, openCustomPanel } from '../custom-panel';
import { LEVELS } from '../levels';
import { firstUnsolved, loadProgress, parCount, solvedCount, totalScore } from '../progress';
import { ArcadeControls } from '../../../shared/controls';
import { markRunStart } from '../../../shared/frame';
import { SCENE } from '../../../shared/scenes';
import { tone } from '../../../shared/sfx';
import { bakeTexture, StampLayer } from '../../../shared/stamps';
import { keyLabel } from '../../../shared/settings';
import { isTouchDevice } from '../../../shared/touch';
import { drawGrid, fadeToScene, hex, HUD_LABEL_STYLE, NEON, neonText, PIXEL_FONT, fadeInScene, HUD_COLOR } from '../../../shared/ui';

export const SELECT_SCENE = 'Select';

const COLS = 5;
const TILE_W = 128;
const TILE_H = 104;
const GAP = 16;
const TOP = 130;
/** Room around a tile texture for the selected tile's wide glow stroke. */
const TILE_PAD = 4;
/** The CUSTOM entry: one wide bar under the grid, chosen like a tile after the last level. */
const CUSTOM = LEVELS.length;
const BAR_W = COLS * TILE_W + (COLS - 1) * GAP;
const BAR_H = 32;
const BAR_Y = 518;

/**
 * Level select: a grid of every level, solved ones lit green with their best moves. Every level is
 * open, and the first unsolved one is picked to begin with. Arrows, d-pad or stick to choose, the
 * action button, a click or a tap to play, Pause to go back to the menu. Under the grid, CUSTOM
 * opens a panel that a level can be pasted into (see custom.ts).
 */
export class SelectScene extends Phaser.Scene {
  private selected = 0;
  private tiles!: StampLayer;
  private controls!: ArcadeControls;
  private solved: boolean[] = [];
  private leaving = false;
  private readyAt = 0;
  /** The column of the level tile chosen last, which Up from CUSTOM goes back to. */
  private column = 0;
  /** The custom level panel while it is open: the scene's own input waits for it to close. */
  private panel: CustomPanel | null = null;

  constructor() {
    super(SELECT_SCENE);
  }

  init(data: { level?: number; custom?: boolean; daily?: boolean }): void {
    const progress = loadProgress();
    this.solved = LEVELS.map((l) => progress[l.name] !== undefined);
    this.selected = data.custom ? CUSTOM : typeof data.level === 'number' && LEVELS[data.level] ? data.level : firstUnsolved(progress);
    this.column = this.selected === CUSTOM ? 0 : this.selected % COLS;
    this.leaving = false;
    this.panel = null;
  }

  create(data: { daily?: boolean } = {}): void {
    if (data.daily) {
      // Phaser keeps a scene's data for a later start that passes none, so the choice is used once.
      data.daily = false;
      this.leaving = true;
      this.scene.start(SCENE.game, { daily: true });
      return;
    }
    fadeInScene(this);
    drawGrid(this, WIDTH, HEIGHT);
    const progress = loadProgress();
    neonText(this, WIDTH / 2, 60, 'SELECT LEVEL', 24, NEON.orange);
    const summary = `SOLVED ${solvedCount(progress)} / ${LEVELS.length}    AT PAR ${parCount(progress)}    SCORE ${totalScore(progress).toLocaleString()}`;
    this.add.text(WIDTH / 2, 96, summary, HUD_LABEL_STYLE).setOrigin(0.5);
    // Under the tile labels, which are made before the tile Images.
    this.tiles = new StampLayer(this, -1);

    LEVELS.forEach((def, i) => {
      const { x, y } = this.tileCenter(i);
      const color = this.solved[i] ? NEON.green : NEON.white;
      this.add.text(x, y - 22, String(i + 1), { fontFamily: PIXEL_FONT, fontSize: '20px', color: hex(color) }).setOrigin(0.5);
      this.add.text(x, y + 8, def.name.toUpperCase(), { ...HUD_LABEL_STYLE, fontSize: '8px', color: HUD_COLOR }).setOrigin(0.5);
      const best = progress[def.name];
      const line = best === undefined ? `PAR ${def.par}` : `BEST ${best} / ${def.par}`;
      this.add.text(x, y + 28, line, { ...HUD_LABEL_STYLE, fontSize: '8px', color: best !== undefined && best <= def.par ? hex(NEON.yellow) : HUD_LABEL_STYLE.color }).setOrigin(0.5);
      const zone = this.add.zone(x, y, TILE_W, TILE_H).setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => this.select(i, false));
      zone.on('pointerdown', () => this.play(i));
    });

    const saved = loadCustom();
    const customBest = saved ? loadCustomBests()[customId(saved)] : undefined;
    const customLine = saved ? `CUSTOM LEVEL    PLAY IT OR PASTE ANOTHER${customBest === undefined ? '' : `    BEST ${customBest}`}` : 'CUSTOM LEVEL    PASTE YOUR OWN TO PLAY';
    this.add.text(WIDTH / 2, BAR_Y, customLine, { ...HUD_LABEL_STYLE, color: HUD_COLOR }).setOrigin(0.5);
    const bar = this.add.zone(WIDTH / 2, BAR_Y, BAR_W, BAR_H).setInteractive({ useHandCursor: true });
    bar.on('pointerover', () => this.select(CUSTOM, false));
    bar.on('pointerdown', () => this.play(CUSTOM));

    const back = isTouchDevice() ? 'TAP HERE FOR THE MENU' : `${keyLabel('pause')}: MENU`;
    const hint = isTouchDevice() ? 'TAP A LEVEL TO PLAY' : `ARROWS TO CHOOSE    ${keyLabel('action', true)} TO PLAY`;
    this.add.text(WIDTH / 2, HEIGHT - 48, hint, HUD_LABEL_STYLE).setOrigin(0.5);
    const backText = this.add.text(WIDTH / 2, HEIGHT - 26, back, { ...HUD_LABEL_STYLE, color: hex(NEON.cyan) }).setOrigin(0.5);
    backText.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.leave());

    this.controls = new ArcadeControls(this);
    this.readyAt = this.time.now + 300;
    // The panel is part of the page, not of the scene, so it has to be taken down with the scene.
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.panel?.close());
    this.paint();
  }

  update(): void {
    // A gamepad button still held from the menu would otherwise count as a fresh press.
    if (this.leaving || this.panel || this.time.now < this.readyAt) return;
    const c = this.controls;
    if (c.justPressed('left')) this.select(this.selected - 1);
    if (c.justPressed('right')) this.select(this.selected + 1);
    if (c.justPressed('up')) this.select(this.selected === CUSTOM ? Math.min(Math.floor((CUSTOM - 1) / COLS) * COLS + this.column, CUSTOM - 1) : this.selected - COLS);
    if (c.justPressed('down')) this.select(Math.min(this.selected + COLS, CUSTOM));
    if (c.justPressed('action')) this.play(this.selected);
    else if (c.justPressed('pause')) this.leave();
  }

  private tileCenter(i: number): { x: number; y: number } {
    const rows = Math.ceil(LEVELS.length / COLS);
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const gridW = COLS * TILE_W + (COLS - 1) * GAP;
    const gridH = rows * TILE_H + (rows - 1) * GAP;
    const left = (WIDTH - gridW) / 2;
    const top = TOP + Math.max(0, (380 - gridH) / 2);
    return { x: left + col * (TILE_W + GAP) + TILE_W / 2, y: top + row * (TILE_H + GAP) + TILE_H / 2 };
  }

  private select(i: number, sound = true): void {
    if (this.panel || i < 0 || i > CUSTOM || i === this.selected) return;
    this.selected = i;
    if (i !== CUSTOM) this.column = i % COLS;
    if (sound) tone({ freq: 660, duration: 0.03, type: 'square', volume: 0.03 });
    this.paint();
  }

  private paint(): void {
    this.tiles.begin();
    LEVELS.forEach((_def, i) => {
      const { x, y } = this.tileCenter(i);
      this.tiles.stamp(this.tileTexture(i === this.selected, this.solved[i]), x - TILE_W / 2 - TILE_PAD, y - TILE_H / 2 - TILE_PAD);
    });
    this.tiles.stamp(this.barTexture(this.selected === CUSTOM), (WIDTH - BAR_W) / 2 - TILE_PAD, BAR_Y - BAR_H / 2 - TILE_PAD);
    this.tiles.end();
  }

  /** The CUSTOM bar, baked once per look like the tiles. */
  private barTexture(on: boolean): string {
    return bakeTexture(this, `crates-bar-${on ? 'on' : 'off'}`, BAR_W + TILE_PAD * 2, BAR_H + TILE_PAD * 2, (g) => {
      const color = on ? NEON.yellow : NEON.orange;
      g.fillStyle(color, on ? 0.14 : 0.06).fillRoundedRect(TILE_PAD, TILE_PAD, BAR_W, BAR_H, 10);
      if (on) g.lineStyle(8, color, 0.2).strokeRoundedRect(TILE_PAD, TILE_PAD, BAR_W, BAR_H, 10);
      g.lineStyle(2, color, on ? 1 : 0.6).strokeRoundedRect(TILE_PAD, TILE_PAD, BAR_W, BAR_H, 10);
    });
  }

  /** A level tile, baked once per look: a Graphics would rebuild every tile's rounded rects each frame. */
  private tileTexture(on: boolean, solved: boolean): string {
    const key = `crates-tile-${on ? 'on' : 'off'}-${solved ? 'solved' : 'open'}`;
    return bakeTexture(this, key, TILE_W + TILE_PAD * 2, TILE_H + TILE_PAD * 2, (g) => {
      const color = on ? NEON.yellow : solved ? NEON.green : NEON.purple;
      const left = TILE_PAD;
      const top = TILE_PAD;
      g.fillStyle(color, on ? 0.14 : 0.06).fillRoundedRect(left, top, TILE_W, TILE_H, 10);
      if (on) g.lineStyle(8, color, 0.2).strokeRoundedRect(left, top, TILE_W, TILE_H, 10);
      g.lineStyle(2, color, on ? 1 : 0.6).strokeRoundedRect(left, top, TILE_W, TILE_H, 10);
      if (solved) {
        // A small tick in the corner of a solved level.
        const cx = left + TILE_W - 22;
        const cy = top + 16;
        g.lineStyle(3, NEON.green, 1).beginPath();
        g.moveTo(cx - 6, cy).lineTo(cx - 1, cy + 5).lineTo(cx + 8, cy - 5).strokePath();
      }
    });
  }

  private play(i: number): void {
    if (this.leaving || this.panel) return;
    if (i === CUSTOM) {
      this.openPanel();
      return;
    }
    this.leaving = true;
    this.selected = i;
    this.paint();
    tone({ freq: 880, toFreq: 1320, duration: 0.08, type: 'triangle', volume: 0.05 });
    fadeToScene(this, SCENE.game, { level: i }, markRunStart);
  }

  /**
   * CUSTOM: opens the panel a level is pasted into, starting with the level played last. The text
   * is checked in full (readCustom) before anything is saved or played, and the panel shows why a
   * level was turned away.
   */
  private openPanel(): void {
    this.selected = CUSTOM;
    this.paint();
    tone({ freq: 660, duration: 0.03, type: 'square', volume: 0.03 });
    this.panel = openCustomPanel({
      text: (loadCustom() ?? []).join('\n'),
      onPlay: (text) => {
        const read = readCustom(text);
        if (!read.ok) return read.reason;
        saveCustom(read.rows);
        this.leaving = true;
        tone({ freq: 880, toFreq: 1320, duration: 0.08, type: 'triangle', volume: 0.05 });
        fadeToScene(this, SCENE.game, { custom: read.rows, more: read.more }, markRunStart);
        return null;
      },
      onClose: () => {
        this.panel = null;
        // The press that closed the panel would otherwise count here too.
        this.readyAt = this.time.now + 300;
      },
    });
  }

  private leave(): void {
    if (this.leaving || this.panel) return;
    this.leaving = true;
    fadeToScene(this, SCENE.menu);
  }
}
