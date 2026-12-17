import {type Object3D,PerspectiveCamera, Quaternion, Scene, Vector3, Vector4, WebGLRenderer} from 'three';
import {multiplayer as net} from '../net/MultiplayerClient';

import {FrameWindow} from './FrameWindow';

type View='nose'|'rear'|'below';
type Feed={view:View,until:number,next:number,window?:FrameWindow};

// Only render requested seats. Reuse the pilot's WebGL context and encode off the render path.
export class CrewCamera {
  private camera=new PerspectiveCamera(72,16/9,.2,50000);
  private feeds=new Map<string,Feed>();
  private canvas=document.createElement('canvas');
  private viewport=new Vector4();
  private busy=false;
  private last=0;

  constructor(){
    this.canvas.width=512;
    this.canvas.height=288;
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
    net.on('roomClosed',()=>this.feeds.clear());
  }

  private pose(view:View,p:Vector3,q:Quaternion){
    const c=this.camera;
    if(view==='nose')c.position.set(0,.7,-9.6);
    if(view==='rear')c.position.set(0,2.1,9.8);
    if(view==='below')c.position.set(0,-2.1,0);
    c.position.applyQuaternion(q).add(p);
    c.quaternion.copy(q);
    if(view==='rear')c.rotateY(Math.PI);
    if(view==='below')c.rotateX(-Math.PI/2);
    c.updateMatrixWorld();
    return c;
  }

  aim(id:string,x:number,y:number,p:Vector3,q:Quaternion){
    const feed=this.feeds.get(id);
    if(!feed || performance.now()>feed.until)return;
    const c=this.pose(feed.view,p,q);
    return {origin:c.position.clone(),direction:new Vector3(x,y,.5).unproject(c).sub(c.position).normalize()};
  }

  capture(renderer:WebGLRenderer,scene:Scene,p:Vector3,q:Quaternion,airframe:Object3D,replay?:PerspectiveCamera){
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
    const compact=!!due.window?.compact;
    const viewers=new Map<string,Feed>();
    for(const [id,feed] of this.feeds){
      if(feed.view!==due.view || !!feed.window?.compact!==compact || feed.next>now ||
          (feed.window && !feed.window.available(now)))continue;
      viewers.set(id,feed);
      feed.next=now+(feed.window?.intervalMs??65);
    }
    this.last=now;
    const canvas=renderer.domElement;
    const width=compact?320:512,height=compact?180:288;
    if(this.canvas.width!==width){
      this.canvas.width=width;
      this.canvas.height=height;
    }
    const scale=Math.min(1,canvas.width/width,canvas.height/height);
    const w=Math.floor(width*scale),h=Math.floor(height*scale);
    const ratio=renderer.getPixelRatio();
    renderer.getViewport(this.viewport);
    const shadows=renderer.shadowMap.autoUpdate;
    const target=renderer.getRenderTarget();
    const visible=airframe.visible;
    try{
      // Keep the pilot's turret and cockpit out of the remote sight.
      airframe.visible=false;
      renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(null);
      renderer.setViewport(0,0,w/ratio,h/ratio);
      if(replay){
        this.camera.position.copy(replay.position);
        this.camera.quaternion.copy(replay.quaternion);
        this.camera.updateMatrixWorld();
      }
      renderer.render(scene,replay?this.camera:this.pose(due.view,p,q));
      this.canvas.getContext('2d')!.drawImage(canvas,0,canvas.height-h,w,h,0,0,width,height);
    }finally{
      airframe.visible=visible;
      renderer.setViewport(this.viewport);
      renderer.setRenderTarget(target);
      renderer.shadowMap.autoUpdate=shadows;
    }
    this.busy=true;
    const view=due.view;
    this.canvas.toBlob(blob=>{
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
