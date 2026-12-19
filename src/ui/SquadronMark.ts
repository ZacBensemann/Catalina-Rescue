// Keep the insignia self-contained so multiple menus can display it together.
const feathers = `
  <path fill="#ffda86" d="M1 24h70l-4 10H11z"/>
  <path fill="#efb556" d="M15 39h44v9H24z"/>
  <path fill="#d99940" d="M29 53h36l2 8H37z"/>
  <path fill="#be8038" d="M43 66h26l4 8H51z"/>`;

const engine = `
  <circle r="11" fill="none" stroke="#edf5f7" stroke-opacity=".55" stroke-width="2"/>
  <circle r="7" fill="#071e30" stroke="#fff9e9" stroke-width="3"/>
  <circle r="2.8" fill="#ffc25c"/>`;

export const squadronMark = `<svg class="squadron-mark" xmlns="http://www.w3.org/2000/svg"
  width="120" height="50" viewBox="0 0 240 100" aria-hidden="true" focusable="false">
  ${feathers}
  <g transform="translate(240 0) scale(-1 1)">${feathers}</g>
  <circle cx="120" cy="50" r="47" fill="#092338" stroke="#ffc763" stroke-width="4"/>
  <circle cx="120" cy="50" r="40.5" fill="none" stroke="#db9e48" stroke-width="2"/>
  <path fill="#ffda86" d="m120 12 2.7 8.3L131 23l-8.3 2.7L120 34l-2.7-8.3L109 23l8.3-2.7z"/>
  <g fill="#fff9e9">
    <path stroke="#092338" stroke-width="3" stroke-linejoin="round"
      d="m62 39 23-3h70l23 3-3 5-50 1-2 11h-6l-2-11-50-1z"/>
    <path d="m86 44 4 1 23 16-2 3zm68 0-4 1-23 16 2 3z"/>
    <path d="M107 56q13-13 26 0l-3 10-10 8-10-8z"/>
    <path fill="#092338" d="m111 57 3-4h4v5zm18 0-3-4h-4v5z"/>
  </g>
  <g transform="translate(98 43)">${engine}</g>
  <g transform="translate(142 43)">${engine}</g>
  <path d="M92 74q7-5 14 0t14 0 14 0 14 0m-46 7q5-3 12 0t12 0 12 0"
    fill="none" stroke="#ffc763" stroke-width="4" stroke-linecap="round"/>
</svg>`;
