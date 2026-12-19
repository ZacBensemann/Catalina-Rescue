// The nav is replaced on each lobby render. Keep native Tab, Space and Enter.
export function bindSortieKeys(root: HTMLElement): void {
  const nav = root.querySelector<HTMLElement>('.sorties');
  if (!nav) return;
  if (!nav.hasAttribute('aria-label')) nav.setAttribute('aria-label', 'Flight mode');
  nav.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.isComposing || !(event.target instanceof Element)) return;
    const current = event.target.closest<HTMLButtonElement>('button[data-sortie]');
    if (!current) return;
    const choices = [...nav.querySelectorAll<HTMLButtonElement>(
      'button[data-sortie]:enabled:not([hidden]):not([aria-disabled="true"])'
    )];
    const index = choices.indexOf(current);
    if (index < 0) return;
    let next: number;
    switch (event.key) {
      case 'Home': next = 0; break;
      case 'End': next = choices.length - 1; break;
      case 'ArrowUp': next = index - 1; break;
      case 'ArrowDown': next = index + 1; break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        const rtl = getComputedStyle(nav).direction === 'rtl';
        next = index + ((event.key === 'ArrowRight') !== rtl ? 1 : -1);
        break;
      }
      default: return;
    }
    event.preventDefault();
    event.stopPropagation(); // Keep these arrows out of the window flight controls.
    const target = choices[(next + choices.length) % choices.length];
    target.focus();
    target.click();
  });
}
