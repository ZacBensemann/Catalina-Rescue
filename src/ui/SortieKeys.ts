// The nav is replaced on each lobby render. Keep native Tab, Space and Enter.
export function bindSortieKeys(root: HTMLElement): void {
  const nav = root.querySelector<HTMLElement>('.sorties');
  if (!nav) return;
  if (!nav.hasAttribute('aria-label')) nav.setAttribute('aria-label', 'Flight mode');
  const setup = root.querySelector<HTMLElement>('#solo-setup');
  setup?.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !(event.target instanceof Element) || event.target.closest('input,select,textarea,[contenteditable]') ||
        !(root.classList.contains('solo-browse') || root.classList.contains('multi-browse'))) return;
    if (root.classList.contains('multi-browse')) {
      event.preventDefault();
      event.stopPropagation();
      root.querySelector<HTMLButtonElement>('#close-setup')?.click();
      return;
    }
    const solo = nav.querySelector<HTMLButtonElement>('#group-solo[aria-expanded="true"]');
    if (!solo) return;
    event.preventDefault();
    event.stopPropagation();
    solo.click();
  });
  nav.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.isComposing || !(event.target instanceof Element)) return;
    const group = event.target.closest<HTMLButtonElement>('button[data-mode-group]');
    const choiceSelector = '.mode-list:not([hidden]) button[data-mode-choice]';
    const current = group ?? event.target.closest<HTMLButtonElement>(choiceSelector);
    if (!current) return;
    const selector = group ? 'button[data-mode-group]' : choiceSelector;
    const available = ':enabled:not([hidden]):not([aria-disabled="true"])';
    const choices = [...nav.querySelectorAll<HTMLButtonElement>(
      selector + available
    )];
    const index = choices.indexOf(current);
    if (index < 0) return;
    if (event.key === 'ArrowRight' && setup && ((root.classList.contains('solo-browse') && current.closest('#list-solo')) ||
        (root.classList.contains('multi-browse') && current.closest('#list-multi')))) {
      const controls = setup.querySelectorAll<HTMLElement>(':is(select,button)' + available);
      for (const control of controls) {
        if (control.closest('[hidden],[inert],details:not([open])') ||
            !control.getClientRects().length || getComputedStyle(control).visibility !== 'visible') continue;
        event.preventDefault();
        event.stopPropagation();
        control.focus();
        break;
      }
      return;
    }
    const expanded = nav.querySelector<HTMLButtonElement>('button[data-mode-group][aria-expanded="true"]');
    if ((event.key === 'Escape' && expanded) || (event.key === 'ArrowDown' && group)) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') expanded?.click();
      else if (group !== expanded) group?.click();
      else nav.querySelector<HTMLButtonElement>(choiceSelector + available)?.focus();
      return;
    }
    let next: number;
    switch (event.key) {
      case 'Home': next = 0; break;
      case 'End': next = choices.length - 1; break;
      case 'ArrowUp':
        if (group) return;
        next = index - 1;
        break;
      case 'ArrowDown': next = index + 1; break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        if (!group) return;
        const rtl = getComputedStyle(nav).direction === 'rtl';
        next = index + ((event.key === 'ArrowRight') !== rtl ? 1 : -1);
        break;
      }
      default: return;
    }
    event.preventDefault();
    event.stopPropagation(); // Keep these arrows out of the window flight controls.
    choices[(next + choices.length) % choices.length].focus();
  });
}
