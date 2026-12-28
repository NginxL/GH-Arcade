import { resetBestScores } from '../../shared/achievements';
import { exportBackup, importBackup, type ImportResult, mergeBackup } from '../../shared/backup';
import { persistenceState } from '../../shared/storage';
import { askToConfirm } from './confirm';

/** The largest file the restore will read: far more than any backup, far less than would stall the page. */
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

/** What a restore needs from outside itself, so a test can stand in for the dialog and the saved data. */
export interface RestoreDeps {
  confirm: (question: string, action: string) => Promise<boolean>;
  importBackup: (raw: unknown) => ImportResult;
  mergeBackup: (raw: unknown) => ImportResult;
}

/** How a restore ended: data was written, the player said no, or it failed with a message to show. */
export type RestoreOutcome = { kind: 'restored' } | { kind: 'declined' } | { kind: 'failed'; message: string };

/**
 * Restores one chosen backup file, or merges it in when `merging` is true: checks its size, reads
 * it, asks the player, then writes. No page code here, so it runs in a test as it does in the hub.
 */
export async function restoreFile(
  file: Pick<File, 'size' | 'text'>,
  merging: boolean,
  deps: RestoreDeps,
  source: 'file' | 'text' = 'file',
): Promise<RestoreOutcome> {
  // A real backup is a few kilobytes. Reading a huge file by mistake would freeze the page while it is parsed.
  if (file.size > MAX_BACKUP_BYTES) return { kind: 'failed', message: `That ${source} is too big to be a GH Arcade backup. Nothing was changed.` };
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return { kind: 'failed', message: `That ${source} could not be read as a backup. Nothing was changed.` };
  }
  const question = merging
    ? 'Add the trophies, stats and best scores in this backup to the ones on this device? Nothing here is removed, and your settings stay as they are.'
    : 'Replace the trophies, stats, best scores and settings on this device with the ones in this backup?';
  if (!(await deps.confirm(question, merging ? 'Merge' : 'Replace'))) return { kind: 'declined' };
  const result = merging ? deps.mergeBackup(parsed) : deps.importBackup(parsed);
  if (!result.ok) return { kind: 'failed', message: result.changed ? result.reason : `${result.reason} Nothing was changed.` };
  return { kind: 'restored' };
}

/** Restores or merges pasted backup text through the same checks as a file. */
export function restoreText(text: string, merging: boolean, deps: RestoreDeps): Promise<RestoreOutcome> {
  return restoreFile({ size: new Blob([text]).size, text: () => Promise.resolve(text) }, merging, deps, 'text');
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.clipboard?.writeText !== 'function') return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Wires up the "Your data" section of the settings dialog: download or copy a backup of everything
 * saved on this device, restore or merge one from a file or pasted text, or clear the best scores.
 */
export function initDataPanel(): void {
  const section = document.querySelector<HTMLElement>('#your-data')!;
  const note = section.querySelector<HTMLParagraphElement>('#data-note')!;
  const fileInput = section.querySelector<HTMLInputElement>('#import-file')!;
  const copyButton = section.querySelector<HTMLButtonElement>('#copy-data')!;
  const pasteButton = section.querySelector<HTMLButtonElement>('#paste-data')!;
  const box = section.querySelector<HTMLElement>('#backup-box')!;
  const field = section.querySelector<HTMLTextAreaElement>('#backup-text')!;
  const replaceButton = section.querySelector<HTMLButtonElement>('#backup-replace')!;
  const mergeButton = section.querySelector<HTMLButtonElement>('#backup-merge')!;
  const closeButton = section.querySelector<HTMLButtonElement>('#backup-close')!;
  const deps: RestoreDeps = { confirm: askToConfirm, importBackup, mergeBackup };

  const say = (text: string) => {
    note.textContent = text;
    note.hidden = text === '';
  };

  const backupJson = () => {
    const backup = exportBackup();
    return { backup, text: JSON.stringify(backup, null, 2) };
  };

  let opener: HTMLElement | null = null;
  const showBox = (mode: 'copy' | 'paste', text = '') => {
    const copy = mode === 'copy';
    field.readOnly = copy;
    field.value = text;
    replaceButton.hidden = copy;
    mergeButton.hidden = copy;
    box.hidden = false;
    field.focus();
    if (copy) field.select();
  };

  const apply = async (outcome: Promise<RestoreOutcome>) => {
    const result = await outcome;
    if (result.kind === 'failed') say(result.message);
    // Settings and trophies keep a copy in memory, so start again from the restored values.
    else if (result.kind === 'restored') window.location.reload();
  };

  // Say whether the browser has agreed to keep saved data (it is asked after the first finished run).
  const protection = section.querySelector<HTMLParagraphElement>('#data-protection')!;
  void persistenceState().then((state) => {
    if (state === 'unknown') return;
    protection.textContent =
      state === 'protected'
        ? 'Saved progress is protected on this device.'
        : 'This browser may clear saved progress when the device is low on space. Download a backup to be safe.';
    protection.hidden = false;
  });

  section.querySelector('#export-data')!.addEventListener('click', () => {
    const { backup, text } = backupJson();
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `gh-arcade-backup-${backup.exportedAt.slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    say('Backup downloaded. Keep the file somewhere safe.');
  });

  copyButton.addEventListener('click', async () => {
    opener = copyButton;
    const { text } = backupJson();
    if (await copyText(text)) {
      field.value = '';
      box.hidden = true;
      say('Backup copied. Paste it on another device or keep it somewhere safe.');
      return;
    }
    showBox('copy', text);
    say("Couldn't copy. The text is selected: press Ctrl+C (Cmd+C on a Mac).");
  });

  pasteButton.addEventListener('click', () => {
    opener = pasteButton;
    showBox('paste');
    say('Paste a backup into the box, then choose Replace or Merge.');
  });

  replaceButton.addEventListener('click', async () => {
    await apply(restoreText(field.value, false, deps));
  });
  mergeButton.addEventListener('click', async () => {
    await apply(restoreText(field.value, true, deps));
  });
  closeButton.addEventListener('click', () => {
    field.value = '';
    box.hidden = true;
    say('');
    opener?.focus();
  });

  // Both buttons open the same file picker; this remembers which one asked.
  let merging = false;
  const choose = (merge: boolean) => {
    merging = merge;
    fileInput.click();
  };
  section.querySelector('#import-data')!.addEventListener('click', () => choose(false));
  section.querySelector('#merge-data')!.addEventListener('click', () => choose(true));
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    // Clear the input so choosing the same file again still fires a change event.
    fileInput.value = '';
    if (!file) return;
    await apply(restoreFile(file, merging, deps));
  });

  section.querySelector('#reset-scores')!.addEventListener('click', async () => {
    if (!(await askToConfirm('Reset the best score for every game on this device? Trophies and stats are kept.', 'Reset'))) return;
    resetBestScores();
    window.location.reload();
  });
}
