type Direction = 'left' | 'right' | 'up' | 'down';

// Keep the real form control as the activation target. A styled checkbox can
// occupy one pixel even though its label fills a whole row.
function face(element: HTMLElement): HTMLElement {
  if (element instanceof HTMLInputElement && element.matches('[type=checkbox],[type=radio]')) {
    const label = element.labels?.[0];
    if (label?.getClientRects().length) return label;
  }
  return element;
}

const tools = '#flight-settings-open,#crew-link-open';

export function menuTargets(root: HTMLElement): HTMLElement[] {
  const controls = Array.from(root.querySelectorAll<HTMLElement>(
    'button,select,input:not([type=hidden]),textarea,summary,a[href],[role=button][tabindex]'
  ));
  // These two launchers are siblings of the scrolling lobby.
  if (root.id === 'lobby-root' && !root.closest('[hidden],.hidden,[inert]')) {
    controls.unshift(...root.ownerDocument.querySelectorAll<HTMLElement>(tools));
  }
  return controls.filter(element => {
    if (element.matches(':disabled') || element.closest('[hidden],[inert],[aria-disabled=true],[aria-hidden=true]')) return false;
    if (!element.getClientRects().length) return false;
    const target = face(element);
    const style = getComputedStyle(target);
    return style.visibility === 'visible' && style.opacity !== '0' && target.getClientRects().length > 0;
  });
}

function measure(element: HTMLElement) {
  const rect = face(element).getBoundingClientRect();
  // Fixed tools and controls outside inner scrollers must keep their logical
  // place even when an offscreen content row passes behind them.
  // Hangar belongs to the same fixed row but already lives inside the lobby.
  const band = element.closest(tools + ',#btn-hangar,#pilot-log > header,.remap-header,.remap-banner') ? -1
    : element.closest('#flight-settings footer,.remap-footer') ? 1 : 0;
  return { element, band, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, height: rect.height };
}

type Cell = ReturnType<typeof measure>;

export function moveMenuFocus(root: HTMLElement, from: HTMLElement | null, direction: Direction): HTMLElement | undefined {
  const targets = menuTargets(root);
  if (!from || !targets.includes(from)) {
    return targets.find(el => el.matches('.resume-note,#btn-run,#btn-launch')) ?? targets[0];
  }
  const cells = targets.map(measure).sort((a,b) => a.band - b.band || a.y - b.y);
  const rows: Cell[][] = [];
  for (const cell of cells) {
    const row = rows.at(-1);
    const first = row?.[0];
    if (first && first.band === cell.band && cell.y - first.y < Math.max(first.height,cell.height) / 2) {
      row.push(cell);
    } else rows.push([cell]);
  }
  for (const row of rows) row.sort((a,b) => a.x - b.x);
  const index = rows.findIndex(row => row.some(cell => cell.element === from));
  const row = rows[index];
  const column = row.findIndex(cell => cell.element === from);
  const step = direction === 'left' || direction === 'up' ? -1 : 1;
  const adjacent = rows[(index + step + rows.length) % rows.length];
  if (direction === 'left' || direction === 'right') {
    // At either edge continue in reading order. Even a lone, offset button
    // between grids can be reached without a perfectly aligned neighbour.
    return (row[column + step] ?? adjacent[step > 0 ? 0 : adjacent.length - 1]).element;
  }
  const x = row[column].x;
  if (adjacent === row) return row[(column + step + row.length) % row.length].element;
  return adjacent.reduce((a,b) => Math.abs(a.x - x) <= Math.abs(b.x - x) ? a : b).element;
}

export function focusMenuTarget(element: HTMLElement): void {
  element.focus({preventScroll:true});
  const target = face(element);
  target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  // The sticky Apply/Cancel row overlaps the settings dialog's scrollport.
  const panel = target.closest<HTMLElement>('#flight-settings');
  const footer = panel?.querySelector('footer');
  if (panel && footer && !footer.contains(target)) {
    const overlap = target.getBoundingClientRect().bottom + 8 - footer.getBoundingClientRect().top;
    if (overlap > 0) panel.scrollTop += overlap;
  }
}
