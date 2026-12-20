import {BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, Sphere, Vector3} from 'three';

const drops=420;
const size=new Vector3(120,80,120);
const fallSpeed=32;

/** One camera-local volume. A moving origin keeps rain fixed in world space
 * between wraps, without uploading a fresh vertex buffer on every frame. */
export class RainField {
  readonly lines:LineSegments<BufferGeometry,LineBasicMaterial>;
  private readonly offset=new Vector3();
  private readonly streak=new Vector3();
  private readonly displacement=new Vector3();

  constructor() {
    const geometry=new BufferGeometry();
    const positions=new Float32Array(6*drops);
    const colors=new Uint8Array(8*drops).fill(255);
    const exposure=new Float32Array(2*drops);
    for(let i=0;i<drops;i++){
      const start=6*i;
      positions[start]=positions[start+3]=(Math.random()-.5)*size.x;
      positions[start+1]=positions[start+4]=(Math.random()-.5)*size.y;
      positions[start+2]=positions[start+5]=(Math.random()-.5)*size.z;
      colors[8*i+3]=22;
      colors[8*i+7]=150+Math.random()*105;
      exposure[2*i+1]=.58+.42*Math.random();
    }
    geometry.setAttribute('position',new BufferAttribute(positions,3));
    geometry.setAttribute('color',new BufferAttribute(colors,4,true));
    geometry.setAttribute('exposure',new BufferAttribute(exposure,1));
    geometry.boundingSphere=new Sphere(new Vector3(),size.length()/2+5);
    const material=new LineBasicMaterial({color:0xcbe8f5,transparent:true,vertexColors:true,depthWrite:false});
    material.onBeforeCompile=shader=>{
      shader.uniforms.rainSize={value:size};
      shader.uniforms.rainOffset={value:this.offset};
      shader.uniforms.rainStreak={value:this.streak};
      shader.vertexShader=`
        uniform vec3 rainSize, rainOffset, rainStreak;
        attribute float exposure;
      `+shader.vertexShader.replace('#include <begin_vertex>',`
        // Wrap the pair together so a streak never spans the whole volume.
        vec3 transformed = mod(position+rainOffset+rainSize*.5,rainSize)-rainSize*.5;
        transformed += rainStreak*exposure;
      `).replace('#include <project_vertex>',`
        #include <project_vertex>
        vColor.a *= smoothstep(3.,10.,-mvPosition.z);
      `);
    };
    this.lines=new LineSegments(geometry,material);
    this.lines.visible=false;
  }

  update(dt:number,focus:Vector3|undefined,rain:number,windX:number,windZ:number,day:number):void {
    const lines=this.lines;
    if(!focus || rain<=.08){
      lines.visible=false;
      return;
    }
    const step=Math.min(.1,Math.max(0,dt));
    const delta=this.displacement.subVectors(focus,lines.position);
    // Treat a respawn, camera cut or resume after a stall as a new origin.
    if(!lines.visible || dt>.1 || !step || delta.lengthSq()>(280*step+.2)**2) delta.setScalar(0);
    if(step || !lines.visible){
      const velocity=this.streak.set(windX,-fallSpeed,windZ);
      if(step) velocity.addScaledVector(delta,-1/step);
      this.offset.addScaledVector(velocity,step);
      this.offset.x%=size.x;
      this.offset.y%=size.y;
      this.offset.z%=size.z;
      velocity.multiplyScalar(.058).clampLength(0,5);
    }
    lines.position.copy(focus);
    lines.material.opacity=Math.min(.6,rain*.77)*(.43+.57*day);
    lines.visible=true;
  }
}
