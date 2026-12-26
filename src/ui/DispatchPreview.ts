import type {LobbyUI} from './LobbyUI';
import type {DispatchScene} from '../graphics/DispatchScene';
import './dispatch-preview.css';

/** The flight renderer keeps its paused frame. The menu owns its own canvas,
 * with a static fallback until the first 3D frame is ready. */
export function installDispatchPreview(root:HTMLElement,lobby:LobbyUI){
  let scene:DispatchScene|undefined;
  let canvas:HTMLCanvasElement|undefined;
  let previous='',requested=0;
  function release(){
    if(root.classList.contains('scene-ready'))root.classList.remove('scene-ready');
    scene?.dispose();
    scene=undefined;
    canvas?.remove();
    canvas=undefined;
    previous='';
  }
  async function refresh(ticket:number){
    if(!lobby.isVisible() || root.classList.contains('pause-only')){release();return;}
    if(document.hidden || document.querySelector('dialog[open]:not(.room-docked)')){
      scene?.setVisible(false);
      return;
    }
    try{
      const {DispatchScene,previewRegion}=await import('../graphics/DispatchScene');
      if(ticket!==requested || !lobby.isVisible())return;
      const selected={...lobby.previewSelection(),roomDock:root.matches('.solo-browse,.multi-browse') || !!root.querySelector('#crew-link.room-docked')};
      if(!scene){
        canvas=document.createElement('canvas');
        canvas.id='dispatch-scene';
        canvas.setAttribute('aria-hidden','true');
        root.before(canvas);
        scene=new DispatchScene(canvas);
      }
      scene.setVisible(true);
      const key=JSON.stringify(selected);
      if(key!==previous && canvas){
        scene.update(selected);
        previous=key;
        Object.assign(canvas.dataset,{map:previewRegion(selected),
          fjordRoute:selected.fjord?String(selected.fjordRoute):'',skydive:String(!!selected.skydive),model:selected.model,previewSortie:selected.sortie,start:selected.start,rules:selected.rules});
      }
      requestAnimationFrame(()=>{
        if(ticket===requested && scene && lobby.isVisible() && !root.classList.contains('scene-ready'))root.classList.add('scene-ready');
      });
    }catch(error){
      release();
      console.warn('Menu preview unavailable',error);
    }
  }
  function schedule(){
    const ticket=++requested;
    queueMicrotask(()=>{if(ticket===requested)void refresh(ticket);});
  }
  const observer=new MutationObserver(schedule);
  observer.observe(root,{attributes:true,attributeFilter:['class','data-map'],childList:true});
  observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
  root.addEventListener('change',schedule);
  root.addEventListener('flight-selection',schedule);
  root.addEventListener('click',schedule);
  document.addEventListener('visibilitychange',schedule);
  window.addEventListener('settings-close',schedule);
  window.addEventListener('mayday-profile-changed',schedule);
  schedule();
}
