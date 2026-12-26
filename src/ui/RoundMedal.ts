const insignia = {
  guardian: {
    ribbon:'#10736c', stripes:'M9 3h3v10H9zM20 3h3v10h-3z',
    metal:'#f7df94',
    device:`<path d="M1 21l10 3v7l-6-2-1-2 5 1-6-3zM31 21l-10 3v7l6-2 1-2-5 1 6-3z"/>
      <circle cx="16" cy="27" r="6" fill="#135d61" stroke="currentColor" stroke-width="1.5"/>
      <path d="M14.5 23h3v2.5H20v3h-2.5V31h-3v-2.5H12v-3h2.5z"/>`,
  },
  runner: {
    ribbon: '#006f87', stripes: 'M7 3h4l8 11-3 2zm8 0h4l6 8-3 2z',
    metal: '#ffdc85',
    device: `<path d="M11 20h2v14h-2zM13 21h10l-3 3.5 3 3.5H13z"/>
      <circle cx="12" cy="20.5" r="1.5" fill="#fff4cc"/>`,
  },
  ace: {
    ribbon: '#ae3840', stripes: 'M10 3v10h2V3m8 0v10h2V3',
    metal: '#ffd379',
    device: `<path d="M1 20h7l4 5-3 6-4-3h4l-5-1-2-3h6l-6-1zM31 20h-7l-4 5 3 6 4-3h-4l5-1 2-3h-6l6-1z"/>
      <path d="M16 19l2.2 5.1 5.6.5-4.3 3.7 1.3 5.5L16 31l-4.8 2.8 1.3-5.5-4.3-3.7 5.6-.5z"/>`,
  },
  support: {
    ribbon: '#087879', stripes: 'M13 3h6v12h-6z',
    metal: '#c3f0e7',
    device: `<g transform="rotate(-40 16 27)" fill="none" stroke="currentColor" stroke-width="2">
      <rect x="7.5" y="24" width="10" height="6" rx="3"/>
      <rect x="14.5" y="24" width="10" height="6" rx="3"/></g>`,
  },
  survivor: {
    ribbon: '#d85e23', stripes: 'M7 6h18v3H7z',
    metal: '#ffe0ab',
    device: `<circle cx="16" cy="27" r="6" fill="none" stroke="currentColor" stroke-width="4"/>
      <path stroke="#bc4224" stroke-width="3" d="M16 19v4m0 8v4M8 27h4m8 0h4"/>`,
  },
  victory: {
    ribbon: '#4054a1', stripes: 'M7 4l9 5 9-5v3l-9 5-9-5z',
    metal: '#ffdf80',
    device: `<path d="M11 20h10v4q0 5-4 6v2h3v2h-8v-2h3v-2q-4-1-4-6z"/>
      <path fill="none" stroke="currentColor" stroke-width="1.5" d="M12 22H8q0 6 6 6m6-6h4q0 6-6 6"/>`,
  },
  sortie: {
    ribbon: '#38779d', stripes: 'M8 3h2v9H8zm7 0h2v12h-2zm7 0h2v9h-2z',
    metal: '#edba8c',
    device: `<path d="M16 18l2 7 6 2-6 2-2 7-2-7-6-2 6-2z"/>
      <circle cx="16" cy="27" r="1.5" fill="#172c39"/>`,
  },
};

export function roundMedal(kind: keyof typeof insignia): string {
  const {ribbon, stripes, metal, device} = insignia[kind];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 40" width="32" height="40" aria-hidden="true" color="${metal}" fill="currentColor">
    <path d="M6 2h20v10l-10 6-10-6z" fill="${ribbon}" stroke="#091f2b"/>
    <path d="${stripes}" fill="#fff2d3"/>
    <path d="M5 1h22v2H5zM6 11l10 6 10-6v2l-10 6-10-6z"/>
    <circle cx="16" cy="27" r="12" fill="#091f2b"/>
    <circle cx="16" cy="27" r="10.5" fill="#172c39" stroke="currentColor" stroke-width="2"/>
    <path d="M5.5 27a10.5 10.5 0 0 1 21 0" stroke="#fff" stroke-opacity=".42" fill="none"/>
    ${device}
  </svg>`;
}
