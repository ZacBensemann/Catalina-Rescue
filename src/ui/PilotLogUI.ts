import {readCareer,readFlights} from '../game/PilotLog';
import {careerRank} from '../game/Career';
import {getLivery,liveries,setLivery} from '../game/Livery';
import {paintPreview} from './PaintPreview';
import {serviceAwards,type ServiceRecord} from '../game/ServiceRecord.ts';
import {serviceMedal} from './ServiceMedals';
import './pilot-log.css';
import {mountProfiles, refreshProfileStorage} from './PilotProfiles';
import './pilot-profiles.css';

function duration(seconds:number){
  const total=Math.floor(seconds), minutes=Math.floor(total/60);
  return minutes>=60 ? Math.floor(minutes/60)+'h '+minutes%60+'m'
    : minutes ? minutes+'m '+total%60+'s' : total+'s';
}

function servicePanel(record?:ServiceRecord){
  const earned=new Set(record?.awards);
  const low=record?.lowMetres??0;
  const pending=serviceAwards.filter(a=>!earned.has(a.id));
  const next=(low>0 && pending.find(a=>a.id==='low')) || pending[0];
  const panel=document.createElement('details');
  panel.id='pilot-log-service';
  panel.innerHTML=`
    <summary>Service medals · <span id="service-count"></span></summary>
    <dl class="service-stats">
      <div><dt>Below 30 m</dt><dd id="service-low"></dd>
        <progress aria-label="Low flight distance" id="service-progress" max="10000"></progress>
      </div>
      <div><dt>Safe landings</dt><dd id="service-landings"></dd></div>
      <div><dt>Peak altitude</dt><dd id="service-peak"></dd></div>
    </dl>
    <p id="service-next"></p>
    <ul id="service-awards" aria-label="Medal requirements"></ul>`;
  panel.querySelector('#service-count')!.textContent=(serviceAwards.length-pending.length)+' / '+serviceAwards.length+' earned';
  // Truncate partial kilometres so a near miss cannot display as 10/10.
  const km=Math.floor(Math.min(low,10000)/10)/100;
  const distance=km.toLocaleString()+' / 10 km';
  panel.querySelector('#service-low')!.textContent=distance;
  const progress=panel.querySelector<HTMLProgressElement>('#service-progress')!;
  progress.value=low;
  progress.setAttribute('aria-valuetext',distance+' below 30 metres above ground or water');
  panel.querySelector('#service-landings')!.textContent=(record?.landings??0).toLocaleString();
  panel.querySelector('#service-peak')!.textContent=Math.floor(record?.peakMetres??0).toLocaleString()+' m ASL';
  panel.querySelector('#service-next')!.textContent=next?'Next goal · '+next.name+' — '+next.goal:'All service medals earned.';
  const list=panel.querySelector('#service-awards')!;
  for(const {id,name,goal} of serviceAwards){
    const won=earned.has(id);
    const item=document.createElement('li');
    item.dataset.award=id;
    item.dataset.earned=String(won);
    const copy=document.createElement('div');
    const title=document.createElement('strong'),status=document.createElement('span');
    title.textContent=name;
    status.textContent=won?'Earned':'Locked';
    copy.append(status,title,goal);
    item.append(serviceMedal(id,won),copy);
    list.append(item);
  }
  return panel;
}

function flightMedals(row:HTMLElement,record:ServiceRecord|undefined,reachedLow:boolean){
  if(!record?.awards?.length && !reachedLow)return;
  // Keep up to 100 history rows lightweight. Full-size art lives in the case.
  const medals=document.createElement('div');
  medals.className='flight-medals';
  medals.setAttribute('role','group');
  medals.setAttribute('aria-label','Medals earned on this flight');
  for(const {id,name} of serviceAwards){
    if(id==='low' ? !reachedLow : !record?.awards?.includes(id))continue;
    const label=document.createElement('span');
    label.dataset.award=id;
    label.textContent=name;
    medals.append(label);
  }
  if(medals.childElementCount)row.append(medals);
}

function paintSelector(dialog:HTMLDialogElement,xp:number){
  const current=dialog.querySelector('#pilot-log-current')!;
  const options=dialog.querySelector('#pilot-log-paints')!;
  const preview=dialog.querySelector<HTMLElement>('#pilot-log-preview')!;
  const caption=dialog.querySelector('#pilot-log-caption')!;
  const panel=dialog.querySelector<HTMLDetailsElement>('#pilot-log-paint')!;
  const hex=(color:number)=>'#'+color.toString(16).padStart(6,'0');
  let chosen=getLivery(xp);
  let index=liveries.indexOf(chosen);
  function show(position:number){
    index=(position+liveries.length)%liveries.length;
    const paint=liveries[index];
    if(preview.dataset.preview!==paint.id){
      preview.innerHTML=paintPreview(paint);
      preview.dataset.preview=paint.id;
    }
    const status=paint.xp>xp?'Unlock at '+paint.xp.toLocaleString()+' XP'
      : paint.id===chosen.id?'Selected':'Available';
    caption.textContent=paint.name+' · '+status;
  }
  // Browsing is independent of the saved selection, including locked colours.
  dialog.querySelector('#pilot-log-prev')!.addEventListener('click',()=>show(index-1));
  dialog.querySelector('#pilot-log-next-paint')!.addEventListener('click',()=>show(index+1));
  panel.addEventListener('toggle',()=>{
    if(panel.open)show(liveries.indexOf(chosen));
  });
  function refresh(){
    current.textContent=chosen.name;
    if(panel.open)show(liveries.indexOf(chosen));
    for(const button of options.querySelectorAll('button')){
      const selected=chosen.id===button.dataset.livery;
      button.setAttribute('aria-pressed',String(selected));
      if(!button.disabled)button.querySelector('span')!.textContent=selected?'Selected':'Available';
    }
  }
  for(const [position,paint] of liveries.entries()){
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
    button.addEventListener('pointerenter',event=>{
      if(event.pointerType!=='touch')show(position);
    });
    button.addEventListener('focus',()=>show(position));
    button.addEventListener('click',()=>{
      if(setLivery(paint.id,xp)){
        refreshProfileStorage(dialog);
        chosen=paint;
        refresh();
      }
    });
    options.append(button);
  }
  refresh();
}

export function openPilotLog(locked:()=>boolean):void {
  if(document.querySelector('#pilot-log[open]'))return;
  const opener=document.activeElement;
  const dialog=document.createElement('dialog');
  dialog.id='pilot-log';
  dialog.setAttribute('aria-labelledby','pilot-log-title');
  function render(){
    const flights=readFlights();
    const career=readCareer(),rank=careerRank(career);
    dialog.innerHTML=`
      <header>
        <div><small>Mayday / Pacific</small><h2 id="pilot-log-title">Pilot logbook</h2></div>
        <button type="button" id="pilot-log-close" autofocus>Close</button>
      </header>
      <div id="pilot-log-scroll" tabindex="0" role="region" aria-label="Flight records">
        <section id="pilot-log-profiles" aria-label="Pilot profiles"></section>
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
          <summary>Aircraft paint · <span id="pilot-log-current"></span></summary>
          <p>Your paint takes effect on your next flight. Other pilots see it in co-op and arena battles.</p>
          <div id="pilot-log-hangar">
            <div id="pilot-log-viewer">
              <div id="pilot-log-preview"></div>
              <div id="pilot-log-browse" role="group" aria-label="Preview paint">
                <button type="button" id="pilot-log-prev" aria-label="Preview previous paint">‹</button>
                <span id="pilot-log-caption" aria-live="polite" aria-atomic="true"></span>
                <button type="button" id="pilot-log-next-paint" aria-label="Preview next paint">›</button>
              </div>
            </div>
            <div id="pilot-log-paints" role="group" aria-label="Aircraft paint"></div>
          </div>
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
    dialog.querySelector('#pilot-log-paint')!.after(servicePanel(career.service));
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
    // History is newest first. Walk back from the lifetime total (which
    // includes archived flights) to locate the single 10 km crossing.
    let lowTotal=career.service?.lowMetres??0;
    for(const f of flights){
      const row=document.createElement('li');
      const title=document.createElement('strong'),result=document.createElement('b');
      const time=document.createElement('time'),detail=document.createElement('span');
      // Stored strings may come from another version or an edited browser log.
      title.textContent=f.aircraft+' · '+f.mode;
      result.textContent=f.result+' · '+f.score.toLocaleString()+' pts';
      time.dateTime=new Date(f.at).toISOString();
      time.textContent=date.format(f.at)+' · '+duration(f.seconds);
      const objective=f.captures===undefined?'Rescues '+f.rescued:'Captures '+f.captures+(f.rescued?' · Rescues '+f.rescued:'');
      detail.textContent='Kills '+f.kills+' · Assists '+f.assists+' · Deaths '+f.deaths+' · '+objective;
      row.append(title,result,time,detail);
      const prior=lowTotal-(f.service?.lowMetres??0);
      flightMedals(row,f.service,lowTotal>=10000 && prior<10000);
      lowTotal=prior;
      history.append(row);
    }
    dialog.querySelector('#pilot-log-close')!.addEventListener('click',()=>dialog.close());
    mountProfiles(dialog.querySelector<HTMLElement>('#pilot-log-profiles')!,()=>{
      window.dispatchEvent(new Event('mayday-profile-changed'));
      render();
      dialog.querySelector<HTMLSelectElement>('#profile-select')?.focus();
    },locked);
  }
  render();
  // Keep the browser's native Escape and focus behavior without pausing flight.
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  dialog.addEventListener('close',()=>{
    dialog.remove();
    if(!opener?.isConnected && document.activeElement===document.body){
      document.querySelector<HTMLButtonElement>('#btn-pilot-log')?.focus();
    }
  },{once:true});
  document.body.append(dialog);
  dialog.showModal();
}
