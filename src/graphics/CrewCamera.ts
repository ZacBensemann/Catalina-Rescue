import {type Object3D,PerspectiveCamera, Quaternion, Scene, Vector3, Vector4, WebGLRenderer} from 'three';
import {multiplayer as net} from '../net/MultiplayerClient';

type View='nose'|'rear'|'below';
type Feed={view:View,until:number,next:number};

// Only render requested seats. Reuse the pilot's WebGL context and encode off the render path.
export class CrewCamera {
  private camera=new PerspectiveCamera(72,16/9,.2,4600);
  private feeds=new Map<string,Feed>();
  private canvas=document.createElement('canvas');
  private viewport=new Vector4();
  private busy=false;
  private last=0;

  constructor(){
    this.canvas.width=512;
    this.canvas.height=288;
    net.on('gameEvent',msg=>{
      if(msg.kind!=='stationView'||!msg.from)return;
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
      this.feeds.set(msg.from,{view,until:performance.now()+3200,next:current?.view===view?current.next:0});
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

  capture(renderer:WebGLRenderer,scene:Scene,p:Vector3,q:Quaternion,airframe:Object3D){
    if(!this.feeds.size || this.busy || !net.playerId)return;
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
      if(feed.next<=now && (!due || feed.next<due.next))due=feed;
    }
    if(!due)return;
    const viewers:string[]=[];
    for(const [id,feed] of this.feeds){
      if(feed.view!==due.view)continue;
      viewers.push(id);
      feed.next=now+65;
    }
    this.last=now;
    const canvas=renderer.domElement;
    const scale=Math.min(1,canvas.width/512,canvas.height/288);
    const w=Math.floor(512*scale),h=Math.floor(288*scale);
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
      renderer.render(scene,this.pose(due.view,p,q));
      this.canvas.getContext('2d')!.drawImage(canvas,0,canvas.height-h,w,h,0,0,512,288);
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
        for(const id of viewers){
          if((active.gunner===id || active.ops===id) && this.feeds.get(id)?.view===view)
            net.sendGameEvent('stationFrame',{view,image:reader.result},id);
        }
      };
      reader.readAsDataURL(blob);
    },'image/jpeg',.54);
  }
}
