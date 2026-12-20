import './photo.css';

const icon=(path:string)=>`<svg width="21" height="21" viewBox="0 0 24 24" focusable="false"
  aria-hidden="true" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"
  stroke-linejoin="round" fill="none"><path d="${path}"/></svg>`;

/** The scene remains on the game canvas. Only the transparent stage takes
 * camera gestures, so a touch on a control cannot also start an orbit. */
export function createPhotoPanel():HTMLDialogElement {
  const dialog=document.createElement('dialog');
  dialog.id='photo-mode';
  dialog.setAttribute('aria-labelledby','photo-title');
  dialog.innerHTML=`
    <div id="photo-stage" tabindex="0" autofocus role="group" aria-label="Aircraft camera"
         aria-describedby="photo-hint"></div>
    <header>
      <div class="photo-label">
        <h2 id="photo-title">
          ${icon('M3 6h4l2-3h6l2 3h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z')}
          Photo mode
        </h2>
        <p id="photo-hint">
          <span>Drag to orbit · Pinch or scroll to zoom</span>
          <span>Right stick to orbit · B to exit</span>
        </p>
        <p id="photo-status" role="status" aria-atomic="true" hidden></p>
      </div>
      <button type="button" id="photo-save">
        ${icon('M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5')}
        Save PNG
      </button>
      <button type="button" id="photo-close" title="Close photo mode" aria-label="Close photo mode">
        ${icon('M5 5l14 14M5 19 19 5')}
      </button>
    </header>
    <div class="photo-tools" role="group" aria-label="Camera controls">
      <button type="button" id="photo-zoom-out" title="Zoom out" aria-label="Zoom out">
        ${icon('M5 12h14')}
      </button>
      <button type="button" id="photo-zoom-in" title="Zoom in" aria-label="Zoom in">
        ${icon('M5 12h14M12 5v14')}
      </button>
      <button type="button" id="photo-roll-left" title="Roll left" aria-label="Roll left">
        ${icon('M3 3v6h6M3 9a9.5 9.5 0 0 1 18 1M4 19l16-5')}
      </button>
      <button type="button" id="photo-roll-right" title="Roll right" aria-label="Roll right">
        ${icon('M21 3v6h-6m6 0a9.5 9.5 0 0 0-18 1M20 19 4 14')}
      </button>
      <button type="button" id="photo-reset" title="Reset camera" aria-label="Reset camera">
        ${icon('M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z')}
      </button>
    </div>`;
  return dialog;
}
