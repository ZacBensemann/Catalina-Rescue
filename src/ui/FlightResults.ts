import type {FlightScore} from '../game/FlightScores';
import type {HudSnapshot} from '../types';

export function dogfightTitle(snap:HudSnapshot){
  if(snap.standings?.rejoin)return 'REJOINING IN '+snap.standings.rejoin+' S';
  if(!snap.duel)return snap.missionState==='victory'?'MISSION ACCOMPLISHED!':snap.impactReason || 'AIRCRAFT LOST';
  if(snap.duel.series){
    const {own,other,complete}=snap.duel.series;
    const title=complete?(own>other?'MATCH WON':'MATCH LOST'):snap.duel.result==='draw'?'ROUND DRAW':snap.missionState==='victory'?'ROUND WON':'ROUND LOST';
    return title+' · '+own+'–'+other;
  }
  if(snap.duel.result==='draw')return 'DUEL DRAW';
  if(snap.duel.result==='cancelled')return 'DUEL INTERRUPTED';
  return snap.missionState==='victory'?'DUEL WON':'DUEL LOST';
}

export function renderStandings(table:HTMLElement,rows:FlightScore[],pilot?:string|null){
  table.hidden=!rows.length;
  const body=table.querySelector('tbody')!;
  body.replaceChildren();
  for(const row of rows){
    const tr=body.insertRow();
    const own=row.id===pilot;
    tr.classList.toggle('own',own);
    tr.insertCell().textContent=row.name+(own?' · You':'');
    tr.insertCell().textContent=String(row.kills);
    tr.insertCell().textContent=String(row.assists);
  }
}
