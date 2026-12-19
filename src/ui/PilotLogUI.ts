import {readFlights} from '../game/PilotLog';
import './pilot-log.css';

function duration(seconds:number){
  const total=Math.floor(seconds), minutes=Math.floor(total/60);
  return minutes>=60 ? Math.floor(minutes/60)+'h '+minutes%60+'m'
    : minutes ? minutes+'m '+total%60+'s' : total+'s';
}

export function openPilotLog():void {
  if(document.querySelector('#pilot-log[open]'))return;
  const flights=readFlights();
  const dialog=document.createElement('dialog');
  dialog.id='pilot-log';
  dialog.setAttribute('aria-labelledby','pilot-log-title');
  dialog.innerHTML=`
    <header>
      <div><small>Mayday / Pacific</small><h2 id="pilot-log-title">Pilot logbook</h2></div>
      <button type="button" id="pilot-log-close" autofocus>Close</button>
    </header>
    <div id="pilot-log-scroll" tabindex="0" role="region" aria-label="Flight records">
      <p>Based on your latest 100 flights in this browser.</p>
      <dl id="pilot-log-stats"></dl>
      <h3>Achievements</h3>
      <ul id="pilot-log-awards"></ul>
      <h3>Flight history</h3>
      <ol id="pilot-log-history"></ol>
    </div>`;
  const stats=dialog.querySelector('#pilot-log-stats')!;
  const sum=(key:'seconds'|'kills'|'assists'|'rescued'|'deaths')=>
    flights.reduce((n,row)=>n+row[key],0);
  const totals=[
    ['Flights',flights.length],['Flight time',duration(sum('seconds'))],['Rescues',sum('rescued')],
    ['Kills',sum('kills')],['Assists',sum('assists')],['Deaths',sum('deaths')]
  ];
  for(const [name,value] of totals){
    const item=document.createElement('div');
    const term=document.createElement('dt'),amount=document.createElement('dd');
    term.textContent=String(name);
    amount.textContent=value.toLocaleString();
    item.append(term,amount);
    stats.append(item);
  }
  const awards=dialog.querySelector('#pilot-log-awards')!;
  const milestones=[
    {name:'First flight',goal:'Log one flight',earned:flights.length>0},
    {name:'Wingman',goal:'Earn an assist',earned:sum('assists')>0},
    {name:'Ace',goal:'Score five kills in one flight',earned:flights.some(f=>f.kills>=5)},
    {name:'Lifeline',goal:'Complete a rescue',earned:sum('rescued')>0}
  ];
  for(const {name,goal,earned} of milestones){
    const badge=document.createElement('li');
    badge.classList.toggle('earned',earned);
    const title=document.createElement('strong');
    title.textContent=name;
    badge.append(title,earned?'Earned · '+goal:goal);
    awards.append(badge);
  }

  const history=dialog.querySelector('#pilot-log-history')!;
  if(!flights.length){
    const empty=document.createElement('p');
    empty.id='pilot-log-empty';
    empty.textContent='No flights logged yet. Finish a flight to add your first entry.';
    history.replaceWith(empty);
  }
  const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
  for(const f of flights){
    const row=document.createElement('li');
    const title=document.createElement('strong'),result=document.createElement('b');
    const time=document.createElement('time'),detail=document.createElement('span');
    // Stored strings may come from another version or an edited browser log.
    title.textContent=f.aircraft+' · '+f.mode;
    result.textContent=f.result+' · '+f.score.toLocaleString()+' pts';
    time.dateTime=new Date(f.at).toISOString();
    time.textContent=date.format(f.at)+' · '+duration(f.seconds);
    detail.textContent='Kills '+f.kills+' · Assists '+f.assists+' · Deaths '+f.deaths+' · Rescues '+f.rescued;
    row.append(title,result,time,detail);
    history.append(row);
  }
  dialog.querySelector('#pilot-log-close')!.addEventListener('click',()=>dialog.close());
  // Keep the browser's native Escape and focus behavior without pausing flight.
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);
  dialog.showModal();
}
