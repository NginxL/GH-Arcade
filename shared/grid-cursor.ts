import { type Dir, DIR_STEP, DIRS, HoldRepeat, type HoldRepeatOptions } from './hold-repeat';

/**
 * The keyboard and gamepad cursor of a grid game, with the mouse's hover cell beside it. One copy
 * of the rules, so every grid game behaves the same. No Phaser here: the scene draws it.
 *
 *   const cursor = new GridCursor({ delayMs: 260, rateMs: 70 });
 *   cursor.setSize(cols, rows);
 *   for (const step of cursor.update(dtMs, (d) => c.justPressed(d), (d) => c.isDown(d))) redraw();
 *   if (c.justPressed('action') && cursor.press()) act(cursor.index);
 *
 * - The cursor is hidden until a key or button uses it, and hides again when a pointer picks a cell.
 * - The first direction or press from a hidden cursor only shows where it is.
 * - A step stops at the edge of the grid. Held directions repeat (see HoldRepeat).
 * - Cells are given as (col, row), or as an index counting along the rows; -1 means no cell.
 */

/** One step of the cursor: `moved` false when it only came into view. */
export interface GridCursorStep {
  moved: boolean;
  col: number;
  row: number;
  /** The cell as an index, `row * cols + col`. */
  index: number;
}

export class GridCursor {
  private cols = 1;
  private rows = 1;
  private c = 0;
  private r = 0;
  private visible = false;
  private hc = -1;
  private hr = -1;
  private readonly repeat: HoldRepeat;

  constructor(repeat: HoldRepeatOptions) {
    this.repeat = new HoldRepeat(DIRS, repeat);
  }

  get col(): number {
    return this.c;
  }

  get row(): number {
    return this.r;
  }

  /** The cursor's cell as an index. */
  get index(): number {
    return this.r * this.cols + this.c;
  }

  /** True once a key or button has brought the cursor into view. */
  get shown(): boolean {
    return this.visible;
  }

  /** The column under the mouse, or -1. */
  get hoverCol(): number {
    return this.hc;
  }

  /** The row under the mouse, or -1. */
  get hoverRow(): number {
    return this.hr;
  }

  /** The cell under the mouse as an index, or -1. */
  get hoverIndex(): number {
    return this.hc < 0 ? -1 : this.hr * this.cols + this.hc;
  }

  /** Sets the grid's size, for a new board. The cursor stays on the grid and the hover is dropped. */
  setSize(cols: number, rows: number): void {
    this.cols = Math.max(1, Math.floor(cols));
    this.rows = Math.max(1, Math.floor(rows));
    this.moveTo(this.c, this.r);
    this.clearHover();
  }

  /** Puts the cursor on a cell (the nearest one, if it is off the grid) without showing or hiding it. */
  moveTo(col: number, row: number): void {
    this.c = Math.max(0, Math.min(this.cols - 1, Math.floor(col)));
    this.r = Math.max(0, Math.min(this.rows - 1, Math.floor(row)));
  }

  /** moveTo for a cell index. */
  moveToIndex(index: number): void {
    this.moveTo(index % this.cols, Math.floor(index / this.cols));
  }

  /**
   * Advances the held directions by `dtMs` and moves the cursor. Returns a step for each time it
   * moved or came into view, in order; a step into the edge gives none.
   */
  update(dtMs: number, justPressed: (dir: Dir) => boolean, isDown: (dir: Dir) => boolean): GridCursorStep[] {
    const steps: GridCursorStep[] = [];
    for (const dir of this.repeat.update(dtMs, justPressed, isDown)) {
      const step = this.step(dir);
      if (step) steps.push(step);
    }
    return steps;
  }

  /** One step in a direction: null when the edge stops it. */
  step(dir: Dir): GridCursorStep | null {
    if (!this.visible) {
      this.visible = true;
      return { moved: false, col: this.c, row: this.r, index: this.index };
    }
    const [dc, dr] = DIR_STEP[dir];
    const col = Math.max(0, Math.min(this.cols - 1, this.c + dc));
    const row = Math.max(0, Math.min(this.rows - 1, this.r + dr));
    if (col === this.c && row === this.r) return null;
    this.c = col;
    this.r = row;
    return { moved: true, col, row, index: this.index };
  }

  /**
   * An action key or button was pressed. True when it acts on the cursor's cell; false when the
   * cursor was hidden and the press only showed it.
   */
  press(): boolean {
    if (this.visible) return true;
    this.visible = true;
    return false;
  }

  /** A pointer picked a cell: the cursor goes there and hides. */
  pointAt(col: number, row: number): void {
    this.moveTo(col, row);
    this.visible = false;
  }

  /** pointAt for a cell index. */
  pointAtIndex(index: number): void {
    this.moveToIndex(index);
    this.visible = false;
  }

  /** Hides the cursor where it is. */
  hide(): void {
    this.visible = false;
  }

  /** Sets the cell under the mouse (a negative col or row for none). True when it changed. */
  hoverAt(col: number, row: number): boolean {
    const off = col < 0 || row < 0 || col >= this.cols || row >= this.rows;
    const hc = off ? -1 : Math.floor(col);
    const hr = off ? -1 : Math.floor(row);
    if (hc === this.hc && hr === this.hr) return false;
    this.hc = hc;
    this.hr = hr;
    return true;
  }

  /** hoverAt for a cell index, -1 for none. */
  hoverAtIndex(index: number): boolean {
    return index < 0 ? this.hoverAt(-1, -1) : this.hoverAt(index % this.cols, Math.floor(index / this.cols));
  }

  /** Forgets the cell under the mouse. */
  clearHover(): void {
    this.hc = -1;
    this.hr = -1;
  }

  /** For a new run: hides the cursor, drops the hover and forgets any held direction. The cell is kept. */
  reset(): void {
    this.visible = false;
    this.clearHover();
    this.repeat.reset();
  }
}
