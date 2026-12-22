import {roundMedal} from './RoundMedal.ts';

type RoundStats = {kills:number, assists:number, deaths:number};

// Round distinctions are independent of persistent pilot badges and XP.
export function distinction({kills,assists,deaths}:RoundStats,won:boolean){
  if(kills>=5)return 'ace';
  if(assists>=3)return 'support';
  if(!deaths && kills>=2)return 'survivor';
  if(won)return 'victory';
  return 'sortie';
}

const titles={
  ace:'Fighter ace', support:'Wingman', survivor:'No losses',
  victory:'Victory', sortie:'Flight report'
};

export function renderRoundReport(panel:HTMLElement,pilot:RoundStats|undefined,won:boolean){
  panel.hidden=!pilot;
  if(!pilot)return;
  const kind=distinction(pilot,won);
  // Only static titles and artwork enter the template. Never interpolate callsigns.
  panel.innerHTML=`<div class="round-citation">${roundMedal(kind)}
      <div><small>${kind==='sortie'?'Your sortie':'Round distinction'}</small><strong>${titles[kind]}</strong></div>
    </div><dl>
      <div><dt>Kills</dt><dd></dd></div>
      <div><dt>Assists</dt><dd></dd></div>
      <div><dt>Losses</dt><dd></dd></div>
    </dl>`;
  const values=[pilot.kills,pilot.assists,pilot.deaths];
  panel.querySelectorAll('dd').forEach((el,i)=>el.textContent=String(values[i]));
}
