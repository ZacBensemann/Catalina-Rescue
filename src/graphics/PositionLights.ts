import {AdditiveBlending,BufferGeometry,Float32BufferAttribute,Object3D,Points,PointsMaterial} from 'three';

// Airframe-local metres. Put the point centres on the outside of the wing
// lenses so depth testing can still hide them behind the airframe in a bank.
type Mounts = readonly [tipX:number,tipY:number,tipZ:number,tailY:number,tailZ:number];
const mounts:Record<string,Mounts>={
  catalina: [13.53,3.54,-2.21,.26,9.89],
  mitchell: [10.30,.59,.36,.5,8.10],
  cessna:   [5.48,1.44,.27,.23,5.29],
  spitfire: [5.60,.30,-.32,.24,5.30],
  zero:     [5.98,.30,-.32,.245,5.26],
  corsair:  [6.23,.325,-.20,.30,5.84],
  mustang:  [5.63,.30,-.37,.20,5.42]
};

/** Local pilot only. One transparent point batch, excluded from mesh debris. */
export class PositionLights {
  private readonly lamps:Points<BufferGeometry,PointsMaterial>;

  constructor(parent:Object3D,model:string){
    const [x,y,z,tailY,tailZ]=mounts[model]??mounts.catalina;
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute([-x,y,z, x,y,z, 0,tailY,tailZ],3));
    geometry.setAttribute('color',new Float32BufferAttribute([
      1,.025,.012, .018,.95,.25, .75,.70,.58
    ],3));
    const material=new PointsMaterial({
      vertexColors:true,transparent:true,blending:AdditiveBlending,depthWrite:false,
      size:x>9?1.85:.96,sizeAttenuation:true,toneMapped:false
    });
    // Use the renderer's pixel ratio and projection. The tail is nearer
    // the chase camera so its white lamp needs a much smaller footprint.
    material.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <logdepthbuf_vertex>',`
        if (position.x == 0.0) gl_PointSize *= 0.38;
        #include <logdepthbuf_vertex>
      `);
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 offset = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(offset,offset);
        float core = 1.0 - smoothstep(0.006,0.035,r2);
        float halo = max(0.0,1.0-r2);
        diffuseColor.rgb += vec3(0.23 * core);
        diffuseColor.a *= 0.70 * core + 0.28 * halo * halo * halo * halo;
      `);
    };
    this.lamps=new Points(geometry,material);
    this.lamps.visible=false;
    this.lamps.raycast=()=>{};
    parent.add(this.lamps);
  }

  update(night:boolean,external:boolean,running:boolean){
    this.lamps.visible=night && external && running;
  }

  dispose(){
    this.lamps.removeFromParent();
    this.lamps.geometry.dispose();
    this.lamps.material.dispose();
  }
}
