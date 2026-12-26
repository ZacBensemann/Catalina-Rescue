import {arrange, controls, instruments, keys, orientation, position, readLayout,
  type Box, type Control, type Layout, type Orientation, type Placement} from './TouchLayout';
import {viewport} from '../ui/Viewport';
import './touch-editor.css';

const storageKey='mayday.touchLayout.v1.';
const session=new Map<Orientation,Layout>();
const saved=(side:Orientation)=>{
  if(session.has(side))return session.get(side)!;
  try{return readLayout(JSON.parse(localStorage.getItem(storageKey+side)??'{}'));}
  catch{return {};}
};
const change='mayday-touch-layout';

function place(el:HTMLElement,b:Box,p?:Placement,zoom=1){
  el.style.left=b.x/zoom+'px';
  el.style.top=b.y/zoom+'px';
  el.style.width=b.w/zoom+'px';
  el.style.height=b.h/zoom+'px';
  el.style.opacity=String((p?.opacity??100)/100);
  el.style.setProperty('--touch-scale',String((p?.size??100)/100/zoom));
}

/** Apply offsets to the real buttons and stick so pointer capture and
 * multi-touch always use the displayed hit boxes. The original responsive
 * pad is left alone until the pilot saves a layout for this orientation. */
export function bindTouchLayout(pad:HTMLElement,release:()=>void){
  const buttons=keys.map(k=>pad.querySelector<HTMLElement>('[data-control="'+k+'"]')!);
  let last='';
  const sync=()=>{
    const hud=pad.parentElement!;
    const r=hud.getBoundingClientRect();
    if(!r.width || !r.height)return;
    const stamp=[r.width,r.height,hud.clientWidth,hud.clientHeight].join('/');
    if(stamp===last)return;
    last=stamp;
    const layout=saved(orientation(r.width,r.height));
    const active=Object.keys(layout).length>0;
    if(!active && !pad.classList.contains('touch-custom'))return;
    release();
    pad.classList.toggle('touch-custom',active);
    if(!active){
      pad.style.removeProperty('zoom');
      buttons.forEach(btn=>btn.removeAttribute('style'));
      return;
    }
    // The editor uses viewport pixels. Cancel the HUD's text zoom on
    // this layer so the stick cannot slide away from a saved position.
    pad.style.setProperty('zoom',String(hud.clientWidth/r.width));
    const area=pad.getBoundingClientRect();
    if(!area.width || !area.height){last='';return;}
    const boxes=arrange(layout,Math.round(area.width),Math.round(area.height));
    buttons.forEach((btn,i)=>place(btn,boxes[keys[i]],layout[keys[i]],area.width/pad.clientWidth));
  };
  const refresh=()=>{last='';sync();};
  const resize=new ResizeObserver(sync);
  resize.observe(pad.parentElement!);
  resize.observe(pad);
  window.addEventListener(change,refresh);
  window.addEventListener('storage',event=>{
    if(!event.key || event.key.startsWith(storageKey)){
      session.clear();
      refresh();
    }
  });
}

export function editTouchLayout(opener:HTMLButtonElement,report:(message:string)=>void){
  const panel=document.createElement('dialog');
  panel.id='touch-editor';
  panel.setAttribute('aria-labelledby','te-title');
  panel.innerHTML=`
    <header>
      <div class="te-actions">
        <strong id="te-title">Touch layout</strong>
        <span id="te-side"></span>
        <button id="te-reset" type="button">Reset</button>
        <button id="te-cancel" type="button">Cancel</button>
        <button id="te-save" type="button">Save</button>
      </div>
      <div class="te-props">
        <strong id="te-name"></strong>
        <label>Size <output id="te-size-value"></output>
          <input aria-label="Button size" id="te-size" type="range" min="80" max="150" step="5">
        </label>
        <label>Opacity <output id="te-opacity-value"></output>
          <input aria-label="Button opacity" id="te-opacity" type="range" min="35" max="100" step="5">
        </label>
      </div>
    </header>
    <div id="te-area">
      <span id="te-gauges" aria-hidden="true">HUD</span>
      <p id="te-help" role="status">Drag a control to move it. Use arrow keys for fine adjustments.</p>
      ${keys.map(key=>`<button data-control="${key}" type="button" aria-label="${controls[key][0]} position" aria-describedby="te-help">${key==='stick'?'<i></i>':controls[key][1]}</button>`).join('')}
    </div>`;
  document.body.append(panel);
  const el=(id:string)=>panel.querySelector<HTMLElement>('#te-'+id)!;
  const area=el('area');
  const help=el('help');
  const size=el('size') as HTMLInputElement, opacity=el('opacity') as HTMLInputElement;
  const buttons=Object.fromEntries(keys.map(k=>[k,area.querySelector<HTMLButtonElement>('[data-control="'+k+'"]')!])) as Record<Control,HTMLButtonElement>;
  const drafts:Record<Orientation,Layout>={portrait:{...saved('portrait')},landscape:{...saved('landscape')}};
  const touched=new Set<Orientation>();
  const abort=new AbortController();
  const options={signal:abort.signal};
  let side=orientation(viewport.width,viewport.height);
  let active:Control='stick';
  let drag:{id:number,x:number,y:number,key:Control}|undefined;
  let w=0,h=0;
  let boxes:ReturnType<typeof arrange>;
  function select(key:Control){
    active=key;
    const p=drafts[side][key];
    el('name').textContent=controls[key][0];
    size.value=String(p?.size??100);
    opacity.value=String(p?.opacity??100);
    for(const k of keys)buttons[k].setAttribute('aria-pressed',String(k===key));
    el('size-value').textContent=size.value+'%';
    el('opacity-value').textContent=opacity.value+'%';
  }
  function paint(){
    boxes=arrange(drafts[side],w,h);
    for(const k of keys)place(buttons[k],boxes[k],drafts[side][k]);
    select(active);
  }
  function resize(){
    panel.style.width=viewport.width+'px';
    panel.style.height=viewport.height+'px';
    panel.style.top=viewport.top+'px';
    panel.style.left=viewport.left+'px';
    const next=orientation(viewport.width,viewport.height);
    if(side===next && w===area.clientWidth && h===area.clientHeight)return;
    drag=undefined;
    side=next;
    w=area.clientWidth;
    h=area.clientHeight;
    el('side').textContent=side;
    place(el('gauges'),instruments(w,h));
    paint();
  }
  function changePlacement(p:Placement){
    const draft=drafts[side];
    const stable:Layout={};
    for(const key of keys)stable[key]=position(boxes[key],w,h,draft[key]);
    stable[active]=p;
    const snapped=arrange(stable,w,h,active);
    for(const key of keys)stable[key]=position(snapped[key],w,h,stable[key]);
    drafts[side]=stable;
    touched.add(side);
    paint();
    help.textContent='Save keeps your changes on this device.';
  }
  function move(x:number,y:number){
    const b=boxes[active];
    changePlacement(position({...b,x,y},w,h,drafts[side][active]));
  }
  for(const k of keys){
    const button=buttons[k];
    button.onfocus=()=>select(k);
    button.onclick=()=>select(k);
    button.onpointerdown=e=>{
      if(drag || e.button!==0)return;
      e.preventDefault();
      button.focus({preventScroll:true});
      select(k);
      const r=button.getBoundingClientRect();
      try{button.setPointerCapture(e.pointerId);}catch{return;}
      drag={id:e.pointerId,x:e.clientX-r.x,y:e.clientY-r.y,key:k};
    };
    button.onpointermove=e=>{
      if(!drag || drag.id!==e.pointerId || drag.key!==k)return;
      const r=area.getBoundingClientRect();
      const b=boxes[k];
      place(button,{...b,x:Math.min(w-b.w,Math.max(0,e.clientX-r.x-drag.x)),
        y:Math.min(h-b.h,Math.max(0,e.clientY-r.y-drag.y))},drafts[side][k]);
    };
    button.onpointerup=e=>{
      if(!drag || e.pointerId!==drag.id || drag.key!==k)return;
      drag=undefined;
      const {offsetLeft:x,offsetTop:y}=button;
      if(boxes[k].x!==x || boxes[k].y!==y){select(k);move(x,y);}
    };
    button.onlostpointercapture=button.onpointercancel=e=>{
      if(e.pointerId===drag?.id){drag=undefined;paint();}
    };
    button.onkeydown=e=>{
      const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft');
      const dy=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp');
      if(!dx && !dy)return;
      e.preventDefault();
      select(k);
      const amount=e.shiftKey?10:1;
      move(boxes[k].x+dx*amount,boxes[k].y+dy*amount);
    };
  }
  size.oninput=opacity.oninput=()=>{
    changePlacement({...position(boxes[active],w,h),size:Number(size.value),opacity:Number(opacity.value)});
  };
  el('reset').onclick=()=>{
    drafts[side]={};
    touched.add(side);
    paint();
    help.textContent='Default '+side+' controls. Save to confirm.';
  };
  // After a rotated drag, mobile browsers can deliver touchend without a
  // synthetic click. Commit only a release inside the original button.
  const save=el('save');
  save.addEventListener('touchend',event=>{
    if(event.touches.length || event.changedTouches.length!==1 || !event.cancelable)return;
    const finger=event.changedTouches[0];
    if(!save.contains(document.elementFromPoint(finger.clientX,finger.clientY)))return;
    event.preventDefault();
    save.click();
  },{passive:false});
  el('cancel').onclick=()=>panel.close();
  save.onclick=()=>{
    if(!panel.open)return;
    let persistent=true;
    for(const name of touched){
      const layout=drafts[name];
      session.set(name,layout);
      try{
        if(Object.keys(layout).length)localStorage.setItem(storageKey+name,JSON.stringify(layout));
        else localStorage.removeItem(storageKey+name);
      }catch{persistent=false;}
    }
    if(touched.size){
      window.dispatchEvent(new Event(change));
      report(persistent?'Touch layout saved on this device.':'Layout applied for this session. Device storage unavailable.');
    }
    panel.close();
  };
  panel.onkeydown=e=>e.stopPropagation();
  panel.onclose=()=>{
    abort.abort();
    observer.disconnect();
    panel.remove();
    if(opener.closest('dialog[open]'))opener.focus({preventScroll:true});
  };
  const observer=new ResizeObserver(resize);
  observer.observe(area);
  window.visualViewport?.addEventListener('resize',()=>requestAnimationFrame(resize),options);
  window.visualViewport?.addEventListener('scroll',()=>requestAnimationFrame(resize),options);
  window.addEventListener('resize',()=>requestAnimationFrame(resize),options);
  panel.showModal();
  resize();
  buttons.stick.focus({preventScroll:true});
}
