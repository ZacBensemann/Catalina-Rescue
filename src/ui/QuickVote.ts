import type {QuickPlayState} from '../../server/playlist.mjs';
import {pacificMaps,readPacificMap} from '../world/PacificMaps';
import {CONTROL_BINDINGS_EVENT,loadControlBindings} from '../input/ControlBindings';
import './quick-vote.css';

export const variantTitle={
  ffa:'Free-for-all',teams:'Team battle',carrier:'Carrier launch',control:'Hold the Sky',hop:'Island Hop'
};
const sky={golden_clear:'Clear',dynamic:'Variable',tropical_squall:'Squall'};

export class QuickVote {
  private readonly root:HTMLElement;
  private readonly clock:HTMLElement;
  private readonly title:HTMLElement;
  private readonly cards:HTMLButtonElement[];
  private blocked=new Set<string>();
  private last='';

  constructor(result:HTMLElement,cast:(choice:number)=>void){
    this.root=result.querySelector('#arena-vote')!;
    this.root.innerHTML=`<header><strong></strong><span id="arena-vote-clock" role="timer"></span></header>
      <div class="vote-grid" hidden></div>`;
    this.clock=this.root.querySelector('#arena-vote-clock')!;
    this.title=this.root.querySelector('strong')!;
    const grid=this.root.querySelector<HTMLElement>('.vote-grid')!;
    this.cards=[0,1,2].map(i=>{
      const card=document.createElement('button');
      card.type='button';
      card.dataset.vote=String(i);
      card.innerHTML=`<span><kbd>${i+1}</kbd><b></b></span><strong></strong><em></em><small></small>`;
      card.onclick=()=>{if(!this.root.hidden && !card.disabled)cast(i);};
      grid.append(card);
      return card;
    });
    const refresh=()=>{
      this.blocked=new Set(Object.values(loadControlBindings().keys));
      this.cards.forEach((card,i)=>{
        const used=this.blocked.has('Digit'+(i+1));
        card.querySelector<HTMLElement>('kbd')!.hidden=used;
        if(used)card.removeAttribute('aria-keyshortcuts');
        else card.setAttribute('aria-keyshortcuts',String(i+1));
      });
    };
    refresh();
    window.addEventListener(CONTROL_BINDINGS_EVENT,refresh);
    result.addEventListener('keydown',e=>{
      if(this.root.hidden || grid.hidden || e.altKey || e.ctrlKey || e.metaKey || e.isComposing)return;
      if(e.code==='Space' || e.code==='Enter'){e.stopPropagation();return;}
      const digit=/^Digit[123]$/.test(e.code);
      if(!digit && !['ArrowLeft','ArrowRight'].includes(e.code) || this.blocked.has(e.code))return;
      e.preventDefault();
      e.stopPropagation();
      if(e.repeat)return;
      const focused=this.cards.indexOf(document.activeElement as HTMLButtonElement);
      const index=digit?Number(e.code.slice(-1))-1:focused<0?0:(focused+(e.code==='ArrowLeft'?2:1))%3;
      this.cards[index].focus({preventScroll:true});
      if(digit)this.cards[index].click();
    });
  }

  update(state?:QuickPlayState,id?:string|null){
    if(!state){
      if(!this.root.hidden)this.root.hidden=true;
      this.last='';
      return;
    }
    const vote=state.vote;
    const choice=id?vote?.ballots[id]:undefined;
    const totals=[0,0,0];
    if(vote)for(const value of Object.values(vote.ballots))totals[value]++;
    const signature=[state.round,vote?.seconds,choice,...totals].join('/');
    if(this.last===signature)return;
    this.root.hidden=false;
    this.last=signature;
    this.root.querySelector<HTMLElement>('.vote-grid')!.hidden=!vote;
    this.clock.textContent=vote?('Launch in '+vote.seconds+'s'):'Round '+state.round;
    if(!vote){this.title.textContent='Voting opens shortly';return;}
    this.title.textContent=choice===undefined?'Vote for the next flight':'Your vote · '+pacificMaps[readPacificMap(vote.options[choice]?.map)].name;
    this.cards.forEach((card,i)=>{
      const option=vote.options[i];
      const map=readPacificMap(option.map);
      const name=pacificMaps[map].name;
      const mode=variantTitle[option.mode];
      const detail=option.model.charAt(0).toUpperCase()+option.model.slice(1)+' · '+sky[option.weather];
      if(card.dataset.map!==map || card.dataset.mode!==option.mode || card.title!==detail){
        card.dataset.map=map;
        card.dataset.mode=option.mode;
        card.title=detail;
        card.querySelector('strong')!.textContent=name;
        card.querySelector('em')!.textContent=mode;
        card.querySelector('small')!.textContent=detail;
      }
      const count=totals[i]+' vote'+(totals[i]===1?'':'s');
      const badge=card.querySelector('b')!;
      if(badge.textContent!==count)badge.textContent=count;
      card.setAttribute('aria-pressed',String(choice===i));
      card.disabled=vote.seconds<=0;
    });
  }
}
