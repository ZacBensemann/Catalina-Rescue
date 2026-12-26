import type {AwardId} from '../game/ServiceRecord';
import './service-medals.css';

// The die and enamel are centred on (0,0). Keep the insignia solid enough
// that the central silhouette survives when worn as a small uniform pin.
const dies={
  disc:'M0-22a22 22 0 1 1 0 44a22 22 0 1 1 0-44Z',
  shield:'M0-22Q11-18 21-18L20 0Q19 14 0 23Q-19 14-20 0L-21-18Q-11-18 0-22Z',
  octagon:'M-9-21H9L21-9V9L9 21H-9L-21 9V-9Z',
  cross:'M-11-22H11L10-10L22-11V11L10 10L11 22H-11L-10 10L-22 11V-11L-10-10Z',
  compass:'M0-24L9-16L17-17L16-9L24 0L16 9L17 17L9 16L0 23L-9 16L-17 17L-16 9L-24 0L-16-9L-17-17L-9-16Z',
};
const metals={
  gilt:['#fff4ba','#ffd56a','#9e541d','#59351e'],
  nickel:['#ffffff','#d7e8eb','#7894a4','#344955'],
  bronze:['#ffe4b2','#efab67','#a2572e','#4f3026'],
  pewter:['#c1d0d6','#81949e','#445e6b','#233946'],
};
type Design={
  ribbon:[string,string,string];
  metal:Exclude<keyof typeof metals,'pewter'>;
  die:keyof typeof dies;
  enamel:string;
  icon:string;
};
const awards:Record<AwardId,Design>={
  prayer:{
    ribbon:['#78223c','#ffe4b3','#da5535'],metal:'bronze',die:'cross',enamel:'#73213a',
    // A flaring star above an open pair of hands.
    icon:'M0-14L2-7L8-5L2-3L0 3L-2-3L-8-5L-2-7Z M-13-3L-10-2L-7 3L-1 6V12L-10 6Z M13-3L10-2L7 3L1 6V12L10 6Z'
  },
  wing:{
    ribbon:['#234b71','#f9f2d4','#df4930'],metal:'nickel',die:'octagon',enamel:'#15395b',
    icon:'M-13 3Q-8-5 0-6L14-9Q12-4 7-3L-2-1L10-2Q8 2 3 3L-4 4H5Q1 9-7 8L-13 10Z'
  },
  ditch:{
    ribbon:['#087682','#8fe5cf','#ffe9bb'],metal:'nickel',die:'disc',enamel:'#075665',
    // Suspended floatplane above a wave.
    icon:'M-14-3L-3-6L-1-10H1L3-6L14-3V-1L3-2L1 4H-1L-3-2L-14-1Z M-12 5Q-8 2-4 5T4 5T12 5V9Q8 6 4 9T-4 9T-12 9Z'
  },
  guardian:{
    ribbon:['#306f69','#f8cc6f','#f0efe0'],metal:'gilt',die:'shield',enamel:'#0e5353',
    icon:'M-10-7L-4-11H4L10-7V-1Q10 6 0 12Q-10 6-10-1Z M-2-7V-3H-6V1H-2V5H2V1H6V-3H2V-7Z'
  },
  glide:{
    ribbon:['#526b87','#e3f4fb','#19324d'],metal:'nickel',die:'compass',enamel:'#293f60',
    icon:'M-14-6Q-5-7 0-2Q6-7 14-6L9-2Q4-2 0 5Q-4-2-9-2Z M-7 6H7L3 9H-3Z'
  },
  storm:{
    ribbon:['#403769','#97a8e5','#ffce51'],metal:'gilt',die:'compass',enamel:'#36295a',
    icon:'M0-13H9L3-3H10L-6 14L-2 3H-10Z'
  },
  deck:{
    ribbon:['#143354','#f4eacb','#e9a432'],metal:'bronze',die:'disc',enamel:'#112f49',
    icon:'M-2-5A4 4 0 1 1 2-5V-3H8V0H2V8L8 4L6 2H13L11 9L9 7L0 13L-9 7L-11 9L-13 2H-6L-8 4L-2 8V0H-8V-3H-2Z M0-10.5a1.75 1.75 0 1 0 0 3.5a1.75 1.75 0 1 0 0-3.5Z'
  },
  low:{
    ribbon:['#365739','#f5cf72','#953b2c'],metal:'bronze',die:'octagon',enamel:'#304d3b',
    icon:'M-12-4Q0-17 12-4L9-1Q0-11-9-1Z M-7 1Q0-6 7 1L4 4Q0 0-4 4Z M-11 6H11L8 10H-8Z'
  },
  crew:{
    ribbon:['#8b2830','#fff3d2','#27426d'],metal:'gilt',die:'cross',enamel:'#75302b',
    // Three aircraft in echelon.
    icon:'M0-13L6-1L0-4L-6-1Z M-8-3L-2 9L-8 6L-13 9Z M8-3L13 9L8 6L2 9Z'
  },
  survivor:{
    ribbon:['#202e41','#e55030','#ffdb80'],metal:'gilt',die:'shield',enamel:'#482b29',
    icon:'M0-12L12-2V2L0-7L-12 2V-2Z M-8 1L0-5L8 1V9H3V3H-3V9H-8Z'
  },
};

// Inline SVG fragment references are document-scoped. A pilot can wear
// the same decoration in their service record and on the debrief screen.
let next=0;
export function serviceMedal(id:AwardId,earned:boolean):HTMLElement {
  const design=awards[id];
  const [face,edge,stripe]=earned?design.ribbon:['#344d5d','#77909c','#4c6775'];
  const [light,mid,dark,shadow]=metals[earned?design.metal:'pewter'];
  const key='sm-'+(++next);
  const node=document.createElement('span');
  node.className='service-medal';
  node.setAttribute('aria-hidden','true');
  node.dataset.award=id;
  node.dataset.earned=String(earned);
  const die=dies[design.die];
  const ribbon='M8 2H56V21L32 34L8 21Z';
  node.innerHTML=`<svg viewBox="0 0 64 80" focusable="false" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="${key}-metal" x2=".5" y2="1">
        <stop stop-color="${light}"/><stop offset=".25" stop-color="${mid}"/>
        <stop offset=".53" stop-color="${dark}"/><stop offset=".75" stop-color="${light}"/>
        <stop offset="1" stop-color="${dark}"/>
      </linearGradient>
      <linearGradient id="${key}-cloth" x2="0" y2="1">
        <stop stop-color="#fff" stop-opacity=".38"/><stop offset=".43" stop-opacity="0"/>
        <stop offset="1" stop-opacity=".63"/>
      </linearGradient>
      <pattern id="${key}-weave" width="3" height="3" patternUnits="userSpaceOnUse">
        <path d="M0 0H3M0 3V0" stroke="#fff" opacity=".19" fill="none"/>
      </pattern>
    </defs>
    <path d="${ribbon}" fill="${face}" stroke="${shadow}" stroke-width="2"/>
    <path d="M12 2H16V25L12 23ZM48 2H52V23L48 25ZM24 2H40V29.6L32 34L24 29.6Z" fill="${edge}"/>
    <path d="M27 2H37V31L32 34L27 31Z" fill="${stripe}"/>
    <path d="${ribbon}" fill="url(#${key}-weave)"/>
    <path d="${ribbon}" fill="url(#${key}-cloth)"/>
    <g fill="url(#${key}-metal)" stroke="${shadow}" stroke-linejoin="round">
      <rect x="6" y="1" width="52" height="4" rx="1.5"/>
      <rect x="22" y="27" width="20" height="5" rx="2"/>
      <circle cx="32" cy="32" r="5"/>
      <g transform="translate(32 54)">
        <path d="${die}" transform="translate(0 2)" fill="${shadow}" stroke-width="2"/>
        <path d="${die}" stroke="${light}" stroke-width="1.1"/>
        <path d="${die}" transform="scale(.86)" fill="none" stroke-width="1.6"/>
        <circle r="16.8" fill="${earned?design.enamel:'#203746'}" stroke="${mid}" stroke-width="2"/>
        <circle r="15" fill="none" stroke="${light}" stroke-dasharray=".9 2.24" opacity=".48"/>
        <g fill-rule="evenodd" stroke="none">
          <path d="${design.icon}" transform="translate(0 1.6)" fill="#071620"/>
          <path d="${design.icon}" fill="${light}"/>
        </g>
      </g>
    </g>
  </svg>`;
  return node;
}
