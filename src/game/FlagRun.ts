import {BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, type Scene,type Object3D,type Vector3} from 'three';
import {ControlRing} from './ControlRing';

type Base={x:number,z:number,carrier?:string};
export type FlagState={
  red:number,blue:number,goal:number,radius:number,ceiling:number,
  bases:{red:Base,blue:Base},captures?:Record<string,number>
};
const teams=['red','blue'] as const;

// Two crossed, swallow-tailed vanes keep the beacon visible on any approach.
// The light band and tapered mast share the flag's single draw call.
function pennant(scene:Scene,hex:number){
  const positions:number[]=[],colors:number[]=[];
  const team=new Color(hex),white=new Color(0xfff6da);
  for(const axis of [0,1]){
    function point(x:number,y:number,color:Color,opacity=1){
      positions.push(axis?0:x,y,axis?x:0);
      colors.push(color.r,color.g,color.b,opacity);
    }
    function strip(x:number,end:number,color:Color){
      point(x,.87,color);point(x,1,color);point(end,1,color);
      point(end,1,color);point(end,.87,color);point(x,.87,color);
    }
    point(-.004,0,team,.1);point(-.008,1,white);point(.008,1,white);
    point(.008,1,white);point(.004,0,team,.1);point(-.004,0,team,.1);
    strip(.008,.055,team);
    strip(.055,.074,white);
    strip(.074,.16,team);
    for(const y of [.87,1]){
      point(.16,y,team);point(.24,y,team);point(.16,.935,team);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,4));
  const material=new MeshBasicMaterial({vertexColors:true,side:DoubleSide,transparent:true,
    depthWrite:false,toneMapped:false});
  material.forceSinglePass=true;
  const mesh=new Mesh(geometry,material);
  mesh.visible=false; // Wait for the first placement before drawing a new round.
  scene.add(mesh);
  return mesh;
}

export class FlagRun {
  private readonly sites;
  constructor(scene:Scene){
    this.sites=teams.map(team=>({
      team,ring:new ControlRing(scene),flag:pennant(scene,team==='red'?0xff4438:0x20bcff),
      zone:{x:0,z:0,radius:0,ceiling:0,status:team}
    }));
  }

  update(flags:FlagState,models:ReadonlyMap<string,{root:Object3D}>,seconds:number,playerId:string|null|undefined,own:Vector3){
    const yaw=.65+.18*Math.sin(seconds*2.4);
    for(const {team,ring,flag,zone} of this.sites){
      const base=flags.bases[team];
      // Only the pennant moves. A theft leaves the original base in place.
      if(zone.x!==base.x || zone.z!==base.z || zone.radius!==flags.radius || zone.ceiling!==flags.ceiling){
        zone.x=base.x;
        zone.z=base.z;
        zone.radius=flags.radius;
        zone.ceiling=flags.ceiling;
        ring.update(zone);
      }
      flag.rotation.y=yaw;
      if(!base.carrier){
        // The pennant spans the launch altitude. Clear the entire approach
        // inside the capture radius, leaving the ring visible at every height.
        const distance=Math.hypot(own.x-base.x,own.z-base.z);
        const t=Math.min(1,Math.max(0,(distance/flags.radius-1)*.5));
        flag.visible=t>0;
        flag.material.opacity=t*t*(3-2*t);
        flag.position.set(base.x,0,base.z);
        flag.scale.setScalar(flags.ceiling*.62);
        continue;
      }
      // An empty ring stays visible for the return flight. Hide a missing
      // carrier's flag instead of implying it has returned to base.
      // Follow the displayed plane between network packets, including turns.
      if(playerId===undefined){
        flag.visible=false;
        continue;
      }
      const remote=models.get(base.carrier)?.root;
      const position=base.carrier===playerId ? own : remote?.visible ? remote.position : undefined;
      flag.visible=!!position;
      if(position){
        flag.material.opacity=1;
        flag.position.copy(position);
        flag.position.y+=7;
        flag.scale.setScalar(52);
      }
    }
  }

  dispose(){
    for(const {ring,flag} of this.sites){
      ring.dispose();
      flag.removeFromParent();
      flag.geometry.dispose();
      flag.material.dispose();
    }
  }
}
