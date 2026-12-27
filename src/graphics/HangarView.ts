import {
  ACESFilmicToneMapping, MathUtils, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer,
} from 'three';
import type {MissionConfig} from '../types.ts';
import type {Livery} from '../game/Livery.ts';
import {HangarModel} from './HangarModel.ts';
import {HangarStage} from './HangarStage.ts';

type Model = NonNullable<MissionConfig['model']>;
const exteriorFov = 40;
const halfHeight = Math.tan(MathUtils.degToRad(exteriorFov / 2));

/** An independent, parked aircraft. There is no render loop while the view is still. */
export class HangarView {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(exteriorFov, 1, .04, 600);
  private readonly renderer:WebGLRenderer;
  private stage:HangarStage;
  private readonly mount:HTMLElement;
  private readonly observer?:ResizeObserver;
  private aircraft?:HangarModel;
  private paintKey?:string;
  private cockpit = false;
  private yaw = 0;
  private pitch = 0;
  private magnification = 1;
  private pending?:number;
  private disposed = false;

  constructor(mount:HTMLElement) {
    this.mount = mount;
    this.scene.userData.artReady=this.invalidate;
    const renderer = this.renderer = new WebGLRenderer({antialias:true, powerPreference:'high-performance'});
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = SRGBColorSpace;
    try {
      this.stage = new HangarStage(renderer, this.scene);
    } catch (error) {
      renderer.dispose();
      renderer.forceContextLoss();
      throw error;
    }
    const canvas = renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    canvas.setAttribute('aria-hidden','true');
    mount.append(canvas);
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.invalidate);
      this.observer.observe(mount);
    }
    canvas.addEventListener('webglcontextrestored',this.restoreStage);
    window.addEventListener('resize',this.invalidate);
  }

  private restoreStage = ():void => {
    // Three restores mesh data, but the studio reflections live in a render target.
    this.stage.dispose();
    this.stage = new HangarStage(this.renderer,this.scene);
    if (this.aircraft) this.stage.frame(this.aircraft);
    this.stage.setCockpit(this.cockpit);
    this.invalidate();
  };

  select(model:Model, paint:Livery|undefined):void {
    if (this.disposed) return;
    const key = paint && paint.id!=='stock' ? `${paint.primary}/${paint.accent}` : 'stock';
    const previous = this.aircraft;
    if (model===previous?.model && this.paintKey===key) return;
    // Skins include baked decals and vertex colours. A material tint would
    // also recolour markings and could not restore the original Stock finish.
    const next = new HangarModel(this.scene,model,paint,previous);
    previous?.dispose();
    this.aircraft = next;
    this.paintKey = key;
    this.stage.frame(next);
    next.setCockpit(this.cockpit);
    this.stage.setCockpit(this.cockpit);
    if (model !== previous?.model) this.reset();
    else this.invalidate();
  }

  setCockpit(value:boolean):void {
    if (this.disposed || value === this.cockpit) return;
    this.cockpit = value;
    this.aircraft?.setCockpit(value);
    this.stage.setCockpit(value);
    this.reset();
  }

  reset():void {
    this.yaw = this.cockpit ? 0 : .72;
    this.pitch = this.cockpit ? -.22 : .26;
    this.magnification = 1;
    this.invalidate();
  }

  rotate(dx:number,dy:number):void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    if (this.cockpit) {
      this.yaw = MathUtils.clamp(this.yaw+dx,-1.56,1.56);
      this.pitch = MathUtils.clamp(this.pitch+dy,-1.1,.78);
    } else {
      this.yaw = (this.yaw+dx) % (Math.PI*2);
      this.pitch = MathUtils.clamp(this.pitch+dy,.09,1.48);
    }
    this.invalidate();
  }

  zoom(factor:number):void {
    if (!Number.isFinite(factor) || factor<=0) return;
    this.magnification = this.cockpit
      ? MathUtils.clamp(this.magnification*factor,.77,2.25)
      : MathUtils.clamp(this.magnification*factor,.62,3);
    this.invalidate();
  }

  private invalidate = ():void => {
    if (!this.disposed && this.aircraft && this.pending===undefined) {
      this.pending = requestAnimationFrame(this.draw);
    }
  };

  private draw = ():void => {
    this.pending = undefined;
    const {aircraft,renderer,camera,yaw,pitch}=this;
    const width=this.mount.clientWidth, height=this.mount.clientHeight;
    if (!aircraft || !width || !height || this.disposed) return;
    const dpr=Math.min(window.devicePixelRatio || 1,1.5);
    const canvas=renderer.domElement;
    if (canvas.width!==Math.floor(width*dpr) || canvas.height!==Math.floor(height*dpr)
      || renderer.getPixelRatio()!==dpr) renderer.setDrawingBufferSize(width,height,dpr);
    camera.aspect=width/height;
    if (this.cockpit) {
      camera.fov=68;
      camera.zoom=this.magnification;
      camera.position.copy(aircraft.eye);
      camera.rotation.set(pitch,-yaw,0,'YXZ');
      camera.clearViewOffset();
    } else {
      camera.fov=exteriorFov;
      // Fit the span across narrow screens. As the camera rises the planform
      // takes up more vertical space, so allow room for the nose and tail.
      const rise=Math.sin(pitch), flat=Math.cos(pitch);
      const horizontal=Math.hypot(1,1/(halfHeight*camera.aspect*.91));
      const vertical=Math.hypot(1,Math.hypot(.31*flat,rise)/(halfHeight*.78));
      const fit=Math.max(1.85,horizontal,vertical);
      // Use the spare headroom in landscape while keeping the full planform
      // visible from above. The Mustang's large prop needs more clearance.
      const wide=MathUtils.smoothstep(camera.aspect,1.8,2.4);
      const low=1-MathUtils.smoothstep(pitch,.23,.39);
      const mustang=aircraft.model==='mustang';
      const framing=1+wide*low*(mustang ? .09 : .17);
      camera.zoom=Math.max(1,1.05*this.magnification/fit)*framing;
      const range=aircraft.subjectRadius*Math.max(1.05,fit/this.magnification);
      camera.position.set(-Math.sin(yaw)*flat,rise,-Math.cos(yaw)*flat)
        .multiplyScalar(range).add(aircraft.center);
      camera.lookAt(aircraft.center);
      // Counter the perspective shift of the near wing in three-quarter views.
      const lift=.035+rise*flat**4*((mustang ? .15 : .05)+.16*Math.cos(yaw)**4);
      camera.setViewOffset(width,height,width*.045*Math.sin(2*yaw)*flat,height*lift,width,height);
    }
    renderer.render(this.scene,camera);
  };

  dispose():void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.pending!==undefined) cancelAnimationFrame(this.pending);
    this.observer?.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextrestored',this.restoreStage);
    window.removeEventListener('resize',this.invalidate);
    this.aircraft?.dispose();
    this.aircraft=undefined;
    this.stage.dispose();
    this.scene.clear();
    this.renderer.domElement.remove();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
