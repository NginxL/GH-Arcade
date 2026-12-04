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

import { initDataPanel, MAX_BACKUP_BYTES, type RestoreDeps, restoreFile } from './data-panel';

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

/** Just enough of an element for the data panel: text, a hidden flag, listeners, and a click that fires them. */
class FakeElement {
  textContent = '';
  hidden = true;
  value = 'C:\\fakepath\\backup.json';
  files: { size: number; text: () => Promise<string> }[] = [];
  clicks = 0;
  private readonly listeners = new Map<string, (() => unknown)[]>();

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
}

/** Puts a page holding the "Your data" section in place of the real one, and returns its parts. */
function installPage() {
  const ids = ['#data-note', '#import-file', '#data-protection', '#export-data', '#import-data', '#merge-data', '#reset-scores'];
  const parts = new Map(ids.map((id) => [id, new FakeElement()]));
  const section = { querySelector: (selector: string) => parts.get(selector) ?? null };
  const reload = vi.fn();
  vi.stubGlobal('document', { querySelector: (selector: string) => (selector === '#your-data' ? section : null) });
  vi.stubGlobal('window', { location: { reload } });
  const part = (id: string) => parts.get(id)!;
  return { note: part('#data-note'), input: part('#import-file'), restore: part('#import-data'), merge: part('#merge-data'), reload };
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
});
