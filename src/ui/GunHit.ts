import './gun-hit.css';

/** Confirmed hits are separate from the firing arcs on each sight. */
export class GunHit {
  private readonly label = document.createElement('div');
  private previous?: number;
  private timer?: number;

  constructor(container: HTMLElement, id = 'gun-hit') {
    this.label.id = id;
    this.label.textContent = 'HIT';
    this.label.hidden = true;
    container.append(this.label);
  }

  update(count: number | undefined) {
    if (count !== undefined && (!Number.isSafeInteger(count) || count < 0)) count = undefined;
    const previous = this.previous;
    if (previous === count) return;
    this.previous = count;
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    // A new round or a late join may start with a nonzero score.
    if (count === undefined || previous === undefined || count < previous) {
      this.hide();
      return;
    }
    // Consecutive impacts extend a single pulse instead of flashing on every shot.
    if (this.label.hidden) this.label.hidden = false;
    this.timer = window.setTimeout(this.hide, 400);
  }

  private readonly hide = () => {
    this.timer = undefined;
    if (!this.label.hidden) this.label.hidden = true;
  };
}
