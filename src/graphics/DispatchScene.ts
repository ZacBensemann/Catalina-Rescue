import * as T from 'three';
import type {Livery} from '../game/Livery';
import type {MissionConfig,WeatherPreset} from '../types';
import {HangarModel} from './HangarModel';
import {DispatchLandscape,wanakaViews,milfordViews} from './DispatchLandscape';
import {dispatchJumper} from './DispatchJumper';
import {DispatchProps} from './DispatchProps';

export type DispatchOptions={
  model:NonNullable<MissionConfig['model']>;
  map:string;
  sortie:string;
  start:string;
  naval:string;
  rules:string;
  carrier:boolean;
  weather:WeatherPreset;
  livery?:Livery;
  roomDock?:boolean;
  canyonReverse?:boolean;
  queenstown?:boolean;
  wanaka?:boolean;
  milford?:boolean;
  fjord?:boolean;
  fjordRoute?:number;
  skydive?:boolean;
};

export function previewRegion(options:DispatchOptions){
  return options.sortie==='tasman'?(options.milford?'milford':options.wanaka?'wanaka':options.queenstown?'queenstown':'tasman'):options.map;
}

function stance(options:DispatchOptions){
  if(options.carrier || options.sortie==='qualification')return 'taxi';
  if(options.sortie==='tasman'){
    if(options.start==='cold')return 'parked';
    if(options.start==='runway')return 'taxi';
  }
  return 'air';
}

// Both Air Tag and dogfights start airborne over Lake Wānaka.
function sceneryStart(options:DispatchOptions){
  // Outbound opens onto the sound, homeward frames NZMF, the switchback
  // swings past the waterfall. All three are airborne fighter starts.
  if(options.fjord)return options.fjordRoute===1?'air':options.fjordRoute===2?'falls':'bay';
  return options.wanaka && options.sortie!=='tasman'?'bay':options.start;
}

/** Independent, demand-driven menu camera. No game simulation, post effects
 * or live flight models are needed to show the current launch selection. */
export class DispatchScene {
  private readonly renderer:T.WebGLRenderer;
  private readonly scene=new T.Scene();
  private readonly camera=new T.PerspectiveCamera(40,1,.32,32000);
  private readonly sun=new T.DirectionalLight(0xffdeab,3.25);
  private readonly fill=new T.HemisphereLight(0xcfe7ff,0x7591a4,1.65);
  private readonly rim=new T.DirectionalLight(0xfff0cf,1.6);
  private readonly target=new T.Vector3();
  private readonly reduced=matchMedia('(prefers-reduced-motion: reduce)');
  private readonly resize=new ResizeObserver(()=>this.invalidate());
  private readonly canvas:HTMLCanvasElement;
  private plane?:HangarModel;
  private world?:DispatchLandscape;
  private props?:DispatchProps;
  private jumper?:ReturnType<typeof dispatchJumper>;
  private current?:DispatchOptions;
  private visible=true;
  private disposed=false;
  private frame=0;
  private previous=0;
  private seconds=0;
  private small=false;
  private width=0;
  private height=0;
  private dirty=true;

  constructor(canvas:HTMLCanvasElement){
    this.canvas=canvas;
    this.scene.userData.artReady=this.invalidate;
    this.small=matchMedia('(pointer: coarse)').matches || innerWidth<760;
    this.renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
    const renderer=this.renderer;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.12;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate=false;
    this.sun.castShadow=true;
    const shadow=this.sun.shadow;
    const size=this.small ? 512 : 1024;
    shadow.mapSize.set(size,size);
    shadow.bias=-.00018;
    shadow.normalBias=.025;
    shadow.camera.near=1;
    shadow.camera.far=120;
    this.rim.position.set(4,2,3);
    this.scene.add(this.sun,this.sun.target,this.fill,this.rim);
    this.resize.observe(canvas);
    this.reduced.addEventListener('change',this.invalidate);
    document.addEventListener('visibilitychange',this.invalidate);
  }

  update(options:DispatchOptions){
    if(this.disposed)return;
    const old=this.current;
    const map=previewRegion(options);
    const pose=stance(options);
    if(!old || map!==previewRegion(old) || ((map==='wanaka' || map==='milford') && sceneryStart(old)!==sceneryStart(options)) ||
       (options.queenstown && (stance(old)==='air')!==(pose==='air'))){
      this.world?.dispose();
      this.world=new DispatchLandscape(this.scene,map,pose==='air',sceneryStart(options));
    }
    if(!old || old.model!==options.model || old.livery?.id!==options.livery?.id || stance(old)!==pose){
      const former=this.plane;
      this.plane=new HangarModel(this.scene,options.model,options.livery,former,pose);
      former?.dispose();
      const r=this.plane.subjectRadius*1.22;
      const ortho=this.sun.shadow.camera;
      ortho.left=ortho.bottom=-r;
      ortho.top=ortho.right=r;
      ortho.updateProjectionMatrix();
    }
    if(!old || old.map!==options.map || old.queenstown!==options.queenstown || old.wanaka!==options.wanaka || old.milford!==options.milford ||
       old.fjord!==options.fjord || old.fjordRoute!==options.fjordRoute ||
       old.canyonReverse!==options.canyonReverse || old.sortie!==options.sortie || old.carrier!==options.carrier ||
       old.start!==options.start || old.naval!==options.naval || old.rules!==options.rules || old.model!==options.model){
      this.props?.dispose();
      this.props=new DispatchProps(this.scene,options.fjord?{...options,start:sceneryStart(options)}:options);
    }
    if(options.skydive && !this.jumper){
      this.jumper=dispatchJumper();
      this.scene.add(this.jumper);
    }else if(!options.skydive)this.releaseJumper();
    this.current={...options};
    const storm=options.weather==='tropical_squall'||options.sortie==='hurricane';
    this.sun.intensity=storm ? 1.15 : options.milford?2.68:3.25;
    this.fill.intensity=storm ? 1.34 : 1.65;
    this.sun.color.setHex(storm?0xd8e8ff:options.milford?0xffedd0:0xffdeab);
    this.rim.color.setHex(storm?0xc3d7ed:0xffefd9);
    this.invalidate();
  }

  setVisible(visible:boolean){
    if(this.visible===visible)return;
    this.visible=visible;
    this.invalidate();
  }

  private invalidate=()=>{
    if(this.frame)cancelAnimationFrame(this.frame);
    this.frame=0;
    this.dirty=true;
    this.previous=0;
    if(this.visible && !this.disposed && !document.hidden && this.current)
      this.frame=requestAnimationFrame(this.tick);
  };

  private tick=(now:number)=>{
    this.frame=0;
    const plane=this.plane,opts=this.current;
    if(!plane || !opts || !this.visible || this.disposed || document.hidden)return;
    if(!this.reduced.matches)this.frame=requestAnimationFrame(this.tick);
    const period=1000/(this.small?15:22);
    if(this.previous && now-this.previous<period-1)return;
    if(this.previous)this.seconds+=Math.min(.12,(now-this.previous)*.001);
    this.previous=now;
    if(this.dirty){
      this.width=this.canvas.clientWidth;
      this.height=this.canvas.clientHeight;
      if(!this.width || !this.height)return;
      // Bound total fragment work even on 4K monitors and high-DPR phones.
      const dpr=Math.min(devicePixelRatio,this.small?1.12:1.35,
        Math.sqrt((this.small?500000:1550000)/(this.width*this.height)));
      this.renderer.setSize(Math.round(this.width*dpr),Math.round(this.height*dpr),false);
      this.renderer.shadowMap.needsUpdate=true;
      this.dirty=false;
    }
    const t=this.seconds, w=this.width,h=this.height;
    const recovery=opts.sortie==='qualification';
    const air=stance(opts)==='air', r=plane.subjectRadius;
    const start=sceneryStart(opts);
    const overlook=opts.milford?milfordViews[start]:opts.wanaka?wanakaViews[start]:undefined;
    const root=plane.root;
    root.position.x=root.position.z=0;
    if(recovery){
      // Match the deck's relative range along a shallow glide path. The
      // taxi model keeps the main wheels extended throughout the approach.
      root.position.y=27.25-.5*Math.sin(t*.24)+.14*Math.sin(t*.79);
      root.rotation.set(.084+.009*Math.cos(t*.54),0,.031*Math.sin(t*.57),'YXZ');
    }else if(air){
      // Battle escorts fly at 120 m. Keep the higher scenic starts in free flight.
      const scenic=opts.sortie==='tasman' && opts.queenstown;
      const height=opts.sortie==='tasman' && overlook?overlook.height:scenic?(opts.start==='peaks'?940:opts.start==='bay'?420:250):120;
      root.position.y=height+Math.sin(t*.32)*.95;
      root.rotation.set(.042+.015*Math.cos(t*.45),0,-.17+.086*Math.sin(t*.29),'YXZ');
      if(opts.fjord)root.rotation.z=(opts.fjordRoute===2?1:-1)*(.31+.091*Math.sin(t*.49));
    }else{
      const drop=opts.model==='catalina'?2.85:opts.model==='mitchell'?2.35:1.5;
      root.position.y=(opts.carrier?18:4)+drop;
      root.rotation.set(0,0,0);
    }
    // Self shadows change slowly. Refresh at a fraction of the menu cadence.
    if((air || recovery) && Math.floor(t*5)!==Math.floor((t-period*.001)*5))this.renderer.shadowMap.needsUpdate=true;
    const focus=this.target.copy(root.position);
    if(opts.model==='catalina')focus.y+=.86;
    this.sun.target.position.copy(focus);
    this.sun.position.set(-38,30,-29).add(focus);
    const camera=this.camera;
    const tall=w<=760 && h>w;
    const nearSide=Math.min(.63,Math.max(.4,((h<=540?458:480+w*.058)/w)));
    const split=w>=620 && h<=540 && opts.sortie==='dogfight' &&
      (opts.rules==='quick'||opts.rules==='teams'||opts.rules==='arena'||opts.rules==='coop');
    let x=split ? .255 : tall ? .52 : (1+nearSide)/2-(air ? .026 : 0);
    let y=split ? 231/h : tall ? Math.min(222/h,.37) : air ? .516 : .56;
    let width=split ? Math.min(.29,235/w) : tall ? Math.min(.78,345/w) : Math.max(.32,(1-nearSide)*.90);
    // Show the port quarter on deck, with the island visible above the
    // aircraft. The starboard view in flight keeps escorts on the horizon.
    const distance=r*(recovery?3.6:air?3.05:3.32)*(1+.034*Math.cos(t*.17));
    // Off-axis framing leaves the dispatch controls clear without rotating
    // the horizon or moving the aircraft off the carrier's centre line.
    const aspect=w/h;
    const shape=air ? (opts.model==='catalina'?1.62:1.82) : 2.13;
    // Frame the aircraft in the gap left by the mode list and room controls.
    if(opts.roomDock && w>700){
      const gutter=w<=1060 || h<=620?16:Math.min(80,w*.04);
      const left=gutter+T.MathUtils.clamp(.31*w,280,360);
      const right=w-gutter-T.MathUtils.clamp(.33*w,330,412);
      x=(left+right)/(2*w);
      y=.48;
      width=T.MathUtils.clamp((right-left)*.94/w,.15,.54);
    }else if(opts.roomDock && h>=650){
      x=.5;
      y=(66+Math.min(.075*h,72))/h;
      width=Math.min(.69,.30*h/w);
    }
    if(recovery){
      width=Math.min(width,.55/aspect);
      if(opts.roomDock && w<=700 && h>=650){
        width=Math.min(width,.215/aspect);
        y=(84+Math.min(.075*h,72))/h;
      }else y=.69;
    }
    const horizontalSpan=r*shape/width;
    // Frame the ramp just above the fighter even as the centre gap narrows.
    let yaw=recovery?-.064+.023*Math.sin(t*.21):(air ? 1.15 : -.50)+.065*Math.sin(.124*t+.71);
    let pitch=recovery ? .167+Math.atan((tall ? .071 : .285)*horizontalSpan/(distance*aspect)):
      (air ? .204 : .132)+.026*Math.sin(.18*t);
    if(overlook)yaw=overlook.yaw+.047*Math.sin(t*.15);
    if((opts.queenstown || overlook) && !tall){
      // Frame the peaks above the wing and keep the lake in the centre gap.
      y=air ? .65 : .63;
      const span=horizontalSpan/(distance*aspect);
      pitch=Math.atan(Math.min(air ? .34 : .19,(air ? .23 : .12)*span))+.009*Math.sin(.18*t);
      if(opts.milford && start!=='air'){
        y=start==='peaks'?.59:.65;
        pitch=Math.atan(Math.min(.32,(start==='peaks'?.31:air?.215:.13)*span))+.012*Math.sin(.14*t);
      }
    }
    const canyon=this.props?.canyon;
    if(canyon){
      // Look along this route's actual first approach. Rotate the aircraft
      // and key light with the camera to retain the familiar quarter view.
      const {first,height}=canyon;
      const rotation=canyon.yaw-1.15;
      const span=horizontalSpan/(distance*aspect);
      const range=T.MathUtils.clamp(Math.max(350,height/.34)/span,345,810);
      root.position.set(first.x+Math.sin(canyon.yaw)*range,first.y+root.position.y-120,
        first.z+Math.cos(canyon.yaw)*range);
      root.rotation.y=rotation;
      focus.copy(root.position);
      this.sun.target.position.copy(focus);
      this.sun.position.set(-38,30,-29).applyAxisAngle(T.Object3D.DEFAULT_UP,rotation).add(focus);
      yaw+=rotation;
      y=tall ? y : .66;
      pitch=Math.atan((tall ? .105 : .245)*span)+.009*Math.sin(.18*t);
    }
    const reach=distance*Math.cos(pitch);
    camera.position.set(Math.sin(yaw)*reach,distance*Math.sin(pitch),Math.cos(yaw)*reach).add(focus);
    camera.lookAt(focus);
    if((opts.sortie==='fire'||opts.sortie==='coop-fire'||opts.sortie==='precision') && w>700)y=.59;
    if((opts.sortie==='emergency'||opts.sortie==='search'||opts.sortie==='cargo') && w>700)y=.39;
    if(opts.sortie==='volcano'||opts.sortie==='coop-volcano'){
      // Give the plume the upper half of the gap between the two menus.
      // On portrait phones only the narrow masthead is clear of controls.
      const portrait=opts.roomDock && w<=700 && h>=650;
      if(!portrait)y=.585;
      const range=r*3.05;
      this.props?.frameVolcano(horizontalSpan/(range*aspect),range,y,portrait?-.2:-.065);
    }
    if(opts.skydive && !tall)y=.68;
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(horizontalSpan/(2*distance*aspect)));
    camera.setViewOffset(w,h,w*(.5-x),h*(.5-y),w,h);
    camera.updateMatrixWorld();
    if(this.jumper){
      // Keep the canopy clear of the wing and side panels throughout the orbit.
      // Portrait layouts only have enough room for the Cessna.
      const rig=this.jumper;
      rig.visible=!tall;
      const sweep=Math.sin(.39*t);
      const depth=Math.max(1.65*distance,37*distance*aspect/horizontalSpan);
      const span=depth*horizontalSpan/distance;
      rig.position.set(span*width*(.09+.14*sweep),span/aspect*(y-.32-.03*Math.sin(.62*t)),-depth)
        .applyMatrix4(camera.matrixWorld);
      rig.rotation.set(0,yaw+.26+.32*sweep,.11*Math.cos(.39*t),'YXZ');
    }
    this.world?.update(t,camera);
    this.props?.update(t,camera);
    this.renderer.render(this.scene,camera);
  };

  private releaseJumper(){
    if(!this.jumper)return;
    this.jumper.removeFromParent();
    this.jumper.geometry.dispose();
    this.jumper.material.dispose();
    this.jumper=undefined;
  }

  dispose(){
    if(this.disposed)return;
    this.disposed=true;
    if(this.frame)cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.reduced.removeEventListener('change',this.invalidate);
    document.removeEventListener('visibilitychange',this.invalidate);
    this.releaseJumper();
    this.plane?.dispose();
    this.props?.dispose();
    this.world?.dispose();
    this.sun.shadow.dispose();
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
