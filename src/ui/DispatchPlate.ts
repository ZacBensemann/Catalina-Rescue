// Port-side planforms, measured from the centreline at x=0. Mirror the wing,
// engines and horizontal stabiliser to keep both halves aligned at small sizes.
type Planform = {code:string; name:string; outline:string; trim:string; canopy:string};

export const aircraft:Record<string,Planform> = {
  catalina: {
    code:'PBY-5', name:'Catalina',
    outline:'M1 8Q-7 8-7 22L-8 34H-24V24Q-30 21-36 24V34H-57L-76 37V51L-59 54H-36L-34 59H-26L-24 54H-8L-4 90L-27 94Q-32 96-30 103L-4 105L-2 112H1Z',
    trim:'M-43 21h26v3h-26zM-72 36l-6 1v14l6 1zM-26 94l6-1v11h-6z',
    canopy:'M-5 20Q0 16 5 20V27H-5Z'
  },
  cessna: {
    code:'C172', name:'Cessna',
    outline:'M1 6L-3 15H-7L-9 30H-42L-74 34Q-77 35-76 47L-42 53H-10L-4 94L-26 98V108H-3L-1 114H1Z',
    trim:'M-17 12H0v3h-17zM-76 34l8-1v15l-8-1zM-25 98h5v10h-5z',
    canopy:'M-7 29L-5 22H5L7 29ZM-6 55H6L4 61H-4Z'
  },
  spitfire: {
    code:'Supermarine', name:'Spitfire',
    outline:'M1 2Q-6 4-6 14L-8 32C-39 34-68 40-70 54Q-71 63-53 64Q-23 65-8 59L-3 94Q-22 95-23 104Q-23 109-4 108L-2 117H1Z',
    trim:'M-21 11H0v3h-21zM-39 37l6-1v28h-6zM-50 40l5-2v26h-5z',
    canopy:'M-4 44Q0 36 4 44Q5 55 0 61Q-5 55-4 44'
  },
  corsair: {
    code:'F4U', name:'Corsair',
    outline:'M1 4L-3 13Q-10 13-10 17V35L-26 32L-63 42Q-72 44-70 54L-28 59L-9 57L-4 95L-25 100Q-30 102-26 108L-3 110L-2 116H1Z',
    trim:'M-22 10H0v3h-22zM-36 35l6-2v26h-6zM-11 16H0v5h-11z',
    canopy:'M-5 51Q0 42 5 51L4 61L0 66L-4 61Z'
  },
  zero: {
    code:'A6M', name:'Zero',
    outline:'M1 3L-4 13H-9L-10 31L-66 44Q-79 48-70 58L-10 61L-4 94L-27 102Q-30 108-24 109H-3L-2 116H1Z',
    trim:'M-19 10H0v3h-19zM-54 51a6 6 0 1 0 12 0a6 6 0 1 0-12 0',
    canopy:'M-4 41Q0 34 4 41L5 53L0 65L-5 53Z'
  },
  mustang: {
    code:'P-51D', name:'Mustang',
    outline:'M1 2L-6 12L-8 36H-18V40L-67 47V62L-9 63L-4 95L-26 102V110H-3L-2 117H1Z',
    trim:'M-20 10H0v3h-20zM-45 44l6-1v19h-6zM-56 46l5-1v17h-5zM-7 13H0v6h-7z',
    canopy:'M-4 46Q0 38 4 46Q6 57 0 64Q-6 57-4 46'
  },
  mitchell: {
    code:'B-25', name:'Mitchell',
    outline:'M1 3Q-9 4-9 19V36H-21V22Q-28 19-35 22V38L-76 48V60L-35 61L-31 70H-25L-21 62H-9L-6 97L-31 96V89H-35V114H-31V108H-5L-3 115H1Z',
    trim:'M-43 19h30v3h-30zM-35 89h4v25h-4zM-67 46l6-1v15h-6z',
    canopy:'M-6 22Q0 16 6 22V30H-6ZM-4 10L0 5L4 10Z'
  }
};

export function dispatchPlate(model:string):string {
  const plane=Object.hasOwn(aircraft,model) ? aircraft[model] : aircraft.catalina;
  const half = `<path fill="#fff4dc" d="${plane.outline}"/><path fill="#ffbe54" d="${plane.trim}"/>`;
  return `<div class="dispatch-plate">
    <svg class="dispatch-profile" width="80" height="60" viewBox="-80 0 160 120" aria-hidden="true" focusable="false">
      ${half}<g transform="scale(-1 1)">${half}</g>
      <path fill="#183346" d="${plane.canopy}"/>
    </svg>
    <div class="dispatch-type"><span class="dispatch-code">${plane.code}</span><strong class="dispatch-name">${plane.name}</strong></div>
  </div>`;
}
