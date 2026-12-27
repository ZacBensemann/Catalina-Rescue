import type * as T from 'three';
import type {DropZone} from './Skydive';
import type {Wanaka} from '../world/Wanaka';
import type {Tasman} from '../world/Tasman';
import type {FlightDynamics} from '../physics/FlightDynamics';
import type {InputManager} from '../input/InputManager';
import type {SoundEngine} from '../audio/SoundEngine';
import {SkydiveAudio} from '../audio/SkydiveAudio';
import {SkydiveScene} from '../graphics/SkydiveScene';
import {SkydivePanel} from '../ui/SkydivePanel';
import {jumpHint} from './JumpRun';
import {JumpLook} from './JumpLook';
import {Skydive,MIN_JUMP,MAX_RANGE,distanceToDZ} from './Skydive';

/** Bridges ordinary solo flight to the independent jumper simulation. */
export class JumpFlight {
  private scene:SkydiveScene;
  private panel?:SkydivePanel;
  private audio=new SkydiveAudio();
  private requested=false;
  private held=true;
  private sequence?:number;
  private paused=false;
  private elapsed=0;
  private settled=0;
  private look?:JumpLook;
  private chase=false;
  private readonly reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  get rush(){return this.reduced?.matches?0:(this.state?.rush??0);}
  state?:Skydive;
  obstacle='';
  constructor(scene:T.Scene,camera:T.PerspectiveCamera,private map:Tasman|Wanaka,private zone:DropZone,private dedicated:boolean,private clearance:number){
    this.scene=new SkydiveScene(scene,camera,zone);
  }
  private waterLevel=(x:number,z:number)=>'waterLevel' in this.map?this.map.waterLevel(x,z):0;
  private ground=(x:number,z:number)=>this.map.height(x,z)??-1;
  private surface=(x:number,z:number)=>{
    const h=this.ground(x,z);
    return h<0?this.waterLevel(x,z):h;
  };

  toggleCamera(){
    if(this.paused || !this.state)return;
    this.chase=!this.chase;
    this.look?.reset();
  }

  poll(dt:number,input:InputManager,f:FlightDynamics,sound:SoundEngine){
    const held=input.isPilotTriggerPressed();
    const tapped=this.sequence!==undefined && this.sequence!==input.fireSequence;
    this.sequence=input.fireSequence;
    const action=this.requested || tapped || (held && !this.held);
    this.held=held;
    this.requested=false;
    this.panel?.key(input.keyLabel('fire'));
    if(this.state){
      if(this.panel?.toggleRequested){
        this.panel.toggleRequested=false;
        this.toggleCamera();
      }
      this.panel?.controls(input.keyLabel('camera'),input.jumpLookLabel(),this.chase);
      this.panel?.steering(input.keyLabel('rollLeft'),input.keyLabel('rollRight'),
        input.keyLabel('pitchDown'),input.keyLabel('pitchUp'));
      this.look?.update(dt,input.getJumpLook());
      return action;
    }
    const {x,y,z}=f.position;
    const yaw=f.telemetry.headingDeg*Math.PI/180;
    const range=distanceToDZ(x,z,this.zone);
    const agl=y-(this.map.height(x,z)??this.waterLevel(x,z));
    const ready=agl>=MIN_JUMP && range<=MAX_RANGE;
    this.scene.update(undefined,dt);
    if(!ready && !this.dedicated){
      this.panel?.dispose();
      this.panel=undefined;
      return false;
    }
    this.panel??=new SkydivePanel(()=>{if(!this.paused)this.requested=true;});
    this.panel.briefing(jumpHint(x,agl,z,yaw,this.zone),ready,agl,range);
    if(action && ready){
      // Step clear of the starboard wheel and wing strut before falling.
      const side=this.clearance;
      this.state=new Skydive(x+side*Math.cos(yaw),y-1.8,z+side*Math.sin(yaw),yaw,this.zone);
      this.look=new JumpLook();
      sound.stopContinuous();
      sound.connectSkydive(this.audio);
    }
    return false;
  }

  step(dt:number,turn:number,drive:number,deploy:boolean,plane:T.Object3D,f:FlightDynamics){
    const s=this.state!,panel=this.panel!;
    this.elapsed+=dt;
    // The jump pilot flies on while the jumper falls away.
    if(this.elapsed<12)plane.position.addScaledVector(f.velocity,dt);
    else plane.visible=false;
    s.step(dt,panel.turn || turn,panel.drive || drive,deploy,this.ground,this.waterLevel);
    f.position.set(s.x,s.y,s.z);
    if(s.agl<45 && !this.obstacle){
      this.obstacle=this.map.contacts.jumper(f.position);
      if(this.obstacle){
        s.safe=false;
        s.score=0;
        s.phase='landed';
      }
    }
    this.scene.update(s,dt,this.look,this.chase,this.surface);
    panel.update(s);
    this.audio.update(s,dt);
    if(s.phase==='landed')this.settled+=dt;
    return this.settled>=1.7;
  }
  pause(value:boolean){
    this.paused=value;
    if(value){this.panel?.reset();this.look?.reset();}
    this.held=true;
    this.sequence=undefined;
    this.requested=false;
    this.audio.pause(value);
  }
  dispose(){
    this.look?.dispose();
    this.panel?.dispose();
    this.audio.dispose();
    this.scene.dispose();
  }
}
