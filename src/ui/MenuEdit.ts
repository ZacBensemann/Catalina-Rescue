type Field = HTMLSelectElement | HTMLInputElement;
type Action = 'left' | 'right' | 'up' | 'down' | 'accept' | 'back';

function editable(el: HTMLElement): el is Field {
  if (el.matches(':disabled') || el.closest('[hidden],[inert]')) return false;
  if (el instanceof HTMLSelectElement) return !el.multiple;
  return el instanceof HTMLInputElement && !el.readOnly && (el.type === 'range' || el.type === 'number');
}

// Lobby sliders can synchronously rebuild the entire panel inside their input handler.
function notify(field: Field, type: 'input' | 'change'): Field | null {
  const focused = field.ownerDocument.activeElement === field;
  field.dispatchEvent(new Event(type, {bubbles:true}));
  if (field.isConnected) return field;
  const replacement = field.id && field.ownerDocument.getElementById(field.id);
  if (!replacement || !editable(replacement) || replacement.type !== field.type) return null;
  if (focused) replacement.focus({preventScroll:true});
  return replacement;
}

export class MenuEdit {
  active: Field | null = null;
  private original = '';
  private index = -1;

  begin(el: HTMLElement): boolean {
    if (!editable(el)) return false;
    if (this.active === el) return true;
    this.reset();
    this.active = el;
    this.original = el.value;
    this.index = el instanceof HTMLSelectElement ? el.selectedIndex : -1;
    return true;
  }

  reset(): void {
    this.active = null;
  }

  handle(action: Action): void {
    const field = this.active;
    if (!field) return;
    if (!field.isConnected || !editable(field)) return this.reset();
    const select = field instanceof HTMLSelectElement;
    if (action === 'back' || action === 'accept') {
      this.reset();
      if (select ? field.selectedIndex === this.index : field.value === this.original) return;
      if (action === 'back') {
        if (select) field.selectedIndex = this.index;
        else {
          field.value = this.original;
          notify(field,'input');
        }
      } else {
        // Presets and room choices have side effects. Only publish them on confirmation.
        const current = select ? notify(field,'input') : field;
        if (current) notify(current,'change');
      }
      return;
    }
    if (select) {
      const step = action === 'up' || action === 'left' ? -1 : 1;
      const options = field.options;
      for (let i=field.selectedIndex+step; i>=0 && i<options.length; i+=step) {
        const option = options[i];
        if (option.matches(':disabled') || option.closest('[hidden]') || option.style.display === 'none') continue;
        field.selectedIndex = i;
        break;
      }
      return;
    }
    const previous = field.value;
    const direction = action === 'right' || action === 'up' ? 1 : -1;
    if (field.step === 'any') {
      const min = field.min === '' ? -Infinity : Number(field.min);
      const max = field.max === '' ? Infinity : Number(field.max);
      field.valueAsNumber = Math.max(min,Math.min(max,Number(previous)+direction));
    } else if (field.dataset?.padStep) {
      field.valueAsNumber=Number(previous)+direction*Number(field.dataset.padStep);
    } else if (direction > 0) field.stepUp();
    else field.stepDown();
    if (field.value !== previous) this.active = notify(field,'input');
  }
}
