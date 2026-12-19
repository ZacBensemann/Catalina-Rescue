import type {Livery} from '../game/Livery';

const colour = (value:number) => '#' + (value & 0xffffff).toString(16).padStart(6,'0');

// One half of the plan view. Overlays give every finish the same sun angle,
// without gradients, external images or SVG resource IDs shared between cards.
function wing(base:string, trim:string, port:boolean) {
  const light = port ? '#fff' : '#041322';
  return `<g transform="scale(${port ? -1 : 1} 1)" stroke-linejoin="round">
    <path d="M5 77 37 57M6 85 31 59" stroke="#071624" stroke-width="2"/>
    <path d="M0 45H86L116 49Q123 50 123 56V67Q123 71 118 71L86 76H0Z"
      fill="${base}" stroke="#b2deeb" stroke-width=".8"/>
    <path fill="#ebfcff" opacity=".25" d="M0 45H86L116 49L121 51L86 48H0Z"/>
    <path fill="#031927" opacity=".35" d="M0 68H86L123 64V67Q123 71 118 71L86 76H0Z"/>
    <path fill="${trim}" d="M106 48 111 49V72L106 73ZM119 50Q123 51 123 56V67Q123 70 119 71Z"/>
    <path fill="#142635" opacity=".8" d="M7 51H25V54H10V67H7Z"/>
    <g stroke="#0a1924" stroke-width=".65" fill="none" opacity=".65">
      <path d="M2 68H86L118 64M13 45V76M21 45V76M47 45V76M61 45V76M86 45V76M101 47V74"/>
      <path stroke-dasharray="1 2" d="M3 49H86L114 53M3 65H86L112 62M50 45V68M64 45V68"/>
    </g>
    <path fill="none" stroke="#f5ffff" opacity=".45" stroke-width=".8" stroke-dasharray="1 2"
      d="M3 69H86L118 65M17 46V66M57 46V66M97 47V65"/>
    <circle cx="122" cy="59" r="1.65" fill="${port ? '#ff6645' : '#58ffbe'}"/>
    <g transform="translate(34 0)">
      <path d="M-8 32Q0 29 8 32L9 50 6 62Q0 72-6 62L-9 50Z" fill="${base}" stroke="#0c202c"/>
      <path fill="${trim}" d="M-8 34H8V40H-8Z"/>
      <path fill="${light}" opacity=".28" d="M-2 32H-6L-7 49Q-6 60-3 61Z"/>
      <path fill="#081928" opacity=".3" d="M4 33H8L9 50 6 62 0 66 5 56Z"/>
      <path stroke="#091721" stroke-width="2" d="M-8 32H8M-8 45H8M0 27V32"/>
      <path stroke="#e3faff" stroke-width="4" opacity=".18" d="M-19 28H19"/>
      <path stroke="#13202a" stroke-width="2.4" d="M-19 27H19"/>
      <path stroke="#ffce66" stroke-width="2.4" d="M-19 27H-16M16 27H19"/>
      <circle fill="#d0dee0" cx="0" cy="27" r="2.5"/>
    </g>
  </g>`;
}

export function paintPreview(livery:Livery):string {
  const base=colour(livery.primary), trim=colour(livery.accent);
  return `<svg class="paint-preview" width="440" height="170" viewBox="0 0 440 170"
    xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
    <rect width="440" height="170" fill="#082437"/>
    <g fill="none" stroke="#5399ac" stroke-width=".7">
      <path opacity=".18" d="M0 25H440M0 65H440M0 105H440M0 145H440M20 0V170M60 0V170M100 0V170M140 0V170M180 0V170M220 0V170M260 0V170M300 0V170M340 0V170M380 0V170M420 0V170"/>
      <circle cx="220" cy="85" r="74" opacity=".38" stroke-dasharray="2 4"/>
      <path opacity=".55" d="M20 17V33M12 25H28M420 17V33M412 25H428M20 137V153M12 145H28M420 137V153M412 145H428"/>
      <path opacity=".3" stroke-width="2" d="M36 85H64M376 85H404M50 78V92M390 78V92"/>
    </g>
    <g transform="translate(220 0)">
      <g stroke="#7bd5df" stroke-linecap="round" fill="none">
        <path opacity=".11" stroke-width="10" d="M-7 44Q-20 115-104 176M7 44Q20 115 104 176"/>
        <path opacity=".46" stroke-width="1.5" stroke-dasharray="23 5 3 6 16 3" d="M-7 40Q-20 117-112 177M7 40Q20 117 112 177"/>
        <path opacity=".28" stroke-width="3" stroke-dasharray="17 8 2 5" d="M-7 51Q-22 116-86 177M7 51Q22 116 86 177"/>
        <path opacity=".32" d="M-13 74Q-21 138-43 170M13 74Q21 138 43 170"/>
      </g>
      <path fill="#010c17" opacity=".46" transform="translate(4 6)"
        d="M-123 50H123V70L8 76 5 129 47 136V149H-47V136L-5 129-8 76-123 70Z"/>
      <path fill="${base}" stroke="#a1c4ce" d="M0 9Q11 9 12 33L10 90 4 134 46 137 47 148 4 151 1 161H-1L-4 151-47 148-46 137-4 134-10 90-12 33Q-11 9 0 9Z"/>
      <path fill="#06192a" opacity=".36" d="M1 9Q11 9 12 33L10 90 4 134 46 137 47 148 4 151 1 161Z"/>
      <path fill="${trim}" d="M-47 137H-39V149H-47ZM47 137H39V149H47ZM-2 121H2L1 158H-1ZM-7 107H7V113H-7Z"/>
      <path fill="none" stroke="#eefbfc" stroke-width="1" opacity=".65" d="M-8 31L-7 90-3 128M-45 144H45"/>
      <g fill="#102234" stroke="#cfeefa" stroke-width=".85">
        <circle cy="17" r="4"/>
        <path d="M-9 30Q0 22 9 30L8 36H-8ZM0 26V36M-6 28V36M6 28V36"/>
        <ellipse cx="-9" cy="90" rx="4" ry="8"/><ellipse cx="9" cy="90" rx="4" ry="8"/>
      </g>
      <path stroke="#f7ffff" stroke-width="2" stroke-dasharray="2 3" d="M-10 86V94M8 86V94"/>
      ${wing(base,trim,true)}${wing(base,trim,false)}
      <g transform="translate(-75 57)">
        <path fill="#fefbf2" stroke="#102d51" stroke-width="1.5" d="M-16-3H16V3H-16Z"/>
        <circle r="9" fill="#102d51"/>
        <path fill="#fefbf2" d="M0-8 2-2H8L3 1 5 7 0 4-5 7-3 1-8-2H-2Z"/>
      </g>
      <text x="73" y="60" fill="#f8fbfb" stroke="#102536" stroke-width=".75" paint-order="stroke"
        font-family="monospace" font-size="9" font-weight="bold" text-anchor="middle">VP-54</text>
    </g>
  </svg>`;
}
