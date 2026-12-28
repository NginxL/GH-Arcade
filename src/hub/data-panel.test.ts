import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImportResult } from '../../shared/backup';

const backup = vi.hoisted(() => ({
  importBackup: vi.fn<(raw: unknown) => ImportResult>(),
  mergeBackup: vi.fn<(raw: unknown) => ImportResult>(),
  exportBackup: vi.fn(),
}));
const confirm = vi.hoisted(() => ({ askToConfirm: vi.fn<(question: string, action: string) => Promise<boolean>>() }));
const achievements = vi.hoisted(() => ({ resetBestScores: vi.fn() }));

vi.mock('../../shared/backup', () => backup);
vi.mock('./confirm', () => confirm);
vi.mock('../../shared/achievements', () => achievements);
vi.mock('../../shared/storage', () => ({ persistenceState: () => Promise.resolve('unknown') }));

import { initDataPanel, MAX_BACKUP_BYTES, type RestoreDeps, restoreFile, restoreText } from './data-panel';

const OK: ImportResult = { ok: true, keys: 3 };

/** A chosen file holding `text`; `size` can be set apart from it to stand in for a huge file. */
function fileOf(text: string, size = text.length) {
  return { size, text: vi.fn(() => Promise.resolve(text)) };
}

/** Stand-ins for the dialog and the saved data, with the answers a test wants. */
function deps(confirmed = true, result: ImportResult = OK) {
  return {
    confirm: vi.fn<RestoreDeps['confirm']>(() => Promise.resolve(confirmed)),
    importBackup: vi.fn<RestoreDeps['importBackup']>(() => result),
    mergeBackup: vi.fn<RestoreDeps['mergeBackup']>(() => result),
  };
}

describe('restoreFile', () => {
  it('replaces saved data with the parsed backup once the player agrees', async () => {
    const d = deps();
    expect(await restoreFile(fileOf('{"app":"gh-arcade"}'), false, d)).toEqual({ kind: 'restored' });
    expect(d.confirm).toHaveBeenCalledTimes(1);
    expect(d.confirm.mock.calls[0][0]).toMatch(/^Replace /);
    expect(d.confirm.mock.calls[0][1]).toBe('Replace');
    expect(d.importBackup).toHaveBeenCalledExactlyOnceWith({ app: 'gh-arcade' });
    expect(d.mergeBackup).not.toHaveBeenCalled();
  });

  it('merges, and never replaces, when asked to merge', async () => {
    const d = deps();
    expect(await restoreFile(fileOf('{"app":"gh-arcade"}'), true, d)).toEqual({ kind: 'restored' });
    expect(d.confirm.mock.calls[0][0]).toMatch(/^Add /);
    expect(d.confirm.mock.calls[0][0]).toContain('Nothing here is removed');
    expect(d.confirm.mock.calls[0][1]).toBe('Merge');
    expect(d.mergeBackup).toHaveBeenCalledExactlyOnceWith({ app: 'gh-arcade' });
    expect(d.importBackup).not.toHaveBeenCalled();
  });

  it('says a file that is not JSON could not be read, without asking or writing', async () => {
    for (const merging of [false, true]) {
      const d = deps();
      expect(await restoreFile(fileOf('not a backup {'), merging, d)).toEqual({
        kind: 'failed',
        message: 'That file could not be read as a backup. Nothing was changed.',
      });
      expect(d.confirm).not.toHaveBeenCalled();
      expect(d.importBackup).not.toHaveBeenCalled();
      expect(d.mergeBackup).not.toHaveBeenCalled();
    }
  });

  it('says so when the file cannot be read at all', async () => {
    const d = deps();
    const file = { size: 10, text: () => Promise.reject(new Error('gone')) };
    expect(await restoreFile(file, false, d)).toEqual({ kind: 'failed', message: 'That file could not be read as a backup. Nothing was changed.' });
    expect(d.importBackup).not.toHaveBeenCalled();
  });

  it('refuses a file over the size limit without reading it', async () => {
    const d = deps();
    const big = fileOf('{}', MAX_BACKUP_BYTES + 1);
    expect(await restoreFile(big, false, d)).toEqual({ kind: 'failed', message: 'That file is too big to be a GH Arcade backup. Nothing was changed.' });
    expect(big.text).not.toHaveBeenCalled();
    expect(d.confirm).not.toHaveBeenCalled();
    expect(d.importBackup).not.toHaveBeenCalled();
    // A file of exactly the limit is still read.
    expect(await restoreFile(fileOf('{}', MAX_BACKUP_BYTES), false, d)).toEqual({ kind: 'restored' });
  });

  it('writes nothing when the player says no', async () => {
    for (const merging of [false, true]) {
      const d = deps(false);
      expect(await restoreFile(fileOf('{}'), merging, d)).toEqual({ kind: 'declined' });
      expect(d.confirm).toHaveBeenCalledTimes(1);
      expect(d.importBackup).not.toHaveBeenCalled();
      expect(d.mergeBackup).not.toHaveBeenCalled();
    }
  });

  it('adds "Nothing was changed." to a refusal that left saved data alone', async () => {
    const refused: ImportResult = { ok: false, reason: 'This is not a GH Arcade backup.' };
    expect(await restoreFile(fileOf('{}'), false, deps(true, refused))).toEqual({ kind: 'failed', message: 'This is not a GH Arcade backup. Nothing was changed.' });
    expect(await restoreFile(fileOf('{}'), true, deps(true, refused))).toEqual({ kind: 'failed', message: 'This is not a GH Arcade backup. Nothing was changed.' });
  });

  it('does not claim nothing changed when the writes could not be undone', async () => {
    const half: ImportResult = { ok: false, reason: 'Saving stopped part way.', changed: true };
    expect(await restoreFile(fileOf('{}'), false, deps(true, half))).toEqual({ kind: 'failed', message: 'Saving stopped part way.' });
  });
});

describe('restoreText', () => {
  it('replaces saved data with parsed pasted text once the player agrees', async () => {
    const d = deps();
    expect(await restoreText('{"app":"gh-arcade"}', false, d)).toEqual({ kind: 'restored' });
    expect(d.confirm.mock.calls[0][0]).toMatch(/^Replace /);
    expect(d.confirm.mock.calls[0][1]).toBe('Replace');
    expect(d.importBackup).toHaveBeenCalledExactlyOnceWith({ app: 'gh-arcade' });
    expect(d.mergeBackup).not.toHaveBeenCalled();
  });

  it('merges pasted text when asked to merge', async () => {
    const d = deps();
    expect(await restoreText('{"app":"gh-arcade"}', true, d)).toEqual({ kind: 'restored' });
    expect(d.confirm.mock.calls[0][0]).toMatch(/^Add /);
    expect(d.confirm.mock.calls[0][1]).toBe('Merge');
    expect(d.mergeBackup).toHaveBeenCalledExactlyOnceWith({ app: 'gh-arcade' });
    expect(d.importBackup).not.toHaveBeenCalled();
  });

  it('rejects empty or non-JSON pasted text with the message a file gets, saying text', async () => {
    for (const text of ['', 'not a backup {']) {
      const d = deps();
      expect(await restoreText(text, false, d)).toEqual({
        kind: 'failed',
        message: 'That text could not be read as a backup. Nothing was changed.',
      });
      expect(d.confirm).not.toHaveBeenCalled();
      expect(d.importBackup).not.toHaveBeenCalled();
    }
  });

  it('checks pasted text against MAX_BACKUP_BYTES in UTF-8 bytes', async () => {
    const d = deps();
    // 2 bytes per character in UTF-8: fewer characters than the limit, but over the limit in bytes.
    const multiByte = '\u00e9'.repeat(MAX_BACKUP_BYTES / 2 + 1);
    expect(await restoreText(multiByte, false, d)).toEqual({
      kind: 'failed',
      message: 'That text is too big to be a GH Arcade backup. Nothing was changed.',
    });
    expect(d.confirm).not.toHaveBeenCalled();
    expect(d.importBackup).not.toHaveBeenCalled();
    // Text of exactly the limit is still accepted.
    expect(await restoreText(' '.repeat(MAX_BACKUP_BYTES - 2) + '{}', false, d)).toEqual({ kind: 'restored' });
  });

  it('passes through shape refusals with the message a file gets, saying text', async () => {
    const refused: ImportResult = { ok: false, reason: 'This is not a GH Arcade backup.' };
    expect(await restoreText('{}', false, deps(true, refused))).toEqual({
      kind: 'failed',
      message: 'This is not a GH Arcade backup. Nothing was changed.',
    });
    expect(await restoreText('{}', true, deps(true, refused))).toEqual({
      kind: 'failed',
      message: 'This is not a GH Arcade backup. Nothing was changed.',
    });
  });
});

/** Just enough of an element for the data panel: text, a hidden flag, listeners, focus, selection, and a click that fires them. */
class FakeElement {
  textContent = '';
  hidden = true;
  readOnly = false;
  selected = false;
  value = 'C:\\fakepath\\backup.json';
  files: { size: number; text: () => Promise<string> }[] = [];
  clicks = 0;
  private readonly listeners = new Map<string, (() => unknown)[]>();

  constructor(private readonly onFocus?: (el: FakeElement) => void) {}

  addEventListener(type: string, fn: () => unknown): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }

  /** Runs the listeners for `type` and waits for any that are async. */
  async fire(type: string): Promise<void> {
    await Promise.all((this.listeners.get(type) ?? []).map((fn) => fn()));
  }

  click(): void {
    this.clicks++;
    void this.fire('click');
  }

  focus(): void {
    this.onFocus?.(this);
  }

  select(): void {
    this.selected = true;
  }
}

/** Puts a page holding the "Your data" section in place of the real one, and returns its parts. */
function installPage() {
  const ids = [
    '#data-note',
    '#import-file',
    '#data-protection',
    '#export-data',
    '#copy-data',
    '#paste-data',
    '#backup-box',
    '#backup-text',
    '#backup-replace',
    '#backup-merge',
    '#backup-close',
    '#import-data',
    '#merge-data',
    '#reset-scores',
  ];
  const state: { focused: FakeElement | null } = { focused: null };
  const parts = new Map(ids.map((id) => [id, new FakeElement((el) => void (state.focused = el))]));
  const section = { querySelector: (selector: string) => parts.get(selector) ?? null };
  const reload = vi.fn();
  vi.stubGlobal('document', { querySelector: (selector: string) => (selector === '#your-data' ? section : null) });
  vi.stubGlobal('window', { location: { reload } });
  const part = (id: string) => parts.get(id)!;
  return {
    note: part('#data-note'),
    input: part('#import-file'),
    restore: part('#import-data'),
    merge: part('#merge-data'),
    copy: part('#copy-data'),
    paste: part('#paste-data'),
    box: part('#backup-box'),
    field: part('#backup-text'),
    backupReplace: part('#backup-replace'),
    backupMerge: part('#backup-merge'),
    backupClose: part('#backup-close'),
    focused: () => state.focused,
    reload,
  };
}

describe('initDataPanel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  /** Presses a button, then picks a file holding `text` in the file picker it opened. */
  async function choose(page: ReturnType<typeof installPage>, button: FakeElement, text: string) {
    button.click();
    page.input.files = [fileOf(text)];
    await page.input.fire('change');
  }

  it('opens the one file picker from both buttons', () => {
    const page = installPage();
    initDataPanel();
    page.restore.click();
    page.merge.click();
    expect(page.input.clicks).toBe(2);
  });

  it('replaces from the Restore button and reloads the page', async () => {
    const page = installPage();
    confirm.askToConfirm.mockResolvedValue(true);
    backup.importBackup.mockReturnValue(OK);
    initDataPanel();
    await choose(page, page.restore, '{"version":1}');
    expect(confirm.askToConfirm.mock.calls[0][1]).toBe('Replace');
    expect(backup.importBackup).toHaveBeenCalledExactlyOnceWith({ version: 1 });
    expect(backup.mergeBackup).not.toHaveBeenCalled();
    expect(page.reload).toHaveBeenCalledTimes(1);
    // Cleared, so choosing the same file again still fires a change event.
    expect(page.input.value).toBe('');
  });

  it('merges from the Merge button, and goes back to replacing when Restore is pressed next', async () => {
    const page = installPage();
    confirm.askToConfirm.mockResolvedValue(true);
    backup.importBackup.mockReturnValue(OK);
    backup.mergeBackup.mockReturnValue(OK);
    initDataPanel();
    await choose(page, page.merge, '{"version":1}');
    expect(confirm.askToConfirm.mock.calls[0][1]).toBe('Merge');
    expect(backup.mergeBackup).toHaveBeenCalledExactlyOnceWith({ version: 1 });
    expect(backup.importBackup).not.toHaveBeenCalled();

    await choose(page, page.restore, '{"version":2}');
    expect(backup.importBackup).toHaveBeenCalledExactlyOnceWith({ version: 2 });
    expect(backup.mergeBackup).toHaveBeenCalledTimes(1);
  });

  it('shows why a restore failed and does not reload', async () => {
    const page = installPage();
    confirm.askToConfirm.mockResolvedValue(true);
    backup.importBackup.mockReturnValue({ ok: false, reason: 'This is not a GH Arcade backup.' });
    initDataPanel();
    await choose(page, page.restore, '{}');
    expect(page.note.textContent).toBe('This is not a GH Arcade backup. Nothing was changed.');
    expect(page.note.hidden).toBe(false);
    expect(page.reload).not.toHaveBeenCalled();

    await choose(page, page.restore, 'not json');
    expect(page.note.textContent).toBe('That file could not be read as a backup. Nothing was changed.');
    expect(page.reload).not.toHaveBeenCalled();
  });

  it('changes nothing when the player cancels, or closes the file picker without a file', async () => {
    const page = installPage();
    confirm.askToConfirm.mockResolvedValue(false);
    initDataPanel();
    await choose(page, page.merge, '{}');
    page.restore.click();
    page.input.files = [];
    await page.input.fire('change');
    expect(confirm.askToConfirm).toHaveBeenCalledTimes(1);
    expect(backup.importBackup).not.toHaveBeenCalled();
    expect(backup.mergeBackup).not.toHaveBeenCalled();
    expect(page.reload).not.toHaveBeenCalled();
    expect(page.note.hidden).toBe(true);
  });

  it('copies the backup JSON to the clipboard and hides the text box', async () => {
    const exported = { app: 'gh-arcade', version: 1, exportedAt: '2026-12-27T00:00:00.000Z', data: { 'snake:highscore': 50 } };
    const writeText = vi.fn(() => Promise.resolve());
    backup.exportBackup.mockReturnValue(exported);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const page = installPage();
    initDataPanel();
    page.paste.click();
    page.field.value = 'old';
    await page.copy.fire('click');
    expect(writeText).toHaveBeenCalledExactlyOnceWith(JSON.stringify(exported, null, 2));
    expect(page.box.hidden).toBe(true);
    expect(page.field.value).toBe('');
    expect(page.note.textContent).toBe('Backup copied. Paste it on another device or keep it somewhere safe.');
    expect(page.note.hidden).toBe(false);
  });

  it('falls back to selectable read-only text when the clipboard is missing or refuses', async () => {
    const exported = { app: 'gh-arcade', version: 1, exportedAt: '2026-12-27T00:00:00.000Z', data: { 'snake:highscore': 50 } };
    const text = JSON.stringify(exported, null, 2);
    for (const nav of [undefined, {}, { clipboard: { writeText: () => Promise.reject(new Error('denied')) } }]) {
      backup.exportBackup.mockReturnValue(exported);
      vi.stubGlobal('navigator', nav);
      const page = installPage();
      initDataPanel();
      await page.copy.fire('click');
      expect(page.box.hidden).toBe(false);
      expect(page.field.readOnly).toBe(true);
      expect(page.field.value).toBe(text);
      expect(page.field.selected).toBe(true);
      expect(page.focused()).toBe(page.field);
      expect(page.backupReplace.hidden).toBe(true);
      expect(page.backupMerge.hidden).toBe(true);
      expect(page.note.textContent).toBe("Couldn't copy. The text is selected: press Ctrl+C (Cmd+C on a Mac).");
      expect(page.note.hidden).toBe(false);
    }
  });

  it('opens an editable empty box from Paste backup, replaces or merges it, and reloads', async () => {
    const page = installPage();
    confirm.askToConfirm.mockResolvedValue(true);
    backup.importBackup.mockReturnValue(OK);
    backup.mergeBackup.mockReturnValue(OK);
    initDataPanel();

    page.paste.click();
    expect(page.box.hidden).toBe(false);
    expect(page.field.readOnly).toBe(false);
    expect(page.field.value).toBe('');
    expect(page.backupReplace.hidden).toBe(false);
    expect(page.backupMerge.hidden).toBe(false);
    expect(page.focused()).toBe(page.field);

    page.field.value = '{"version":1}';
    await page.backupReplace.fire('click');
    expect(confirm.askToConfirm.mock.calls[0][1]).toBe('Replace');
    expect(backup.importBackup).toHaveBeenCalledExactlyOnceWith({ version: 1 });
    expect(backup.mergeBackup).not.toHaveBeenCalled();
    expect(page.reload).toHaveBeenCalledTimes(1);

    page.field.value = '{"version":2}';
    await page.backupMerge.fire('click');
    expect(confirm.askToConfirm.mock.calls[1][1]).toBe('Merge');
    expect(backup.mergeBackup).toHaveBeenCalledExactlyOnceWith({ version: 2 });
    expect(page.reload).toHaveBeenCalledTimes(2);
  });

  it('shows the same size, JSON and shape errors for pasted text without reloading', async () => {
    const page = installPage();
    confirm.askToConfirm.mockResolvedValue(true);
    backup.importBackup.mockReturnValue({ ok: false, reason: 'This is not a GH Arcade backup.' });
    initDataPanel();
    page.paste.click();

    page.field.value = 'a'.repeat(MAX_BACKUP_BYTES + 1);
    await page.backupReplace.fire('click');
    expect(page.note.textContent).toBe('That text is too big to be a GH Arcade backup. Nothing was changed.');
    expect(confirm.askToConfirm).not.toHaveBeenCalled();
    expect(backup.importBackup).not.toHaveBeenCalled();

    page.field.value = 'not json';
    await page.backupReplace.fire('click');
    expect(page.note.textContent).toBe('That text could not be read as a backup. Nothing was changed.');
    expect(confirm.askToConfirm).not.toHaveBeenCalled();

    page.field.value = '{}';
    await page.backupReplace.fire('click');
    expect(page.note.textContent).toBe('This is not a GH Arcade backup. Nothing was changed.');
    expect(page.reload).not.toHaveBeenCalled();
  });

  it('clears and hides the box on Close and gives focus back to the opener', async () => {
    const exported = { app: 'gh-arcade', version: 1, exportedAt: '2026-12-27T00:00:00.000Z', data: {} };
    backup.exportBackup.mockReturnValue(exported);
    vi.stubGlobal('navigator', {});
    const page = installPage();
    initDataPanel();
    await page.copy.fire('click');
    page.backupClose.click();
    expect(page.box.hidden).toBe(true);
    expect(page.field.value).toBe('');
    expect(page.note.hidden).toBe(true);
    expect(page.focused()).toBe(page.copy);
  });
});
