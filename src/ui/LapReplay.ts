import {raceTime,type TrialHud} from '../game/CircuitTrial';
import {lapPoint,reviewLeg} from '../game/LapPlayback';
import {LapChart} from './LapChart';
import './lap-replay.css';

export function lapReplay(replay:NonNullable<TrialHud['replay']>,names?:string[]){
  const canyon=!!names;
  const landmark=canyon?'Arch':'Gate',kind=canyon?'run':'lap';
  const {best,run}=replay;
  const gates=best.times;
  const finish=gates[gates.length-1];
  const duration=Math.max(finish,run.times[run.times.length-1]);
  const root=document.createElement('details');
  root.className='lap-replay';
  root.innerHTML=`
    <summary>Replay personal best · ${raceTime(finish)}</summary>
    <div class="lap-key"><span class="best">Best ${kind}</span>${best===run?'':`<span class="run">This ${kind}</span>`}</div>
    <canvas role="img" aria-label="Flight path viewed from above with numbered ${canyon?'arches':'gates'}"></canvas>
    <div class="lap-readout"><span></span><span></span><span></span></div>
    <input type="range" aria-label="Replay time" min="0" max="${duration}" step="1" data-pad-step="1000" value="0">
    <div class="lap-buttons">
      <button type="button" aria-label="Previous ${landmark.toLowerCase()}">|‹</button>
      <button type="button">Play</button>
      <button type="button" aria-label="Next ${landmark.toLowerCase()}">›|</button>
      <button type="button" aria-label="Playback speed">4×</button>
    </div>`;
  const [back,play,next,speed]=root.querySelectorAll('button');
  const [gate,alt,clock]=root.querySelectorAll<HTMLElement>('.lap-readout span');
  const slider=root.querySelector('input')!;
  const canvas=root.querySelector('canvas')!;
  const chart=new LapChart(canvas,replay);
  let ms=0,rate=4,frame=0,last=0;
  function render(){
    chart.draw(ms);
    const p=lapPoint(best,ms);
    gate.textContent=landmark+' '+p.gate+'/'+gates.length;
    alt.textContent=Math.round(p.y)+' m · '+Math.round(p.speed*1.94384)+' kt';
    clock.textContent=raceTime(ms);
    slider.value=String(ms);
    slider.setAttribute('aria-valuetext',clock.textContent);
    if((ms===0 && document.activeElement===back)||(ms>=finish && document.activeElement===next))play.focus({preventScroll:true});
    back.disabled=ms===0;
    next.disabled=ms>=finish;
  }
  function stop(){
    if(frame)cancelAnimationFrame(frame);
    frame=0;
    play.textContent=ms===duration?'Replay':'Play';
  }
  function tick(now:number){
    if(!root.open || !canvas.getClientRects().length){stop();return;}
    if(now-last>=32){
      ms=Math.min(duration,ms+Math.round(Math.min(100,now-last)*rate));
      last=now;
      render();
    }
    if(ms===duration)stop();
    else frame=requestAnimationFrame(tick);
  }
  function seek(t:number){
    ms=t;
    stop();
    render();
  }
  const review=best!==run && names?reviewLeg(run.times,best.times):undefined;
  if(review && names){
    const jump=document.createElement('button');
    jump.type='button';
    jump.className='lap-review';
    jump.textContent='Review arch '+(review.index+1)+' · '+names[review.index]+' · '+
      (review.lost/1000).toFixed(2)+' s lost';
    jump.onclick=()=>{
      seek(review.from);
      play.focus({preventScroll:true});
      play.parentElement!.scrollIntoView({block:'nearest'});
      play.click();
    };
    canvas.before(jump);
  }
  slider.oninput=()=>seek(slider.valueAsNumber);
  slider.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();
      seek(Math.max(0,Math.min(duration,ms+(e.key==='ArrowLeft'?-1000:1000))));
    }
  };
  back.onclick=()=>seek(gates.reduce((t,v)=>v<ms?v:t,0));
  next.onclick=()=>seek(gates.find(v=>v>ms)??finish);
  speed.onclick=()=>{
    rate=rate===8?1:rate*2;
    speed.textContent=rate+'×';
  };
  play.onclick=()=>{
    if(frame){stop();return;}
    if(ms===duration)seek(0);
    play.textContent='Pause';
    last=performance.now();
    frame=requestAnimationFrame(tick);
  };
  root.onkeydown=e=>{if(e.key===' '||e.key==='Enter')e.stopPropagation();};
  const observer=new ResizeObserver(()=>{if(root.open)render();});
  root.ontoggle=()=>{
    if(root.open && root.isConnected){
      observer.observe(canvas);
      render();
      root.scrollIntoView({block:'nearest'});
    }else{
      observer.disconnect();
      stop();
    }
  };
  return root;
}
