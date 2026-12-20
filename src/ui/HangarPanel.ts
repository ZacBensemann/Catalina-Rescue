import './hangar.css';

const icon=(path:string)=>`<svg aria-hidden="true" focusable="false" width="20" height="20"
  viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
  stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;

/** Detached so the viewer can wire controls before opening its modal. */
export function createHangarPanel():HTMLDialogElement {
  const panel=document.createElement('dialog');
  panel.id='hangar';
  panel.setAttribute('aria-labelledby','hangar-title hangar-name');
  panel.innerHTML=`
    <header>
      <svg class="hangar-wings" viewBox="0 0 92 36" fill="currentColor" aria-hidden="true" focusable="false">
        <path d="M1 7h26l2 5H6zm8 8h21l2 5H14zm8 8h16l4 5H22zM91 7H65l-2 5h23zm-8 8H62l-2 5h18zm-8 8H59l-4 5h15z"/>
        <circle cx="46" cy="18" r="15" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="m46 7 2.7 7.5H57l-6.7 5 2.5 8-6.8-5-6.8 5 2.5-8-6.7-5h8.3z"/>
      </svg>
      <div class="hangar-title" aria-live="polite" aria-atomic="true">
        <span id="hangar-title">Aircraft hangar</span>
        <h2><span id="hangar-code"></span> <span id="hangar-name"></span></h2>
      </div>
      <div class="hangar-finish">Paint<strong id="hangar-paint"></strong></div>
      <button type="button" id="hangar-close" title="Close hangar" aria-label="Close hangar">
        ${icon('M5 5l14 14M5 19 19 5')}
      </button>
    </header>
    <div id="hangar-stage" tabindex="0" role="group" aria-label="3D aircraft view"
      aria-describedby="hangar-hint" autofocus></div>
    <p id="hangar-status" role="status" hidden></p>
    <footer>
      <div class="hangar-cycle" role="group" aria-label="Browse aircraft">
        <button type="button" id="hangar-prev" aria-label="Previous aircraft" title="Previous aircraft">
          ${icon('M15 5l-7 7 7 7')}
        </button>
        <span id="hangar-index"></span>
        <button type="button" id="hangar-next" aria-label="Next aircraft" title="Next aircraft">
          ${icon('M9 5l7 7-7 7')}
        </button>
      </div>
      <div class="hangar-views" role="group" aria-label="Camera view">
        <button type="button" data-view="exterior" aria-pressed="true">Exterior</button>
        <button type="button" data-view="cockpit" aria-pressed="false">Cockpit</button>
      </div>
      <div class="hangar-camera" role="group" aria-label="Camera controls">
        <button type="button" id="hangar-zoom-out" aria-label="Zoom out" title="Zoom out">
          ${icon('M5 12h14')}
        </button>
        <button type="button" id="hangar-zoom-in" aria-label="Zoom in" title="Zoom in">
          ${icon('M5 12h14M12 5v14')}
        </button>
        <button type="button" id="hangar-reset" aria-label="Reset view" title="Reset view">
          ${icon('M4 4v6h6M4 10a8.5 8.5 0 1 1 .8 6')}
        </button>
      </div>
      <p id="hangar-hint">Drag or use arrow keys to look around · Pinch or scroll to zoom</p>
    </footer>`;
  return panel;
}
