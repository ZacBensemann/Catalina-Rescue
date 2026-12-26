import {type Object3D,PerspectiveCamera, Quaternion, Scene, Vector3, Vector4, WebGLRenderer} from 'three';
import {multiplayer as net} from '../net/MultiplayerClient';

import {FrameWindow} from './FrameWindow';

type View='nose'|'rear'|'below';
type Feed={view:View,until:number,next:number,window?:FrameWindow};

// Only render requested seats. Reuse the pilot's WebGL context and encode off the render path.
export class CrewCamera {
  private camera=new PerspectiveCamera(72,16/9,.2,50000);
  private feeds=new Map<string,Feed>();
  private controlsOnly?:string;
  private surfaces=new Map<boolean,CanvasRenderingContext2D>();
  private viewport=new Vector4();
  private busy=false;
  private last=0;
  bomber=false;
  bombTarget?:Vector3;
  bombReady=false;
  bombLeads?:readonly {from:Vector3,to:Vector3,miss:number,seconds:number}[];
  private readonly leadStart=new Vector3();
  private readonly leadEnd=new Vector3();

  // The pilot may be looking away from the ships. Project both ends through
  // the exact downward camera which produced this frame, before JPEG encoding.
  private drawBombLeads(ctx:CanvasRenderingContext2D){
    if(!this.bombLeads?.length)return;
    const w=ctx.canvas.width/2,h=ctx.canvas.height/2;
    const r=w<200 ? 9 : 13;
    ctx.save();
    ctx.textAlign='center';
    ctx.lineWidth=2;
    ctx.lineJoin='round';
    for(const lead of this.bombLeads){
      const end=this.leadEnd.copy(lead.to).project(this.camera);
      if(!(Math.abs(end.z)<=1 && Math.abs(end.x)<1 && Math.abs(end.y)<1))continue;
      const x=end.x*w,y=-end.y*h;
      const drop=this.bombReady && lead.miss<24;
      ctx.fillStyle=ctx.strokeStyle=drop ? '#7bffab' : '#ffcb62';
      const start=this.leadStart.copy(lead.from).project(this.camera);
      if(Math.abs(start.z)<=1){
        const dx=start.x*w-x,dy=-start.y*h-y;
        const distance=Math.hypot(dx,dy);
        if(distance>r+8){
          ctx.save();
          ctx.translate(x,y);
          ctx.rotate(Math.atan2(dy,dx));
          ctx.setLineDash([4,4]);
          ctx.beginPath();
          ctx.moveTo(r+3,0);
          ctx.lineTo(distance,0);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(r+9,-4);ctx.lineTo(r+2,0);ctx.lineTo(r+9,4);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.beginPath();
      ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);
      ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);
      ctx.closePath();ctx.stroke();
      // Leave the centre of the reticle open for spotting the ship.
      const labelY=y+r+15>h-23 ? y-r-6 : y+r+12;
      ctx.fillText(drop?'DROP':'FALL '+lead.seconds.toFixed(1)+'s',
        Math.max(35-w,Math.min(w-35,x)),labelY);
    }
    ctx.restore();
  }
  requestedBelow(){
    if(!this.feeds.size)return false;
    for(const feed of this.feeds.values())if(feed.view==='below' && performance.now()<feed.until)return true;
    return false;
  }

  constructor(){
    net.on('gameEvent',msg=>{
      if(!msg.from)return;
      if(msg.kind==='stationDisplayed'){
        const stamp=msg.data?.stamp;
        if(typeof stamp==='number')this.feeds.get(msg.from)?.window?.displayed(stamp, performance.now());
        return;
      }
      if(msg.kind!=='stationView')return;
      const pilot=net.playerId;
      if(!pilot)return;
      const seats=net.crewSeats(pilot);
      if(msg.from!==seats.gunner && msg.from!==seats.ops)return;
      const view=msg.data?.view;
      if(msg.from===seats.gunner)this.controlsOnly=view==='off'?msg.from:undefined;
      if(view!=='nose' && view!=='rear' && view!=='below'){
        this.feeds.delete(msg.from);
        return;
      }
      const current=this.feeds.get(msg.from);
      const saver=msg.data?.saver===true;
      if(current && current.view===view && !!current.window?.saver===saver){
        current.until=performance.now()+3200;
        return;
      }
      this.feeds.set(msg.from,{view,until:performance.now()+3200,next:0,
        window:msg.data?.feedback===true ? new FrameWindow(saver) : undefined});
    });
    net.on('roomClosed',()=>{this.feeds.clear();this.surfaces.clear();this.controlsOnly=undefined;});
  }

  // Alternating crew quality tiers would reset a shared canvas on every capture.
  private surface(compact:boolean){
    const existing=this.surfaces.get(compact);
    if(existing)return existing;
    const canvas=document.createElement('canvas');
    canvas.width=compact?320:512;
    canvas.height=compact?180:288;
    const ctx=canvas.getContext('2d');
    if(ctx)this.surfaces.set(compact,ctx);
    return ctx;
  }

  private pose(view:View,p:Vector3,q:Quaternion){
    const c=this.camera;
    if(view==='nose')c.position.set(0,.7,-9.6);
    if(view==='rear')c.position.set(0,2.1,9.8);
    if(view==='below')c.position.set(0,-2.1,0);
    if(this.bomber && view!=='below')c.position.set(0,1.63,-1.3);
    c.position.applyQuaternion(q).add(p);
    c.quaternion.copy(q);
    if(view==='rear')c.rotateY(Math.PI);
    if(view==='below'){
      if(this.bombTarget){
        c.up.set(0,0,-1).applyQuaternion(q);
        c.lookAt(this.bombTarget);
      }else c.rotateX(-Math.PI/2);
    }
    c.updateMatrixWorld();
    return c;
  }

  aim(id:string,x:number,y:number,p:Vector3,q:Quaternion,fixed=false){
    const feed=this.feeds.get(id);
    // Controls-only uses a stable forward sight. The pilot can change
    // cameras without redirecting the gunner's burst.
    const stale=feed ? performance.now()>feed.until : this.controlsOnly!==id;
    const view=feed?.view ?? 'nose';
    const c=this.pose(view,p,q);
    const direction=fixed ? new Vector3(0,0,-1).applyQuaternion(q)
      : new Vector3(x,y,.5).unproject(c).sub(c.position).normalize();
    return {origin:c.position.clone(),direction,
      blocked:stale || (fixed && view!=='nose') || (this.bomber && view==='below')};
  }

  capture(renderer:WebGLRenderer,scene:Scene,p:Vector3,q:Quaternion,airframe:Object3D,replay?:PerspectiveCamera,hull?:Object3D){
    if(!this.feeds.size || this.busy || !net.playerId || net.congested())return;
    const now=performance.now();
    if(now-this.last<32)return;
    const seats=net.crewSeats(net.playerId);
    // Service the oldest due camera first so a slow pilot GPU cannot starve seat two.
    let due:Feed|undefined;
    for(const [id,feed] of this.feeds){
      if(now>feed.until || (seats.gunner!==id && seats.ops!==id)){
        this.feeds.delete(id);
        continue;
      }
      if(feed.window && !feed.window.available(now))continue;
      if(feed.next<=now && (!due || feed.next<due.next))due=feed;
    }
    if(!due)return;
    // At the waterline the belly lens is submerged. Give Ops a view of
    // the bilge outlets without changing the gunner's shot origin.
    const hullView=!!hull && !replay && due.view==='below' && this.feeds.get(seats.ops??'')===due;
    const compact=!!due.window?.compact;
    const viewers=new Map<string,Feed>();
    for(const [id,feed] of this.feeds){
      if(hull && !replay && due.view==='below' && (id===seats.ops)!==hullView)continue;
      if(feed.view!==due.view || !!feed.window?.compact!==compact || feed.next>now ||
          (feed.window && !feed.window.available(now)))continue;
      viewers.set(id,feed);
      feed.next=now+(feed.window?.intervalMs??65);
    }
    this.last=now;
    const canvas=renderer.domElement;
    const ctx=this.surface(compact);
    if(!ctx)return;
    const {width,height}=ctx.canvas;
    const scale=Math.min(1,canvas.width/width,canvas.height/height);
    const w=Math.floor(width*scale),h=Math.floor(height*scale);
    const ratio=renderer.getPixelRatio();
    renderer.getViewport(this.viewport);
    const shadows=renderer.shadowMap.autoUpdate;
    const target=renderer.getRenderTarget();
    const visible=airframe.visible,originalHull=hull?.visible;
    try{
      // Keep the pilot's turret and cockpit out of the remote sight.
      airframe.visible=hullView;
      if(hullView && hull){
        hull.visible=true;
        this.camera.position.set(13,9,18).applyQuaternion(q).add(p);
        this.camera.up.set(0,1,0);
        this.camera.lookAt(p);
        this.camera.updateMatrixWorld();
      }
      renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(null);
      renderer.setViewport(0,0,w/ratio,h/ratio);
      if(replay){
        this.camera.position.copy(replay.position);
        this.camera.quaternion.copy(replay.quaternion);
        this.camera.updateMatrixWorld();
      }
      renderer.render(scene,replay || hullView?this.camera:this.pose(due.view,p,q));
      ctx.drawImage(canvas,0,canvas.height-h,w,h,0,0,width,height);
      if(this.bomber && !replay){
        ctx.save();
        ctx.translate(width/2,height/2);
        ctx.strokeStyle='#ffdc86';
        ctx.fillStyle='#ffdc86';
        ctx.shadowColor='#000';
        ctx.shadowBlur=3;
        ctx.lineWidth=1.5;
        ctx.font='bold 11px monospace';
        if(due.view==='below' && this.bombTarget){
          ctx.beginPath();
          ctx.arc(0,0,14,0,Math.PI*2);
          ctx.moveTo(-28,0);ctx.lineTo(28,0);
          ctx.moveTo(0,-28);ctx.lineTo(0,28);
          ctx.stroke();
          ctx.fillText('SEA LEVEL IMPACT',10-width/2,height/2-10);
          this.drawBombLeads(ctx);
        }else if(due.view!=='below'){
          ctx.setLineDash([6,5]);
          ctx.beginPath();ctx.moveTo(-width/2,0);ctx.lineTo(width/2,0);ctx.stroke();
          ctx.fillText('FIRE ABOVE LINE',10-width/2,15);
        }
        ctx.restore();
      }
    }finally{
      airframe.visible=visible;
      if(hull && originalHull!==undefined)hull.visible=originalHull;
      renderer.setViewport(this.viewport);
      renderer.setRenderTarget(target);
      renderer.shadowMap.autoUpdate=shadows;
    }
    this.busy=true;
    const view=due.view;
    ctx.canvas.toBlob(blob=>{
      if(!blob || blob.size>120000){this.busy=false;return;}
      const reader=new FileReader();
      reader.onloadend=()=>{
        this.busy=false;
        const active=net.playerId && net.crewSeats(net.playerId);
        if(!active || performance.now()-now>250)return;
        for(const [id,feed] of viewers){
          if((active.gunner===id || active.ops===id) && this.feeds.get(id)===feed &&
              net.sendGameEvent('stationFrame',{view,image:reader.result,stamp:now,roundTripMs:feed.window?.roundTripMs},id)){
            feed.window?.sent(now);
          }
        }
      };
      reader.readAsDataURL(blob);
    },'image/jpeg',.54);
  }
}
