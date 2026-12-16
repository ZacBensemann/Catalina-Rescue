// Mobile browser chrome can shrink the visible area without a window resize.
// Publish one CSS-pixel rectangle for rendering, HUD layout and pointer input.
function measure(){
  const v=window.visualViewport;
  return {
    width: Math.floor(v?.width ?? innerWidth),
    height: Math.floor(v?.height ?? innerHeight),
    left: Math.round(v?.offsetLeft ?? 0),
    top: Math.round(v?.offsetTop ?? 0)
  };
}

export const viewport=measure();

export function watchViewport(resize:()=>void){
  const frame=document.getElementById('flight-screen')!;
  let pending=false;
  function sync(){
    pending=false;
    const next=measure();
    if(next.width<1||next.height<1)return;
    const changed=next.width!==viewport.width || next.height!==viewport.height;
    Object.assign(viewport,next);
    frame.style.width=viewport.width+'px';
    frame.style.height=viewport.height+'px';
    frame.style.left=viewport.left+'px';
    frame.style.top=viewport.top+'px';
    frame.classList.toggle('short-screen',viewport.width>viewport.height && viewport.height<370);
    if(changed)resize();
  }
  function queue(){
    if(!pending)requestAnimationFrame(sync);
    pending=true;
  }
  sync();
  window.visualViewport?.addEventListener('resize',queue);
  window.visualViewport?.addEventListener('scroll',queue);
  window.addEventListener('resize',queue);
  window.addEventListener('pageshow',queue);
  document.addEventListener('fullscreenchange',queue);
}
