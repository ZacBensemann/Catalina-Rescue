import type {LapTrace,TrialHud} from '../game/CircuitTrial';
import {lapBounds,lapPoint} from '../game/LapPlayback.ts';

type Replay=NonNullable<TrialHud['replay']>;
type Point={x:number,y:number};
type Gate=Point & {label:Point,ms:number};
const mint='#83f5d2',amber='#ffc064',ink='#061b28';
const tau=2*Math.PI;
const squared=(a:Point,b:Point)=>(a.x-b.x)**2+(a.y-b.y)**2;

function disc(c:CanvasRenderingContext2D,p:Point,r:number,fill:string,stroke:string){
  c.beginPath();
  c.arc(p.x,p.y,r,0,tau);
  c.fillStyle=fill;
  c.fill();
  c.strokeStyle=stroke;
  c.stroke();
}

/** North up. Rebuild the graticule, tracks and label placement only on resize.
 * Playback is a direct time lookup, so seeking backwards needs no trail reset. */
export class LapChart {
  private readonly plate=document.createElement('canvas');
  private readonly ctx:CanvasRenderingContext2D;
  private readonly traces:LapTrace[];
  private readonly bounds:ReturnType<typeof lapBounds>;
  private readonly canvas:HTMLCanvasElement;
  private gates:Gate[]=[];
  private scale=1;
  private ox=0;
  private oy=0;
  private w=0;
  private h=0;
  private ratio=0;

  constructor(canvas:HTMLCanvasElement,replay:Replay){
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d')!;
    this.traces=replay.best===replay.run?[replay.best]:[replay.best,replay.run];
    this.bounds=lapBounds(this.traces);
  }

  private point(trace:LapTrace,ms:number){
    const {x,z,heading}=lapPoint(trace,ms);
    return {x:this.ox+x*this.scale,y:this.oy+z*this.scale,heading};
  }

  private layout(w:number,h:number,ratio:number){
    this.w=w;
    this.h=h;
    this.ratio=ratio;
    this.canvas.width=this.plate.width=Math.round(w*ratio);
    this.canvas.height=this.plate.height=Math.round(h*ratio);
    const c=this.plate.getContext('2d')!;
    c.setTransform(ratio,0,0,ratio,0,0);
    const {minX,maxX,minZ,maxZ}=this.bounds;
    this.scale=Math.min((w-64)/Math.max(1,maxX-minX),(h-56)/Math.max(1,maxZ-minZ));
    this.ox=(w-(minX+maxX)*this.scale)/2;
    this.oy=(h-(minZ+maxZ)*this.scale)/2;
    const bg=c.createLinearGradient(0,0,w,h);
    bg.addColorStop(0,'#071c2c');
    bg.addColorStop(.6,'#103345');
    bg.addColorStop(1,'#071c29');
    c.fillStyle=bg;
    c.fillRect(0,0,w,h);
    const metres=[1,2,5,10,20,50,100,200,500,1000,2000,5000].find(m=>m*this.scale>=30)??10000;
    const grid=metres*this.scale;
    c.lineWidth=1;
    c.beginPath();
    for(let x=this.ox%grid;x<w;x+=grid){c.moveTo(x,0);c.lineTo(x,h);}
    for(let y=this.oy%grid;y<h;y+=grid){c.moveTo(0,y);c.lineTo(w,y);}
    c.strokeStyle='#81b6ce23';
    c.stroke();

    // Reserve opposite corners for orientation and a one-cell scale bar.
    c.fillStyle='#b5ccd6';
    c.font='700 11px system-ui';
    c.textAlign='center';
    c.fillText('N',16,15);
    c.beginPath();c.moveTo(16,18);c.lineTo(22,33);c.lineTo(16,29);c.lineTo(10,33);c.fill();
    const bar=Math.min(grid,w*.26);
    c.textAlign='right';
    c.fillText(Math.round(bar/this.scale)+' m',w-11,h-17);
    c.beginPath();
    c.moveTo(w-11-bar,h-13);c.lineTo(w-11-bar,h-9);
    c.lineTo(w-11,h-9);c.lineTo(w-11,h-13);
    c.strokeStyle='#b5ccd6';c.stroke();

    const track:Point[]=[];
    for(let i=this.traces.length-1;i>=0;i--){
      const trace=this.traces[i];
      c.beginPath();
      c.lineJoin='round';
      for(const pose of trace.poses){
        const p=this.point(trace,pose[0]);
        c.lineTo(p.x,p.y);
        if(!track.length || squared(p,track[track.length-1])>9)track.push(p);
      }
      c.strokeStyle=i?'#ffc06485':'#80c5c7c9';
      c.lineWidth=i?1.4:2;
      c.setLineDash(i?[4,4]:[]);
      c.stroke();
    }
    c.setLineDash([]);
    const best=this.traces[0];
    this.gates=best.times.map(ms=>({...this.point(best,ms),ms,label:{x:0,y:0}}));
    // Try outward positions first, then longer leaders around hairpins.
    for(let i=0;i<this.gates.length;i++){
      const g=this.gates[i];
      const outward=Math.atan2(g.y-h/2,g.x-w/2);
      let score=Infinity;
      for(const length of [17,26,36])for(let j=0;j<16;j++){
        const angle=outward+tau*j/16;
        const p={x:g.x+length*Math.cos(angle),y:g.y+length*Math.sin(angle)};
        if(p.x<11 || p.x>w-11 || p.y<11 || p.y>h-11 ||
          (p.x<33 && p.y<43) || (p.x>w-bar-24 && p.y>h-37))continue;
        let cost=length+5*(1-Math.cos(angle-outward));
        for(let k=0;k<this.gates.length;k++){
          if(squared(p,this.gates[k])<196)cost+=120;
          if(k<i && squared(p,this.gates[k].label)<420)cost+=500;
        }
        if(track.some(q=>squared(p,q)<130))cost+=65;
        if(cost<score){score=cost;g.label=p;}
      }
      c.strokeStyle='#98bdca88';
      c.lineWidth=1;
      c.beginPath();c.moveTo(g.x,g.y);c.lineTo(g.label.x,g.label.y);c.stroke();
    }
  }

  private trail(trace:LapTrace,ms:number,color:string){
    const c=this.ctx;
    const end=Math.min(ms,trace.times[trace.times.length-1]);
    const span=Math.min(end,4500);
    c.lineCap='round';
    c.strokeStyle=color;
    let prev=this.point(trace,end-span);
    for(let i=1;i<=24;i++){
      const next=this.point(trace,end-span+span*i/24);
      c.globalAlpha=i/24;
      c.lineWidth=1+i/11;
      c.beginPath();c.moveTo(prev.x,prev.y);c.lineTo(next.x,next.y);c.stroke();
      prev=next;
    }
    c.globalAlpha=1;
    return prev;
  }

  draw(ms:number):void{
    const {clientWidth:w,clientHeight:h}=this.canvas;
    if(w<100 || h<80)return;
    const ratio=Math.min(3,window.devicePixelRatio||1);
    if(w!==this.w || h!==this.h || this.ratio!==ratio)this.layout(w,h,ratio);
    const c=this.ctx;
    c.setTransform(1,0,0,1,0,0);
    c.drawImage(this.plate,0,0);
    c.setTransform(ratio,0,0,ratio,0,0);
    const [best,run]=this.traces;
    const other=run && this.trail(run,ms,amber);
    const plane=this.trail(best,ms,mint);
    c.font='bold 11px system-ui';
    c.textAlign='center';c.textBaseline='middle';
    c.lineWidth=1.4;
    for(let i=0;i<this.gates.length;i++){
      const gate=this.gates[i],tint=ms>=gate.ms?mint:'#c3d6e2';
      disc(c,gate,3,ink,tint);
      disc(c,gate.label,8.8,ink,tint);
      c.fillStyle=tint;
      c.fillText(String(i+1),gate.label.x,gate.label.y+.5);
    }
    c.lineWidth=2;
    if(other){
      // A shared start or a close overtake should still show both pilots.
      if(squared(other,plane)<100)disc(c,other,8,amber,ink);
      else disc(c,other,5.5,amber,ink);
    }
    c.save();
    c.translate(plane.x,plane.y);
    c.rotate(plane.heading);
    c.beginPath();
    c.moveTo(0,-11);c.lineTo(2,-8);c.lineTo(2,-4);
    c.lineTo(11,0);c.lineTo(11,3);c.lineTo(2,1);
    c.lineTo(1,6);c.lineTo(5,8);c.lineTo(5,10);c.lineTo(0,9);
    c.lineTo(-5,10);c.lineTo(-5,8);c.lineTo(-1,6);
    c.lineTo(-2,1);c.lineTo(-11,3);c.lineTo(-11,0);
    c.lineTo(-2,-4);c.lineTo(-2,-8);c.closePath();
    c.strokeStyle=ink;c.stroke();c.fillStyle=mint;c.fill();
    c.restore();
  }
}
