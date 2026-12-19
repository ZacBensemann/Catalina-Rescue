import {CONTROL_BINDINGS_EVENT,loadControlBindings} from '../input/ControlBindings';
import './panel-glance.css';

/** A momentary FPV look, independent of stick axes and camera cycling. */
export class PanelGlance {
  private readonly button = document.createElement('button');
  private pointer?: number;
  private key?: string;
  private enabled = false;
  private held = false;

  constructor(container: HTMLElement) {
    const button = this.button;
    button.type = 'button';
    button.id = 'btn-panel-glance';
    button.hidden = true;
    button.textContent = 'Panel';
    button.setAttribute('aria-label', 'Hold to look at the instrument panel');
    button.setAttribute('aria-pressed', 'false');
    container.append(button);

    let shortcut = true;
    const bindingsChanged = () => {
      shortcut = !Object.values(loadControlBindings().keys).includes('End');
      button.title = shortcut ? 'Hold to look at the panel (End)' : 'Hold to look at the panel';
      if (shortcut) button.setAttribute('aria-keyshortcuts', 'End');
      else button.removeAttribute('aria-keyshortcuts');
      this.release();
    };
    bindingsChanged();
    window.addEventListener(CONTROL_BINDINGS_EVENT, bindingsChanged);
    window.addEventListener('keydown', event => {
      if (!this.enabled || event.defaultPrevented || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const activation = event.target === button && (event.code === 'Space' || event.code === 'Enter');
      if (!activation && (!shortcut || event.code !== 'End')) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
          event.target.closest('input,select,textarea,dialog,[role=textbox]'))) return;
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      // Keyboard activation of this button must not also fire the pilot guns.
      if (activation) event.stopPropagation();
      if (!event.repeat && !this.key) {
        this.key = event.code;
        this.sync();
      }
    }, true);
    window.addEventListener('keyup', event => {
      if (this.key !== event.code) return;
      this.key = undefined;
      this.sync();
    }, true);
    button.onblur = () => {
      if (this.key === 'Enter' || this.key === 'Space') {
        this.key = undefined;
        this.sync();
      }
    };
    button.onpointerdown = event => {
      if (!this.enabled || event.button !== 0 || this.pointer !== undefined) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      this.pointer = event.pointerId;
      this.sync();
    };
    button.onpointerup = button.onpointercancel = button.onlostpointercapture = event => {
      if (event.pointerId !== this.pointer) return;
      this.pointer = undefined;
      this.sync();
    };
    button.oncontextmenu = event => event.preventDefault();
    window.addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => this.release());
  }

  private sync() {
    const held = this.key !== undefined || this.pointer !== undefined;
    if (held === this.held) return;
    this.held = held;
    this.button.setAttribute('aria-pressed', String(held));
  }

  private release() {
    if (this.pointer !== undefined && this.button.hasPointerCapture(this.pointer))
      this.button.releasePointerCapture(this.pointer);
    this.pointer = this.key = undefined;
    this.sync();
  }

  update(available: boolean): boolean {
    if (this.enabled !== available) {
      this.enabled = available;
      if (!available) this.release();
      this.button.hidden = !available;
    }
    return this.held;
  }
}
