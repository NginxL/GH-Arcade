import { GAME_EXTRAS, keyNames } from '../../shared/extra-controls';
import { getSettings, onSettingsChange, padButtonLabel, updateSettings } from '../../shared/settings';
import { ownButtonAssignMessage, ownKeyAssignMessage, ownRestoreBlocker } from './binding-decisions';
import { replaceKeepingFocus } from './keep-focus';
import { REBIND_EVENT, waitForPadButton } from './pad-press';
import { bindingRow, keyLabel } from './settings-panel';

type Kind = 'ownKeys' | 'ownButtons';

/**
 * Wires up the "Game controls" section of the settings dialog: the keys and buttons only one game
 * has (games/<slug>/controls.ts), for the game chosen above them. Change and Default work as in the
 * lists for the shared controls, and everything saves immediately.
 */
export function initGameBindings(): void {
  const dialog = document.querySelector<HTMLDialogElement>('#settings')!;
  const select = dialog.querySelector<HTMLSelectElement>('#own-game')!;
  const lists = { ownKeys: dialog.querySelector<HTMLTableSectionElement>('#own-keys')!, ownButtons: dialog.querySelector<HTMLTableSectionElement>('#own-buttons')! };
  const noteEl = dialog.querySelector<HTMLParagraphElement>('#own-note')!;
  let listening: { kind: Kind; name: string } | null = null;

  select.replaceChildren(...GAME_EXTRAS.map(({ slug, game }) => new Option(game, slug)));
  const chosen = () => GAME_EXTRAS.find(({ slug }) => slug === select.value) ?? GAME_EXTRAS[0];

  const note = (text: string) => {
    noteEl.textContent = text;
    noteEl.hidden = text === '';
  };

  /** Saves one control's key or button, or with no value puts it back on its default. */
  const save = (kind: Kind, name: string, value?: object) => {
    const { slug } = chosen();
    const all = getSettings()[kind];
    const own: Record<string, unknown> = { ...all[slug], [name]: value };
    if (!value) delete own[name];
    updateSettings({ [kind]: { ...all, [slug]: own } });
  };

  const row = (kind: Kind, name: string, label: string, written: string, custom: string | undefined) => {
    const tr = bindingRow(
      label,
      custom ?? written,
      custom !== undefined,
      () => startListening(kind, name),
      () => {
        const taken = ownRestoreBlocker(chosen(), name, kind);
        note(taken ? `${taken} is using one of those ${kind === 'ownKeys' ? 'keys' : 'buttons'}. Change it first.` : '');
        if (!taken) save(kind, name);
      },
    );
    if (listening?.kind === kind && listening.name === name) {
      const button = tr.querySelector('.rebind')!;
      button.textContent = kind === 'ownKeys' ? 'Press a key' : 'Press a button';
      button.classList.add('listening');
    }
    return tr;
  };

  const render = () => {
    const { slug, controls } = chosen();
    const { ownKeys, ownButtons } = getSettings();
    const named = Object.entries(controls);
    const rows = {
      ownKeys: named.filter(([, c]) => c.keys).map(([name, c]) => row('ownKeys', name, c.label, keyNames(c.keys ?? []), ownKeys[slug]?.[name]?.label)),
      ownButtons: named.filter(([, c]) => c.buttons).map(([name, c]) => {
        const custom = ownButtons[slug]?.[name];
        return row('ownButtons', name, c.label, (c.buttons ?? []).map(padButtonLabel).join(' / '), custom && padButtonLabel(custom.button));
      }),
    };
    for (const kind of ['ownKeys', 'ownButtons'] as const) {
      replaceKeepingFocus(lists[kind], rows[kind]);
      lists[kind].closest('table')!.hidden = rows[kind].length === 0;
    }
  };

  const stop = () => {
    if (!listening) return;
    listening = null;
    render();
  };

  const startListening = (kind: Kind, name: string) => {
    dialog.dispatchEvent(new Event(REBIND_EVENT));
    const mine = (listening = { kind, name });
    render();
    note(kind === 'ownKeys' || 'getGamepads' in navigator ? '' : 'This browser cannot read gamepads.');
    if (kind === 'ownKeys') return;
    waitForPadButton(
      () => listening === mine && dialog.open,
      (button) => {
        stop();
        const decision = ownButtonAssignMessage(chosen(), name, button);
        if (decision.save) save(kind, name, { button });
        note(decision.note);
      },
    );
  };

  // Capture the next key press for a control waiting for one. Escape cancels, without closing the dialog.
  window.addEventListener(
    'keydown',
    (e) => {
      if (!listening || !dialog.open || (listening.kind === 'ownButtons' && e.key !== 'Escape')) return;
      e.preventDefault();
      e.stopPropagation();
      const { name } = listening;
      stop();
      if (e.key === 'Escape') return;
      const binding = { code: e.keyCode, label: keyLabel(e) };
      const decision = ownKeyAssignMessage(chosen(), name, binding, e.key);
      if (decision.save) save('ownKeys', name, binding);
      note(decision.note);
    },
    true,
  );

  select.addEventListener('change', () => {
    listening = null;
    note('');
    render();
  });
  dialog.querySelector('#reset-own')!.addEventListener('click', () => {
    listening = null;
    note('');
    const { slug } = chosen();
    const { ownKeys, ownButtons } = getSettings();
    updateSettings({ ownKeys: { ...ownKeys, [slug]: {} }, ownButtons: { ...ownButtons, [slug]: {} } });
  });
  dialog.addEventListener(REBIND_EVENT, stop);
  dialog.addEventListener('close', () => {
    stop();
    note('');
  });

  onSettingsChange(render);
  render();
}
