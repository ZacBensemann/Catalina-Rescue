import {isArenaModelId,type ArenaModelId} from '../../server/weapons.mjs';
import './bot-roster.css';

const labels:Record<ArenaModelId,string>={
  catalina:'Catalina',spitfire:'Spitfire',zero:'Zero',corsair:'Corsair',mustang:'Mustang'
};
const options=Object.entries(labels).map(([id,label])=>`<option value="${id}">${label}</option>`).join('');
const mix:ArenaModelId[]=['spitfire','zero','corsair','mustang','catalina'];

// Keep stable field IDs for controller focus and the lobby's hot-plug restore.
export function botRosterHtml(limit:number,open=false){
  const side=(id:string,label:string)=>`
    <section data-side="${id}" aria-labelledby="bot-${id}-label" hidden>
      <header><strong id="bot-${id}-label">${label}</strong>
        <button type="button" id="bot-${id}-mix" data-fill="mix" aria-label="Mix ${id} aircraft">Mix</button>
        <button type="button" id="bot-${id}-reset" data-fill="reset" aria-label="Reset ${id} aircraft to Catalina">All PBY</button>
      </header>
      <div>${Array.from({length:limit},(_,i)=>`
        <label hidden>${String(i+1).padStart(2,'0')}
          <select id="bot-${id}-${i+1}" aria-label="${label} ${i+1} aircraft">${options}</select>
        </label>`).join('')}</div>
    </section>`;
  return `<details id="bot-roster" hidden ${open?'open':''}>
    <summary id="bot-roster-toggle">Bot aircraft <span></span></summary>
    ${side('enemy','Enemy')}${side('ally','Ally')}
  </details>`;
}

export function bindBotRoster(panel:HTMLDetailsElement){
  function side(id:string){
    const group=panel.querySelector<HTMLElement>(`[data-side="${id}"]`)!;
    const title=group.querySelector('strong')!;
    const fields=Array.from(group.querySelectorAll('select'));
    let count=0;
    for(const button of group.querySelectorAll('button')){
      button.onclick=()=>{
        for(let i=0;i<count;i++)fields[i].value=button.dataset.fill==='mix'?mix[i%mix.length]:'catalina';
        panel.dispatchEvent(new Event('change',{bubbles:true}));
      };
    }
    return (size:number,label:string)=>{
      group.hidden=!size;
      if(size)title.textContent=`${label} · ${size}`;
      if(count!==size)fields.forEach((field,i)=>field.parentElement!.hidden=i>=size);
      count=size;
      return fields.slice(0,size).map(({value})=>isArenaModelId(value)?value:'catalina');
    };
  }
  const enemies=side('enemy'),allies=side('ally');
  const caption=panel.querySelector('summary span')!;
  return (enemyCount:number,allyCount:number,teams:boolean)=>{
    panel.hidden=!enemyCount && !allyCount;
    const enemyModels=enemies(enemyCount,teams?'Blue enemies':'Enemies');
    const allyModels=allies(allyCount,'Red allies');
    const all=[...enemyModels,...allyModels];
    if(all.length)caption.textContent=`${all.length} × ${all.every(v=>v===all[0])?labels[all[0]]:'Mixed'}`;
    return {
      ...(enemyModels.some(v=>v!=='catalina')?{enemyModels}:{}),
      ...(allyModels.some(v=>v!=='catalina')?{allyModels}:{})
    };
  };
}
