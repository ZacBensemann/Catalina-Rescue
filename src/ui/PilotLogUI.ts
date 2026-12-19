import {readCareer,readFlights} from '../game/PilotLog';
import {careerRank} from '../game/Career';
import {getLivery,liveries,setLivery} from '../game/Livery';
import './pilot-log.css';

function duration(seconds:number){
  const total=Math.floor(seconds), minutes=Math.floor(total/60);
  return minutes>=60 ? Math.floor(minutes/60)+'h '+minutes%60+'m'
    : minutes ? minutes+'m '+total%60+'s' : total+'s';
}

function paintSelector(dialog:HTMLDialogElement,xp:number){
  const current=dialog.querySelector('#pilot-log-current')!;
  const options=dialog.querySelector('#pilot-log-paints')!;
  const hex=(color:number)=>'#'+color.toString(16).padStart(6,'0');
  function refresh(){
    const chosen=getLivery(xp);
    current.textContent=chosen.name;
    for(const button of options.querySelectorAll('button')){
      const selected=chosen.id===button.dataset.livery;
      button.setAttribute('aria-pressed',String(selected));
      if(!button.disabled)button.querySelector('span')!.textContent=selected?'Selected':'Available';
    }
  }
  for(const paint of liveries){
    const button=document.createElement('button');
    button.type='button';
    button.disabled=xp<paint.xp;
    button.dataset.livery=paint.id;
    button.style.setProperty('--paint',hex(paint.primary));
    button.style.setProperty('--stripe',hex(paint.accent));
    const label=document.createElement('strong'),status=document.createElement('span');
    label.textContent=paint.name;
    status.textContent='Unlock at '+paint.xp.toLocaleString()+' XP';
    button.append(label,status);
    button.addEventListener('click',()=>{
      if(setLivery(paint.id,xp))refresh();
    });
    options.append(button);
  }
  refresh();
}

export function openPilotLog():void {
  if(document.querySelector('#pilot-log[open]'))return;
  const flights=readFlights();
  const career=readCareer(),rank=careerRank(career);
  const dialog=document.createElement('dialog');
  dialog.id='pilot-log';
  dialog.setAttribute('aria-labelledby','pilot-log-title');
  dialog.innerHTML=`
    <header>
      <div><small>Mayday / Pacific</small><h2 id="pilot-log-title">Pilot logbook</h2></div>
      <button type="button" id="pilot-log-close" autofocus>Close</button>
    </header>
    <div id="pilot-log-scroll" tabindex="0" role="region" aria-label="Flight records">
      <section aria-label="Pilot rank" id="pilot-log-career">
        <svg viewBox="0 0 88 42" width="76" height="38" aria-hidden="true" fill="currentColor">
          <path d="M0 8h27l2 6H6zm8 9h21v5H14zm9 8h13l3 5H22zM88 8H61l-2 6h23zm-8 9H59v5h15zm-9 8H58l-3 5h11z"/>
          <path d="M44 2l13 6v13q0 11-13 18-13-7-13-18V8z" stroke="currentColor" fill="none" stroke-width="2"/>
          <path d="M44 9l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z"/>
        </svg>
        <div>
          <div class="pilot-rank-line"><strong id="pilot-log-rank"></strong><b id="pilot-log-xp"></b></div>
          <progress aria-label="Rank progress" id="pilot-log-progress" max="1"></progress>
          <p id="pilot-log-next"></p>
        </div>
      </section>
      <details id="pilot-log-paint">
        <summary>Solo paint · <span id="pilot-log-current"></span></summary>
        <p>Applies to your next solo flight. Multiplayer keeps standard markings.</p>
        <div id="pilot-log-paints" role="group" aria-label="Aircraft paint"></div>
      </details>
      <h3>Lifetime totals · This browser</h3>
      <dl id="pilot-log-stats"></dl>
      <h3>Achievements</h3>
      <ul id="pilot-log-awards"></ul>
      <h3>Flight history · Latest 100</h3>
      <ol id="pilot-log-history"></ol>
    </div>`;
  dialog.querySelector('#pilot-log-rank')!.textContent=rank.title;
  dialog.querySelector('#pilot-log-xp')!.textContent=rank.xp.toLocaleString()+' XP';
  dialog.querySelector<HTMLProgressElement>('#pilot-log-progress')!.value=rank.progress;
  dialog.querySelector('#pilot-log-next')!.textContent=rank.nextXp===null
    ? 'Highest rank' : (rank.nextXp-rank.xp).toLocaleString()+' XP to '+rank.nextTitle;
  paintSelector(dialog,rank.xp);
  const stats=dialog.querySelector('#pilot-log-stats')!;
  const totals=[
    ['Flights',career.flights],['Flight time',duration(career.seconds)],['Rescues',career.rescued],
    ['Kills',career.kills],['Assists',career.assists],['Deaths',career.deaths]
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
    {name:'First flight',goal:'Log one flight',earned:career.flights>0},
    {name:'Wingman',goal:'Earn an assist',earned:career.assists>0},
    {name:'Ace',goal:'Score five kills in one flight',earned:career.bestKills>=5},
    {name:'Lifeline',goal:'Complete a rescue',earned:career.rescued>0}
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
