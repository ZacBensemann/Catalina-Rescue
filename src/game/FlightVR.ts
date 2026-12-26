import {Quaternion, Vector3, type WebGLRenderer, type Scene} from 'three';
import {CockpitSession} from '../graphics/CockpitSession';
import {CockpitKneeboard} from '../graphics/CockpitKneeboard';
import {SeatedRig} from '../graphics/SeatedRig';
import {CockpitVR} from '../ui/CockpitVR';
import type {HudSnapshot} from '../types';

const catalinaEye=new Vector3(-.255,1.78,-4.045);
const cardOffset=new Vector3(-.205,-.365,-.49);
const cardTilt=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-.59);

/** Keep headset tracking independent of the chase rig and its camera shake. */
export class FlightVR {
  private readonly rig=new SeatedRig();
  private readonly eye=new Vector3();
  private readonly ui=new CockpitVR(document.getElementById('hud-root')!);
  private readonly session:CockpitSession;
  private card?:CockpitKneeboard;
  private phase:'starting'|'active'|'idle'='idle';
  private enabled=false;
  private key='';
  constructor(renderer:WebGLRenderer,scene:Scene,activate:(active:boolean)=>void){
    this.rig.camera.near=.08;
    this.session=new CockpitSession(renderer,(state,error)=>{
      const wasActive=this.active;
      this.phase=state;
      this.ui.state(state,error);
      if(state==='active'){
        this.card=new CockpitKneeboard();
        scene.add(this.card.mesh);
        activate(true);
      }else if(state==='idle'){
        this.card?.dispose();
        this.card=undefined;
        this.rig.reset();
        if(wasActive)activate(false);
      }
    });
    window.addEventListener('enter-cockpit-vr',()=>{
      if(this.enabled)this.session.start();
      else this.ui.state('idle','Return to a solo flight to enter VR.');
    });
    window.addEventListener('exit-cockpit-vr',()=>this.end());
    window.addEventListener('pagehide',()=>this.end());
    window.addEventListener('keydown',e=>{
      if(e.code==='Escape' && this.busy){
        e.stopImmediatePropagation();
        e.preventDefault();
        this.end();
      }
    },true);
  }
  get active(){return this.phase==='active';}
  get busy(){return this.phase!=='idle';}
  get waiting(){return this.ui.briefing || this.phase==='starting';}
  available(enabled:boolean,key:string){
    this.key=key;
    this.enabled=enabled;
    this.ui.available(enabled,key);
    if(!enabled && this.busy)this.end();
  }
  end(){this.session.end();}
  recenter(){if(this.active)this.rig.recenter();}
  instruments(snapshot:HudSnapshot){this.card?.update(snapshot,this.key);}
  render(renderer:WebGLRenderer,scene:Scene,frame:XRFrame,position:Vector3,q:Quaternion,eye?:Vector3){
    const space=renderer.xr.getReferenceSpace();
    const pose=space && frame.getViewerPose(space);
    if(!pose || !this.card)return;
    this.eye.copy(eye??catalinaEye).applyQuaternion(q).add(position);
    this.rig.place(this.eye,q,pose.transform);
    const board=this.card.mesh;
    board.position.copy(cardOffset).applyQuaternion(q).add(this.eye);
    board.quaternion.copy(q).multiply(cardTilt);
    renderer.render(scene,this.rig.camera);
  }
}
