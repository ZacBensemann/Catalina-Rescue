import {
  CONTROL_BINDINGS_EVENT, formatKeyCode, getEffectiveKey, loadControlBindings, type KeyAction,
} from '../input/ControlBindings.ts';

// The lobby polls the controller inventory even when no pad is attached.
let hints = '';
if (typeof window !== 'undefined') {
  window.addEventListener(CONTROL_BINDINGS_EVENT, () => { hints = ''; });
}

export function keyboardHints(): string {
  if (hints) return hints;
  const bindings = loadControlBindings();
  function key(action: KeyAction) {
    const code = getEffectiveKey(bindings, action);
    const label = typeof code === 'string' ? formatKeyCode(code) : 'Unbound';
    const safe = label.replace(/^L-(Shift|Ctrl)$/, '$1')
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return `<kbd>${safe}</kbd>`;
  }
  function hint(name: string, ...keys: KeyAction[]) {
    return `<span class="key-hint">${keys.map(key).join(' ')} ${name}</span>`;
  }
  hints = [
    [hint('Pitch', 'pitchDown', 'pitchUp'), hint('Bank', 'rollLeft', 'rollRight'), hint('Rudder', 'yawLeft', 'yawRight')],
    [hint('Power', 'throttleUp', 'throttleDown'), hint('Assist', 'assist'), hint('Camera', 'camera'), hint('Pause', 'pause')],
  ].map(row => `<span class="key-row">${row.join(' ')}</span>`).join('<br>');
  return hints;
}
