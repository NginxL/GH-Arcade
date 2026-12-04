import { resetBestScores } from '../../shared/achievements';
import { exportBackup, importBackup, mergeBackup } from '../../shared/backup';
import { persistenceState } from '../../shared/storage';
import { askToConfirm } from './confirm';

/** The largest file the restore will read: far more than any backup, far less than would stall the page. */
const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

/**
 * Wires up the "Your data" section of the settings dialog: download a backup of everything saved
 * on this device, restore one (replacing what is here), merge one in, or clear the best scores.
 */
export function initDataPanel(): void {
  const section = document.querySelector<HTMLElement>('#your-data')!;
  const note = section.querySelector<HTMLParagraphElement>('#data-note')!;
  const fileInput = section.querySelector<HTMLInputElement>('#import-file')!;

  const say = (text: string) => {
    note.textContent = text;
    note.hidden = text === '';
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
    const backup = exportBackup();
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `gh-arcade-backup-${backup.exportedAt.slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    say('Backup downloaded. Keep the file somewhere safe.');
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
    // A real backup is a few kilobytes. Reading a huge file by mistake would freeze the page while it is parsed.
    if (file.size > MAX_BACKUP_BYTES) {
      say('That file is too big to be a GH Arcade backup. Nothing was changed.');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      say('That file could not be read as a backup. Nothing was changed.');
      return;
    }
    const question = merging
      ? 'Add the trophies, stats and best scores in this backup to the ones on this device? Nothing here is removed, and your settings stay as they are.'
      : 'Replace the trophies, stats, best scores and settings on this device with the ones in this backup?';
    if (!(await askToConfirm(question, merging ? 'Merge' : 'Replace'))) return;
    const result = merging ? mergeBackup(parsed) : importBackup(parsed);
    if (!result.ok) {
      say(result.changed ? result.reason : `${result.reason} Nothing was changed.`);
      return;
    }
    // Settings and trophies keep a copy in memory, so start again from the restored values.
    window.location.reload();
  });

  section.querySelector('#reset-scores')!.addEventListener('click', async () => {
    if (!(await askToConfirm('Reset the best score for every game on this device? Trophies and stats are kept.', 'Reset'))) return;
    resetBestScores();
    window.location.reload();
  });
}
