import type {PublicRoom} from '../net/MultiplayerProtocol';
import {pacificMaps,type PacificMap} from '../world/PacificMaps';
import './public-flights.css';

const modes=new Map([
  ['quick','Quick Play'],['ffa','Free-for-all'],['teams','Team battle'],
  ['duel','Duel'],['series','First to 3'],['coop','Co-op'],['free','Free flight'],['deck','Carrier takeoff'],
  ['naval','Naval patrol'],['breakwater','Operation Breakwater'],['coastal','Coastal Strike'],['blackout','Operation Blackout'],['rescue','Rescue crew'],
  ['volcano','Volcanic Evacuation'],['alpine','Mountain Rescue'],['fjord','Fjord Pursuit'],
  ['fire','Aerial Firefighting'],['tag','Air Tag'],['canyon','Canyon Racing'],
  ['flags','Flag Run'],['rotating','Island Hop'],['control','Hold the Sky'],
]);

/** A collapsed directory has no live subscriptions or retained listings. */
export class PublicFlights {
  private readonly toggle:HTMLButtonElement;
  private readonly refresh:HTMLButtonElement;
  private readonly results:HTMLElement;
  private readonly status:HTMLElement;
  private readonly list:HTMLElement;
  private revision=0;

  constructor(root:HTMLElement,private browse:()=>Promise<PublicRoom[]>,private join:(listing:string)=>void){
    const panel=document.createElement('section');
    panel.id='public-flights';
    panel.setAttribute('aria-label','Public flights');
    panel.innerHTML=`
      <div class="public-actions">
        <button type="button" id="public-browse" aria-expanded="false" aria-controls="public-results">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
            <circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18"/>
          </svg>Browse public flights
        </button>
        <button type="button" id="public-refresh" aria-controls="public-results" hidden>Refresh</button>
      </div>
      <div id="public-results" aria-busy="false" hidden>
        <div id="public-status" role="status"></div>
        <ul aria-label="Open flights"></ul>
      </div>`;
    this.toggle=panel.querySelector('#public-browse')!;
    this.refresh=panel.querySelector('#public-refresh')!;
    this.results=panel.querySelector('#public-results')!;
    this.status=panel.querySelector('#public-status')!;
    this.list=panel.querySelector('ul')!;
    this.toggle.onclick=()=>{
      if(!this.results.hidden){this.reset();return;}
      this.toggle.setAttribute('aria-expanded','true');
      this.results.hidden=this.refresh.hidden=false;
      void this.load();
    };
    this.refresh.onclick=()=>{
      if(!this.results.hidden&&this.results.getAttribute('aria-busy')!=='true')void this.load();
    };
    root.append(panel);
  }

  reset(){
    this.revision++;
    if(this.results.contains(document.activeElement)||document.activeElement===this.refresh)this.toggle.focus({preventScroll:true});
    this.results.hidden=this.refresh.hidden=true;
    this.toggle.setAttribute('aria-expanded','false');
    this.results.setAttribute('aria-busy','false');
    this.refresh.removeAttribute('aria-disabled');
    this.status.textContent='';
    this.list.replaceChildren();
  }

  private async load(){
    const revision=++this.revision;
    this.results.setAttribute('aria-busy','true');
    this.refresh.setAttribute('aria-disabled','true');
    this.list.replaceChildren();
    this.status.textContent='Looking for public flights…';
    try{
      const flights=await this.browse();
      if(revision!==this.revision)return;
      const rows=document.createDocumentFragment();
      for(const room of flights){
        if(!room.listing||!Number.isInteger(room.players)||!Number.isInteger(room.capacity)||
          room.players<1||room.players>=room.capacity)continue;
        const row=document.createElement('li');
        const title=document.createElement('strong');
        const info=document.createElement('span');
        const button=document.createElement('button');
        const map=room.map==='milford'?'Milford Sound · NZMF':room.map==='wanaka'?'Wānaka · NZWF':room.map==='queenstown'?'Queenstown · NZQN':room.map==='tasman'?'Tasman · Motueka':
          room.map&&Object.hasOwn(pacificMaps,room.map)?pacificMaps[room.map as PacificMap].name:'';
        const mode=modes.get(room.mode??'');
        const alpineFlight=(room.map==='queenstown'||room.map==='wanaka'||room.map==='milford') && room.mode==='free';
        title.textContent=room.active?(alpineFlight?'Free flight · Live':mode??'In flight'):mode?'In lobby · '+mode:'In lobby';
        info.textContent=(map?map+' · ':'')+room.players+' / '+room.capacity+' pilots';
        button.type='button';
        button.dataset.joinPublic='';
        button.textContent='Join';
        button.setAttribute('aria-label','Join flight '+(rows.childElementCount+1)+', '+title.textContent+', '+info.textContent);
        // Keep the opaque listing out of markup, labels, URLs and error messages.
        const listing=room.listing;
        button.onclick=()=>{if(revision===this.revision)this.join(listing);};
        row.append(title,info,button);
        rows.append(row);
      }
      const n=rows.childElementCount;
      this.status.textContent=n?n+' public flight'+(n===1?'':'s'):'No public flights open. Host a room or refresh to check again.';
      this.list.replaceChildren(rows);
    }catch{
      if(revision!==this.revision)return;
      this.status.textContent='Could not load public flights. Refresh to try again.';
    }finally{
      if(revision===this.revision){
        this.results.setAttribute('aria-busy','false');
        this.refresh.removeAttribute('aria-disabled');
      }
    }
  }
}
