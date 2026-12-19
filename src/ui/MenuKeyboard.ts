import './menu-keyboard.css';

type Action = 'left' | 'right' | 'up' | 'down' | 'back' | 'accept';
const digits = [...'123456789','Del','0','Done'];
const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-','Aa','Space','Del','Clear','Done'];

export class MenuKeyboard {
  private input: HTMLInputElement | null = null;
  private overlay = document.createElement('div');
  private preview = document.createElement('div');
  private keys: HTMLButtonElement[] = [];
  private cursor = 0;
  private columns = 7;
  private draft = '';
  private lower = false;

  get active(): boolean { return this.input !== null; }

  begin(input: HTMLInputElement, kind: 'stick' | 'pad' = 'pad'): boolean {
    if (input.type !== 'text' || input.readOnly || input.matches(':disabled') ||
        !input.matches('#link-code,#link-name,#link-callsign,#profile-name')) return false;
    const host = input.closest('dialog[open]');
    if (!host || input.closest('[hidden],[inert]')) return false;
    this.reset();
    this.input = input;
    const code = input.id === 'link-code';
    this.columns = code ? 3 : 7;
    this.draft = input.value;
    this.lower = false;
    const label = code ? 'Room code' : input.id === 'profile-name' ? 'Pilot name' : 'Callsign';
    const panel = document.createElement('div');
    panel.className = 'mk-panel';
    panel.setAttribute('role','group');
    panel.setAttribute('aria-label',label);
    this.overlay.id = 'menu-keyboard';
    this.overlay.classList.toggle('mk-code',code);
    // move() owns focus. Clicking the preview or between keys must not blur the selection.
    this.overlay.onmousedown = event => event.preventDefault();
    this.overlay.onkeydown = event => {
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        this.handle('back');
      }
    };
    const bar = document.createElement('div');
    bar.className = 'mk-bar';
    bar.textContent = label+(kind === 'stick' ? ' · Trigger selects' : ' · A selects');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = kind === 'stick' ? 'Thumb Cancel' : 'B Cancel';
    if (kind === 'stick') cancel.title = 'Button 2 · Cancel';
    cancel.onclick = () => this.handle('back');
    bar.append(cancel);
    this.preview.className = 'mk-preview';
    this.preview.setAttribute('aria-live','polite');
    const grid = document.createElement('div');
    grid.className = 'mk-grid';
    this.keys = (code ? digits : letters).map((key,i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.key = button.textContent = key;
      button.onclick = () => { this.move(i); this.handle('accept'); };
      grid.append(button);
      return button;
    });
    panel.append(bar,this.preview,grid);
    this.overlay.append(panel);
    host.append(this.overlay);
    this.display();
    this.move(0);
    return true;
  }

  private move(index: number): void {
    this.keys[this.cursor]?.classList.remove('mk-selected');
    this.cursor = index;
    const button = this.keys[index];
    button.classList.add('mk-selected');
    button.focus({preventScroll:true});
    button.scrollIntoView({block:'nearest',inline:'nearest'});
  }

  private display(): void {
    this.preview.textContent = this.draft;
    this.preview.scrollLeft = this.preview.scrollWidth;
  }

  handle(action: Action): void {
    const input = this.input;
    if (!input) return;
    if (!input.isConnected || !input.closest('dialog[open]') || input.closest('[hidden],[inert]') ||
        input.readOnly || input.matches(':disabled') || input.type !== 'text') return this.reset();
    const n = this.keys.length, cols = this.columns;
    if (action === 'left' || action === 'right') {
      const col = this.cursor % cols;
      return this.move(this.cursor-col+(col+cols+(action === 'left' ? -1 : 1))%cols);
    }
    if (action === 'up' || action === 'down') {
      return this.move((this.cursor+n+(action === 'up' ? -cols : cols))%n);
    }
    const key = this.keys[this.cursor].dataset.key!;
    if (action === 'back' || key === 'Done') {
      const draft = this.draft;
      this.reset();
      input.focus({preventScroll:true});
      if (action === 'accept' && input.value !== draft) {
        input.value = draft;
        input.dispatchEvent(new Event('input',{bubbles:true}));
        input.dispatchEvent(new Event('change',{bubbles:true}));
      }
      return;
    }
    if (key === 'Aa') {
      this.lower = !this.lower;
      for (const button of this.keys) {
        const value = button.dataset.key!;
        if (value.length === 1) button.textContent = this.lower ? value.toLowerCase() : value;
      }
      return;
    }
    if (key === 'Del') this.draft = [...this.draft].slice(0,-1).join('');
    else if (key === 'Clear') this.draft = '';
    else {
      const next = this.draft+(key === 'Space' ? ' ' : this.lower ? key.toLowerCase() : key);
      if (input.maxLength >= 0 ? next.length > input.maxLength : [...next].length > 24) return;
      this.draft = next;
      if (cols === 3 && next.length === 5) this.move(n-1);
    }
    this.display();
  }

  reset(): void {
    this.overlay.remove();
    this.overlay.replaceChildren();
    this.preview.textContent = this.draft = '';
    this.input = null;
    this.keys = [];
    this.cursor = 0;
  }
}
