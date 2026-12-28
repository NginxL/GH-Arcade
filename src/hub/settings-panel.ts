import { isTouchDevice } from '../../shared/device';
import { cssColor, PALETTES } from '../../shared/palette';
import {
  ACTION_NAMES,
  DEFAULT_KEY_LABELS,
  DEFAULT_SEAT_KEY_LABELS,
  getSettings,
  keyRestoreBlocker,
  type KeyBinding,
  onSettingsChange,
  REBINDABLE,
  type RebindableAction,
  resetSettings,
  type Seat,
  SEAT_ACTIONS,
  type SeatAction,
  seatKeyRestoreBlocker,
  SEATS,
  type Settings,
  toGameSpeed,
  updateSettings,
} from '../../shared/settings';

import { keyAssignMessage, seatKeyAssignMessage, seatUseName } from './binding-decisions';
import { replaceKeepingFocus } from './keep-focus';
import { REBIND_EVENT } from './pad-press';

/** Friendly label for a pressed key: "Space", arrows as symbols, letters uppercase. */
export function keyLabel(e: KeyboardEvent): string {
  const arrows: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
  if (arrows[e.key]) return arrows[e.key];
  if (e.key === ' ') return 'Space';
  if (e.key.length === 1) return e.key.toUpperCase();
  return e.key;
}

/** One row of a bindings table: the action, its key, Change, and Default once it has a custom key. */
export function bindingRow(name: string, label: string, custom: boolean, onChange: (button: HTMLButtonElement) => void, onDefault: () => void): HTMLTableRowElement {
  const row = document.createElement('tr');
  row.dataset.key = name;
  row.innerHTML = `<th scope="row">${name}</th><td><kbd class="${custom ? 'custom' : ''}"></kbd></td><td><button type="button" class="rebind">Change</button>${custom ? ' <button type="button" class="rebind default">Default</button>' : ''}</td>`;
  row.querySelector('kbd')!.textContent = label;
  const button = row.querySelector<HTMLButtonElement>('.rebind')!;
  button.addEventListener('click', () => onChange(button));
  row.querySelector<HTMLButtonElement>('.default')?.addEventListener('click', onDefault);
  return row;
}

/** Wires up the settings dialog in index.html. Everything saves immediately; games pick changes up on their next load. */
export function initSettingsPanel(): void {
  const dialog = document.querySelector<HTMLDialogElement>('#settings')!;
  const open = document.querySelector<HTMLButtonElement>('#open-settings')!;
  const volume = dialog.querySelector<HTMLInputElement>('#volume')!;
  const volumeValue = dialog.querySelector<HTMLOutputElement>('#volume-value')!;
  const muted = dialog.querySelector<HTMLInputElement>('#muted')!;
  const padRumble = dialog.querySelector<HTMLInputElement>('#pad-rumble')!;
  const motion = dialog.querySelector<HTMLInputElement>('#reduced-motion')!;
  const colorblind = dialog.querySelector<HTMLInputElement>('#colorblind')!;
  const swatches = dialog.querySelector<HTMLDivElement>('#swatches')!;
  const gameSpeed = dialog.querySelector<HTMLSelectElement>('#game-speed')!;
  const bindingList = dialog.querySelector<HTMLTableSectionElement>('#bindings')!;
  const touchSection = dialog.querySelector<HTMLElement>('#touch-settings')!;
  const touchScale = dialog.querySelector<HTMLInputElement>('#touch-scale')!;
  const touchScaleValue = dialog.querySelector<HTMLOutputElement>('#touch-scale-value')!;
  const touchMirrored = dialog.querySelector<HTMLInputElement>('#touch-mirrored')!;
  const touchHaptics = dialog.querySelector<HTMLInputElement>('#touch-haptics')!;
  // Only worth showing where there is a touch screen to use them on.
  touchSection.hidden = !isTouchDevice();
  const bindingNote = dialog.querySelector<HTMLParagraphElement>('#binding-note')!;
  const seatLists = { 1: dialog.querySelector<HTMLTableSectionElement>('#seat-bindings-1')!, 2: dialog.querySelector<HTMLTableSectionElement>('#seat-bindings-2')! };
  const seatNote = dialog.querySelector<HTMLParagraphElement>('#seat-binding-note')!;
  /** The action waiting for a key: a solo action, or (with a seat) one player's key in two-player modes. */
  let listening: { action: RebindableAction; seat?: Seat; button: HTMLButtonElement } | null = null;

  const render = () => {
    const s = getSettings();
    volume.value = String(Math.round(s.volume * 100));
    volumeValue.value = `${volume.value}%`;
    muted.checked = s.muted;
    padRumble.checked = s.rumble;
    motion.checked = s.reducedMotion;
    colorblind.checked = s.palette === 'colorblind';
    gameSpeed.value = String(Math.round(s.gameSpeed * 100));
    touchScale.value = String(Math.round(s.touch.scale * 100));
    touchScaleValue.value = `${touchScale.value}%`;
    touchMirrored.checked = s.touch.mirrored;
    touchHaptics.checked = s.touch.haptics;
    swatches.replaceChildren(
      ...Object.values(PALETTES[s.palette]).map((c) => {
        const chip = document.createElement('span');
        chip.style.background = cssColor(c);
        return chip;
      }),
    );
    document.documentElement.classList.toggle('reduced-motion', s.reducedMotion);
    replaceKeepingFocus(
      bindingList,
      REBINDABLE.map((action) => {
        const custom = s.bindings[action];
        return bindingRow(
          ACTION_NAMES[action],
          custom ? custom.label : DEFAULT_KEY_LABELS[action],
          custom !== undefined,
          (button) => startListening(action, button),
          () => restoreDefault(action),
        );
      }),
    );
    for (const seat of SEATS) {
      replaceKeepingFocus(
        seatLists[seat],
        SEAT_ACTIONS.map((action) => {
          const custom = s.seatBindings[seat]?.[action];
          return bindingRow(
            ACTION_NAMES[action],
            custom ? custom.label : DEFAULT_SEAT_KEY_LABELS[seat][action],
            custom !== undefined,
            (button) => startListening(action, button, seat),
            () => restoreSeatDefault(seat, action),
          );
        }),
      );
    }
  };

  const setNote = (el: HTMLParagraphElement, text: string) => {
    el.textContent = text;
    el.hidden = text === '';
  };
  const note = (text: string) => setNote(bindingNote, text);
  const noteSeat = (text: string) => setNote(seatNote, text);

  /** Puts one action back on its default keys, unless another action has since been given one of them. */
  const restoreDefault = (action: RebindableAction) => {
    const bindings = { ...getSettings().bindings };
    delete bindings[action];
    const taken = keyRestoreBlocker(action);
    if (taken) {
      note(`${ACTION_NAMES[taken]} is using one of those keys. Change it first.`);
      return;
    }
    note('');
    updateSettings({ bindings });
  };

  /** Puts one seat's action back on its default key, unless another seat action has since been given it. */
  const restoreSeatDefault = (seat: Seat, action: SeatAction) => {
    const taken = seatKeyRestoreBlocker(seat, action);
    if (taken) {
      noteSeat(`${seatUseName(taken)} is using that key. Change it first.`);
      return;
    }
    const keys = { ...getSettings().seatBindings[seat] };
    delete keys[action];
    noteSeat('');
    updateSettings({ seatBindings: { ...getSettings().seatBindings, [seat]: keys } });
  };

  const startListening = (action: RebindableAction, button: HTMLButtonElement, seat?: Seat) => {
    note('');
    noteSeat('');
    if (listening) {
      listening.button.classList.remove('listening');
      listening.button.textContent = 'Change';
      listening = null;
    }
    dialog.dispatchEvent(new Event(REBIND_EVENT));
    listening = { action, seat, button };
    button.textContent = 'Press a key';
    button.classList.add('listening');
  };

  dialog.addEventListener(REBIND_EVENT, () => {
    if (!listening) return;
    listening = null;
    render();
  });

  // Capture the next key press for the action being rebound. Escape cancels.
  window.addEventListener(
    'keydown',
    (e) => {
      if (!listening || !dialog.open) return;
      e.preventDefault();
      e.stopPropagation();
      const { action, seat } = listening;
      listening = null;
      if (e.key !== 'Escape') {
        const binding: KeyBinding = { code: e.keyCode, label: keyLabel(e) };
        const decision = seat
          ? seatKeyAssignMessage(seat, action as SeatAction, binding, e.key)
          : keyAssignMessage(action, binding, e.key);
        if (decision.save) {
          if (seat) {
            const seatBindings = getSettings().seatBindings;
            updateSettings({ seatBindings: { ...seatBindings, [seat]: { ...seatBindings[seat], [action]: binding } } });
          } else {
            updateSettings({ bindings: { ...getSettings().bindings, [action]: binding } });
          }
        }
        render();
        (seat ? noteSeat : note)(decision.note);
        return;
      }
      render();
    },
    true,
  );

  volume.addEventListener('input', () => updateSettings({ volume: Number(volume.value) / 100 }));
  muted.addEventListener('change', () => updateSettings({ muted: muted.checked }));
  padRumble.addEventListener('change', () => updateSettings({ rumble: padRumble.checked }));
  motion.addEventListener('change', () => updateSettings({ reducedMotion: motion.checked }));
  colorblind.addEventListener('change', () => updateSettings({ palette: colorblind.checked ? 'colorblind' : 'neon' }));
  gameSpeed.addEventListener('change', () => updateSettings({ gameSpeed: toGameSpeed(Number(gameSpeed.value) / 100) }));
  const setTouch = (patch: Partial<Settings['touch']>) => updateSettings({ touch: { ...getSettings().touch, ...patch } });
  touchScale.addEventListener('input', () => setTouch({ scale: Number(touchScale.value) / 100 }));
  touchMirrored.addEventListener('change', () => setTouch({ mirrored: touchMirrored.checked }));
  touchHaptics.addEventListener('change', () => setTouch({ haptics: touchHaptics.checked }));
  dialog.querySelector('#reset-bindings')!.addEventListener('click', () => {
    note('');
    updateSettings({ bindings: {} });
  });
  dialog.querySelector('#reset-seat-bindings')!.addEventListener('click', () => {
    noteSeat('');
    updateSettings({ seatBindings: {} });
  });
  dialog.querySelector('#reset-all')!.addEventListener('click', () => resetSettings());
  dialog.querySelector('#close-settings')!.addEventListener('click', () => dialog.close());
  // Clicking the dimmed backdrop closes the dialog too.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    listening = null;
    note('');
    noteSeat('');
    render();
  });
  open.addEventListener('click', () => {
    render();
    dialog.showModal();
  });

  onSettingsChange(render);
  render();
}
