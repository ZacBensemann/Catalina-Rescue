import './mode-library.css';
import {natureNames} from '../game/FlightLabels';
import type {NatureMode} from '../types';
import type {RoomPlayer} from '../net/MultiplayerProtocol';

export const canyonPilotLimit=12;
export function canyonRaceIssue(players:readonly RoomPlayer[]){
  if(players.length>canyonPilotLimit)return 'Canyon Racing allows up to 12 pilots. Reduce the room size to race.';
  if(players.length<2)return 'Canyon Racing needs a second pilot. Ask a friend to choose Wingman.';
  if(players.some(p=>!p.host && p.seat!=='wingman'))return 'Every guest must choose Wingman to race.';
  return '';
}
export function natureMode(id?:string):NatureMode|undefined {
  const key=id?.replace(/^coop-/,'');
  return key && Object.hasOwn(natureNames,key) ? key as NatureMode : undefined;
}

type Category={
  id:string;
  title:string;
  symbol:string;
  modes:[id:string,title:string,description:string,symbol:string][];
};

const [solo,flight,multi]:Category[]=[
  {id:'solo',title:'Solo Play',symbol:'M8 3h8v7a4 4 0 0 1-8 0ZM8 5H3q0 6 5 6m8-6h5q0 6-5 6m-4 3v6m-5 1h10',modes:[
    ['run','Rescue','Lift survivors from the sea','M2 19q3-3 5 0t5 0t5 0t5 0M12 2v13m-6-5 6 5 6-5M5 4h14'],
    ['circuit','Circuit','Race the clock through gates','M12 5a8 8 0 1 0 .1 0M9 2h6m-3 0v3m0 8 4-4'],
    ['custom','Custom mission','Set your crew, threats and weather','M3 6h4m4 0h10M3 12h11m4 0h3M3 18h6m4 0h8M7 4h4v4H7zM14 10h4v4h-4zM9 16h4v4H9z'],
    ['breakwater','Operation Breakwater','Scout patrols or risk a fighter chase','M12 2v5m0 10v5M2 12h5m10 0h5M12 5a7 7 0 1 0 .1 0M12 11v2'],
    ['coastal','Coastal Strike','Hit a gunboat and the shore battery','M2 20h20M3 16l2-5h8l3 5H3l-1 4M10 11l9-7m-7 8 9-7M7 7V3M5 5h4'],
    ['blackout','Operation Blackout','Choose a radar strike or a fuel raid','M5 5a10 10 0 0 0 14 14ZM12 12l7-7M17 4a3 3 0 0 1 3 3M16 1a7 7 0 0 1 7 7M9 16l-4 6h14l-4-4'],
    ['bots','Solo dogfight','Face a flight of AI fighters','M12 2l2 7 7 5-7-1v5l2 3-4-1-4 1 2-3v-5l-7 1 7-5z'],
    ['volcano','Volcanic Evacuation','Race to save three groups in the Catalina','M2 20 9 8h6l7 12ZM7 12l4 2 2-3 4 2M12 5V2M8 5 5 3m11 2 3-2'],
  ]},
  {id:'free',title:'Free flight',symbol:'M12 2a10 10 0 1 0 .1 0M16 8l-3 5-5 3 3-5Z',modes:[
    ['free','Free flight · Pacific','Explore the islands at your own pace','M2 17h20M3 13h3a6 6 0 0 1 12 0h3M12 2v2M4 5l2 2m14-2-2 2M6 21h12'],
    ['tasman','Free flight · Tasman','Fly from Motueka or practise raft rescue','M2 19 11 4l5 9 2-4 4 10ZM7 11l3 1 2-2 3 2'],
    ['queenstown','Free flight · Queenstown','Explore Lake Wakatipu and the Remarkables','M2 16 8 6l3 5 4-8 7 13ZM2 20h20M12 9l3 2 3-2'],
    ['wanaka','Free flight · Wānaka','Cross Roys Peak between two alpine lakes','M2 14 9 4l5 7 3-4 5 7M6 9l3 2 3-2M2 17q3-2 5 0t5 0t5 0t5 0M4 21h16'],
    ['milford','Free flight · Milford Sound','Explore Piopiotahi beneath Mitre Peak','M2 15 8 3l4 11 5-7h5M17 7v8m3-8v6M2 18q3-2 5 0t5 0t5 0t5 0M5 22h14'],
    ['deck','Carrier takeoff','Launch from the flight deck','M3 20 7 8h10l4 12ZM12 15V2m-4 4 4-4 4 4'],
    ['naval','Naval patrol','Hunt three gunboats','M2 12h20l-4 5H6ZM7 12V8h9v4m-5-4V3h5v2h-5M3 21q2-2 5 0t5 0t5 0'],
  ]},
  {id:'multi',title:'Multiplayer',symbol:'M8 4a4 4 0 1 0 .1 0M2 20v-2q0-4 6-4t6 4v2m1-16a4 4 0 0 1 0 8m2 2q5 0 5 5',modes:[
    ['quick','Quick Play','Five minutes, then vote','M14 2 4 14h7l-1 8 10-13h-7Z'],
    ['arena','Free-for-all','Every pilot for themselves','M12 2v5m0 10v5M2 12h5m10 0h5M7 7l10 10m0-10L7 17'],
    ['teams','Team battle','Fight for your squadron','M2 6l6-3 4 2 4-2 6 3v6l-6 7-4-3-4 3-6-7ZM12 5v11'],
    ['control','Hold the Sky','Hold one zone for 60 seconds','M6 22V3l12 3-12 6m-3 8h10'],
    ['flags','Flag Run','Bring the enemy flag home','M5 22V3c5-4 9 4 15 0v10c-6 4-10-4-15 0'],
    ['hop','Island Hop','Follow the moving capture zone','M4 16a2 2 0 1 0 .1 0M6 18h11a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h12m-3-3 3 3-3 3'],
    ['duel','Duel','One pilot against one rival','M3 3l6 2 11 13-2 2L5 9ZM21 3l-6 2-2 3m3 3 3-2ZM9 14l-5 5m-1-5 6 6m6 0 6-6'],
    ['series','First to 3','Win three duels to take the series','M5 5v14m7-14v14m7-14v14'],
    ['coop','Co-op','Fly together against AI fighters','M2 14l5-7 5 7 5-7 5 7M3 19l4-5 4 5m2 0 4-5 4 5'],
  ]},
];

const natureCards:Category['modes']=[
  ['fire',natureNames.fire,'Scoop seawater and protect a village','M12 2C14 8 7 9 9 13L5 10C1 17 7 22 12 22S23 18 19 9L16 12Q17 6 12 2Z'],
  ['hurricane',natureNames.hurricane,'Sample the eyewall and escape','M21 3C10 3 3 7 6 15S20 18 18 10S4 4 6 14M3 21Q15 21 18 13M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0'],
  ['search',natureNames.search,'Find the flare and recover survivors','M15 15L22 22M2 10a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M5 11l3 -2 3 2 3 -2'],
  ['emergency',natureNames.emergency,'Land on one engine','M2 20h20M3 6l14 7h4M13 11l-3 -7M3 6V2'],
  ['canyon',natureNames.canyon,'Bank through ridges and rock arches','M1 18L7 4l5 12 5 -12 6 14M8 21l4 -3 4 3'],
  ['tag',natureNames.tag,'Stay free or pass the tag','M4 3h9l9 9 -10 10 -9 -9V3ZM7 8a1 1 0 1 0 2 0a1 1 0 1 0 -2 0']
];
const alpineIcon='M2 17 9 4l5 9 3-5 5 9M6 10l3 2 3-2M2 20q3-2 5 0t5 0t5 0t5 0';
const fjordIcon='M2 4l5 12 3-6m4 0 3 6 5-12M12 17V3m-4 4 4-4 4 4M2 21q3-2 5 0t5 0t5 0t5 0';
solo.modes.push(['alpine','Mountain Rescue','Find three hikers above Lake Wakatipu',alpineIcon]);
solo.modes.push(['fjord','Fjord Pursuit','Scout a boat and escape through Milford Sound',fjordIcon]);
solo.modes.push(...natureCards,
  ['operation','Relief operations','Three missions shaped by your results','M4 6h16v15H4zM9 3h6v5H9zM12 11v7M8.5 14.5h7'],
  ['cargo',natureNames.cargo,'Deliver cargo and answer relief calls','M2 7l10 -5 10 5v10l-10 5 -10 -5ZM2 7l10 5 10 -5M12 12v10M7 5l10 5v5'],
  ['qualification','Carrier qualification','Catch a wire and launch again','M2 15h20l-4 5H6zM12 2v10m-4-4 4 4 4-4M4 11h2m12 0h2'],
  ['skydive','Skydive','Jump over Motueka or Wānaka','M2 11a10 9 0 0 1 20 0Q19 8 16 11Q12 8 8 11Q5 8 2 11ZM8 11Q8 2 12 2Q16 2 16 11M2 11l8 7h4l8-7M8 11l3 7m5-7-3 7m-3 0v3h4v-3'],
  ['precision',natureNames.precision,'Follow the leader through gold gates','M5 11l7 -7 7 7M5 18l7 -7 7 7']
);
multi.modes.push(['coop-custom','Rescue crew','Share one Catalina · Pilot, Gunner and Ops',solo.modes.find(m=>m[0]==='custom')![3]]);
multi.modes.push(['coop-coastal','Coastal Strike','Split the gunboat and shore targets',solo.modes.find(m=>m[0]==='coastal')![3]]);
multi.modes.push(['coop-blackout','Operation Blackout','Choose a target together and cover the return',solo.modes.find(m=>m[0]==='blackout')![3]]);
for(const [id,name,detail,path] of natureCards){
  if(id==='canyon')multi.modes.push(['coop-canyon','Canyon Racing','Ridge and arch race · 2–12 pilots',path]);
  if(id==='fire'||id==='tag')multi.modes.push(['coop-'+id,name,id==='fire'?'Fight one wildfire together':detail,path]);
}
multi.modes.push(['coop-volcano','Volcanic Evacuation','Share pickups and fly survivors home',solo.modes.find(m=>m[0]==='volcano')![3]]);
multi.modes.push(['coop-alpine','Mountain Rescue','Scout the ridge and share the lake rescue',alpineIcon]);
multi.modes.push(['coop-fjord','Fjord Pursuit','Evade pursuit together in Milford Sound',fjordIcon]);
const shared=multi.modes.filter(([id])=>['quick','arena','teams','control','flags','hop'].includes(id));
solo.modes.push(...flight.modes);
for(const [id,label,detail,symbol] of shared)solo.modes.push(['solo-'+id,label,detail,symbol]);
multi.modes.push(['formation','Free flight','Explore the Pacific with your crew',flight.symbol]);
multi.modes.push(['coop-tasman','Free flight · Tasman','Share a cockpit or fly a liferaft rescue',flight.modes.find(m=>m[0]==='tasman')![3]]);
multi.modes.push(['coop-queenstown','Free flight · Queenstown','Fly in formation over Lake Wakatipu',flight.modes.find(m=>m[0]==='queenstown')![3]]);
multi.modes.push(['coop-wanaka','Free flight · Wānaka','Fly together over Wānaka and Hāwea',flight.modes.find(m=>m[0]==='wanaka')![3]]);
multi.modes.push(['coop-milford','Free flight · Milford Sound','Fly the fiord together past Stirling Falls',flight.modes.find(m=>m[0]==='milford')![3]]);
const groups=[solo,multi];

function icon(path:string){
  return `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}


function sortie(id:string){
  if(id==='coop-tasman')return 'tasman';
  if(id==='coop-queenstown')return 'queenstown';
  if(id==='coop-wanaka')return 'wanaka';
  if(id==='coop-milford')return 'milford';
  if(id==='alpine'||id==='coop-alpine')return 'alpine';
  if(id==='fjord'||id==='coop-fjord')return 'fjord';
  if(id==='qualification'||id==='skydive'||id==='operation'||natureMode(id)||id==='coop-volcano')return id;
  if(id==='custom'||id==='coop-custom')return '';
  if(['formation','naval','breakwater','coastal','coop-coastal','blackout','coop-blackout','deck'].includes(id))return 'free';
  return ['run','volcano','circuit','tasman','queenstown','wanaka','milford','free'].includes(id)?id:'dogfight';
}

function sectionTitle(id:string){
  const names:Record<string,string>={run:'Missions & challenges',free:'Free flight','solo-quick':'Battles with bots',
    fire:'Forces of Nature','coop-fire':'Forces of Nature',cargo:'Flight school & contracts',quick:'Battles',duel:'Duels & co-op',formation:'Free flight'};
  return names[id]?`<div class="mode-section">${names[id]}</div>`:'';
}

export function modeLibrary(state:DOMTokenList){
  const expanded=(group:Category)=>state.contains(group.id+'-browse');
  return `<nav id="mode-library" class="sorties" aria-label="Flight modes">
    ${groups.map(group=>`<button type="button" id="group-${group.id}" data-mode-group="${group.id}" aria-expanded="${expanded(group)}" aria-controls="list-${group.id}">
      ${icon(group.symbol)}<span>${group.title}</span><i aria-hidden="true"></i>
    </button>`).join('')}
    ${groups.map(group=>`<div class="mode-list" id="list-${group.id}" role="group" aria-labelledby="group-${group.id}" ${expanded(group)?'':'hidden'}>
      ${group.modes.map(([id,title,detail,symbol])=>`${sectionTitle(id)}<button type="button" data-mode-choice="${id}"
          ${sortie(id)?`data-sortie="${sortie(id)}" aria-pressed="${id==='run'}"`:''}>
        ${icon(symbol)}<span><strong>${title}</strong><small>${detail}</small></span>
      </button>`).join('')}
    </div>`).join('')}
  </nav>`;
}

/** Reopen the existing setup without synthesising a click, moving focus
 * or choosing a new sortie. The list retains its own scroll position. */
export function openSolo(root:HTMLElement){
  root.classList.add('solo-browse');
  root.querySelector('#group-solo')!.setAttribute('aria-expanded','true');
  root.querySelector<HTMLElement>('#list-solo')!.hidden=false;
  root.scrollTop=root.querySelector<HTMLElement>('#solo-setup')!.scrollTop=0;
}

export function closeModes(root:HTMLElement){
  const open=root.querySelector<HTMLButtonElement>('[data-mode-group][aria-expanded=true]');
  if(!open)return;
  root.classList.remove('solo-browse','multi-browse');
  open.setAttribute('aria-expanded','false');
  if(open.dataset.modeGroup==='multi')root.dispatchEvent(new Event('room-dismiss'));
  root.querySelector<HTMLElement>('#list-'+open.dataset.modeGroup)!.hidden=true;
}

export function installModeLibrary(root:HTMLElement,select:(id:string)=>void){
  const nav=root.querySelector<HTMLElement>('#mode-library')!;
  const setup=root.querySelector<HTMLElement>('#solo-setup')!;
  const solo=nav.querySelector<HTMLButtonElement>('#group-solo')!;
  root.querySelector<HTMLButtonElement>('#close-setup')!.onclick=()=>{
    if(root.classList.contains('multi-browse')){
      root.classList.remove('multi-browse');
      root.dispatchEvent(new Event('room-browse'));
      nav.querySelector<HTMLButtonElement>('#list-multi [aria-pressed=true]')?.focus();
    }else solo.click();
  };
  nav.onclick=event=>{
    if(!(event.target instanceof Element))return;
    const button=event.target.closest('button');
    if(!button || button.disabled)return;
    if(root.classList.contains('guest-setup')){
      root.dispatchEvent(new Event(root.classList.contains('multi-browse')?'room-open':'room-setup'));
      return;
    }
    const id=button.dataset.modeChoice;
    if(id && id!=='custom'){
      if(button.closest('#list-multi')){
        root.dispatchEvent(new Event('room-dismiss'));
        root.classList.add('multi-browse');
      }
      select(id);
      button.focus({preventScroll:true});
      setup.scrollTop=0;
      if(matchMedia('(max-width:700px)').matches)setup.scrollIntoView({block:'start'});
      return;
    }
    const group=button.dataset.modeGroup;
    const opened=button.getAttribute('aria-expanded')==='true';
    closeModes(root);
    if(group && !opened){
      const list=nav.querySelector<HTMLElement>('#list-'+group)!;
      if(group==='multi'){
        button.setAttribute('aria-expanded','true');
        list.hidden=false;
        root.dispatchEvent(new Event('room-browse'));
      }else{
        openSolo(root);
        // A multiplayer-only preset has no matching solo controls.
        if(!list.querySelector('[aria-pressed=true]'))select('run');
      }
      list.scrollTop=0;
      list.querySelector('button')!.focus({preventScroll:true});
    }else if(group)button.focus({preventScroll:true});
    else if(button.dataset.modeChoice){
      nav.querySelector<HTMLButtonElement>('#'+button.parentElement!.getAttribute('aria-labelledby'))!.focus({preventScroll:true});
      select(button.dataset.modeChoice);
    }
  };
}

export function markMode(root:HTMLElement,id:string){
  const item=root.querySelector<HTMLButtonElement>(`[data-mode-choice="${id}"]`)!;
  const current=item.parentElement!.getAttribute('aria-labelledby');
  root.querySelectorAll('[data-mode-group]').forEach(el=>el.setAttribute('aria-current',String(el.id===current)));
  root.querySelectorAll('[data-sortie]').forEach(el=>el.setAttribute('aria-pressed',String(el===item)));
}
