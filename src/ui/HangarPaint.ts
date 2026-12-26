import {liveries, liverySessionOnly, setLivery, type Livery} from '../game/Livery';
import {activeProfile} from '../game/Profiles';
import './hangar-paint.css';

const hex=(value:number)=>'#'+value.toString(16).padStart(6,'0');

/** One local preview per open dialog. Only Apply writes the pilot's selection. */
export function bindHangarPaint(dialog:HTMLDialogElement, paint:Livery, xp:number, preview:(p:Livery)=>void):void {
  const pilotId=activeProfile().id;
  const panel=dialog.querySelector<HTMLElement>('.hangar-finish')!;
  panel.setAttribute('role','group');
  panel.setAttribute('aria-label','Aircraft paint for solo, co-op and arena flights');
  panel.innerHTML=`
    <button type="button" id="hangar-paint-next" aria-label="Preview next paint" aria-describedby="hangar-paint-state"
      title="Preview next paint for solo, co-op and arena flights">
      <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
        <path d="M14 2a12 12 0 0 0 0 24c4 0 4-3 3-5s0-4 3-4h2c6 0 4-15-8-15Z"
          fill="var(--paint-base)" stroke="#f9edcf" stroke-width="1.5"/>
        <g fill="var(--paint-accent)">
          <circle cx="7.5" cy="14" r="2"/><circle cx="11" cy="8" r="2"/><circle cx="18" cy="9" r="2"/>
        </g>
      </svg>
      <span>Paint<strong id="hangar-paint"></strong></span>
      <svg width="12" height="16" viewBox="0 0 12 16" aria-hidden="true" focusable="false">
        <path d="m3 2 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2"/>
      </svg>
    </button>
    <button type="button" id="hangar-apply" aria-describedby="hangar-paint-state">
      <svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true" focusable="false">
        <path d="M3.5 7V5a3.5 3.5 0 0 1 7 0v2M2 7h10v8H2Z" fill="none" stroke="currentColor" stroke-width="1.5"/>
      </svg>
      <span></span>
    </button>
    <span id="hangar-paint-state" role="status" aria-atomic="true"></span>`;
  const next=panel.querySelector<HTMLButtonElement>('#hangar-paint-next')!;
  const name=next.querySelector('strong')!;
  const apply=panel.querySelector<HTMLButtonElement>('#hangar-apply')!;
  const label=apply.querySelector('span')!;
  const status=panel.querySelector<HTMLElement>('#hangar-paint-state')!;
  let equipped=paint.id, current=paint;
  function refresh(){
    const active=current.id===equipped;
    const locked=!Number.isFinite(xp) || xp<current.xp;
    const temporary=active && liverySessionOnly(pilotId);
    name.textContent=current.name;
    next.style.setProperty('--paint-base',hex(current.primary));
    next.style.setProperty('--paint-accent',hex(current.accent));
    apply.disabled=active || locked;
    apply.dataset.state=active?'equipped':locked?'locked':'available';
    apply.toggleAttribute('data-temporary',temporary);
    label.textContent=active?'Equipped':locked?current.xp+' XP':'Apply';
    const state=active?'Equipped':locked?'Locked until '+current.xp+' XP':'Preview';
    status.textContent=[current.name,state,'Solo, co-op and arena',...(temporary?['This tab only']:[])].join(' · ');
    apply.title=apply.disabled?status.textContent:'Use '+current.name+' on your next solo, co-op or arena flight';
  }
  next.onclick=()=>{
    current=liveries[(liveries.findIndex(p=>p.id===current.id)+1)%liveries.length];
    refresh();
    preview(current);
  };
  apply.onclick=()=>{
    if(apply.disabled || !setLivery(current.id,xp,pilotId))return;
    equipped=current.id;
    // Keep keyboard and controller navigation inside the group on disable.
    if(document.activeElement===apply)next.focus({preventScroll:true});
    refresh();
  };
  refresh();
}
