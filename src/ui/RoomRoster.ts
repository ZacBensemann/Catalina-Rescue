import {multiplayer as net} from '../net/MultiplayerClient';
import './room-roster.css';
import {openPlayerActions} from './PlayerActions';

export function playerActionButton(id:string,name:string){
  const button=document.createElement('button');
  button.type='button';
  button.dataset.playerActions=id;
  button.title=net.isHost?'Manage or report '+name:'Report '+name;
  button.setAttribute('aria-label',button.title);
  button.setAttribute('aria-haspopup','dialog');
  button.textContent='•••';
  button.onclick=()=>{
    const person=net.players.find(player=>player.id===id);
    if(person && id!==net.playerId)openPlayerActions(person,net);
  };
  return button;
}

/** Keep the shared lobby in step with Crew's canonical seat and loadout labels. */
export function installRoomRoster(root:HTMLElement){
  const crew=document.getElementById('link-names')!;
  const panel=document.createElement('section');
  panel.id='room-roster';
  panel.setAttribute('aria-label','Squadron');
  const header=document.createElement('header');
  const count=document.createElement('span');
  header.append('Squadron',count);
  const list=document.createElement('ul');
  panel.append(header,list);
  let last='';

  function sync(){
    if(!net.inRoom){
      panel.remove();
      return;
    }
    // Hot-plugging a controller rebuilds the lobby, but Crew survives it.
    if(panel.parentElement!==root)root.append(panel);
    const rows=Array.from(crew.children,row=>({
      id:row.querySelector<HTMLElement>('[data-player-actions]')?.dataset.playerActions,
      host:net.isHost,
      name:row.querySelector('strong')?.textContent??'',
      role:row.querySelector('span')?.textContent??'',
      kit:row.querySelector('[data-kit]')?.textContent??'',
      ready:row.classList.contains('is-ready'),
      self:row.classList.contains('is-me')
    }));
    const key=JSON.stringify(rows);
    if(key===last)return;
    last=key;
    count.textContent=`${rows.filter(p=>p.ready).length} / ${rows.length} ready`;
    const scroll=list.scrollTop,left=list.scrollLeft;
    list.replaceChildren(...rows.map(p=>{
      const row=document.createElement('li');
      row.classList.toggle('self',p.self);
      const name=document.createElement('strong');
      name.textContent=p.name;
      const detail=document.createElement('small');
      detail.textContent=[p.role,p.kit].filter(Boolean).join(' · ');
      const state=document.createElement('em');
      state.textContent=p.ready?'Ready':'Waiting';
      state.classList.toggle('ready',p.ready);
      row.append(name,state,detail);
      if(p.id)row.append(playerActionButton(p.id,p.name));
      return row;
    }));
    list.scrollTop=scroll;
    list.scrollLeft=left;
  }

  new MutationObserver(sync).observe(crew,{childList:true,subtree:true});
  new MutationObserver(sync).observe(root,{childList:true});
  net.on('status',sync);
  sync();
}
