import {roundMedal} from './RoundMedal.ts';

type RoundStats = {kills:number, assists:number, deaths:number, captures?:number,rescues?:number};

// Round distinctions are independent of persistent pilot badges and XP.
export function distinction({kills,assists,deaths,captures=0,rescues=0}:RoundStats,won:boolean){
  if(rescues>0)return 'guardian';
  if(captures>0)return 'runner';
  if(kills>=5)return 'ace';
  if(assists>=3)return 'support';
  if(!deaths && kills>=2)return 'survivor';
  if(won)return 'victory';
  return 'sortie';
}

const titles={
  guardian:'Guardian Angel', runner:'Flag Runner', ace:'Fighter ace', support:'Wingman', survivor:'No losses',
  victory:'Victory', sortie:'Flight report'
};

export function renderRoundReport(panel:HTMLElement,pilot:RoundStats|undefined,won:boolean){
  panel.hidden=!pilot;
  if(!pilot)return;
  const kind=distinction(pilot,won);
  // Preserve the three phone columns. Assists remain in the full team standings.
  const stats=pilot.rescues ? {Rescues:pilot.rescues,...(pilot.captures?{Captures:pilot.captures}:{Kills:pilot.kills}),Losses:pilot.deaths}
    : pilot.captures===undefined
    ? {Kills:pilot.kills, Assists:pilot.assists, Losses:pilot.deaths}
    : {Captures:pilot.captures, Kills:pilot.kills, Losses:pilot.deaths};
  // Only static titles and artwork enter the template. Never interpolate callsigns.
  panel.innerHTML=`<div class="round-citation">${roundMedal(kind)}
      <div><small>${kind==='sortie'?'Your sortie':'Round distinction'}</small><strong>${titles[kind]}</strong></div>
    </div><dl>
      ${Object.keys(stats).map(label=>`<div><dt>${label}</dt><dd></dd></div>`).join('')}
    </dl>`;
  const values=Object.values(stats);
  panel.querySelectorAll('dd').forEach((el,i)=>el.textContent=String(values[i]));
}
