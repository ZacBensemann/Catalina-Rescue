import {BufferGeometry,Color,Float32BufferAttribute} from 'three';

// Local +Y runs from the buried foot to PacificWorld's frond pivot at (0,9,0).
export function trunk(){
  const positions=[],colors=[],indices=[];
  const tau=Math.PI*2,sides=7,color=new Color();
  function point(x,y,z,hex,light=1){
    positions.push(x,y,z);
    color.setHex(hex).multiplyScalar(light);
    colors.push(color.r,color.g,color.b);
    return positions.length/3-1;
  }
  function join(lower,upper,n){
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      indices.push(lower+i,upper+i,lower+j,lower+j,upper+i,upper+j);
    }
  }

  // Each old leaf scar has a projecting sun-bleached lip over a dark seam.
  // The slight bow returns to centre so instanced fronds stay attached.
  const rings=[
    [0,.56,0x493423],[.34,.49,0x775740],[.47,.46,0x513b2b],
    [1.19,.435,0x99765a],[1.29,.392,0x58402f],
    [2.24,.396,0x967759],[2.32,.355,0x604634],
    [3.26,.368,0xa08062],[3.36,.33,0x5c4737],
    [4.31,.344,0x97785f],[4.39,.306,0x594636],
    [5.43,.323,0xa98b6e],[5.52,.283,0x644c39],
    [6.46,.306,0x927151],[6.56,.266,0x57422e],
    [7.54,.293,0x957648],[7.63,.25,0x58452a],
    [8.42,.355,0x625531],[9,.24,0x899244]
  ];
  let last;
  for(const [y,r,hex] of rings){
    const row=positions.length/3;
    const bow=Math.sin(Math.PI*y/9);
    for(let i=0;i<sides;i++){
      const a=tau*i/sides+.1*bow;
      const lip=y>0 && y<9?.05*Math.sin(2*a+.71*y):0;
      point(.255*bow+r*Math.cos(a),y+lip,.11*Math.sin(tau*y/9)+r*Math.sin(a),
        hex,.91+.13*Math.sin(3*a+y*.31));
    }
    if(last!==undefined)join(last,row,sides);
    last=row;
  }
  const tip=point(0,9,0,0x687b39);
  for(let i=0;i<sides;i++)indices.push(last+i,tip,last+(i+1)%sides);

  // Folded petiole boots flare out around the base of the crown.
  for(let i=0;i<sides;i++){
    const a=tau*i/sides;
    const boot=(offset,y,r,hex)=>point(r*Math.cos(a+offset),y,r*Math.sin(a+offset),hex);
    const left=boot(-.43,8.08,.25,0x523a20),right=boot(.43,8.12,.25,0x64492a);
    const keel=boot(0,8.62,.54,0x9b803e),end=boot(.04,9,.77+.09*Math.sin(2*a),0x87943e);
    indices.push(left,keel,right,left,end,keel,keel,end,right);
  }

  // Four staggered, slightly tapered husks nest into the crown. Keeping
  // their vertices separate lets the normal pass round each independently.
  for(const [a,y,r,hex] of [[.21,8.28,.195,0x948d32],[1.25,8.13,.183,0xa98132],
    [3.52,8.33,.209,0x75802a],[4.63,8.19,.17,0x9b762d]]){
    const x=.425*Math.cos(a),z=.425*Math.sin(a);
    const bottom=point(x,y-r*1.32,z,hex,.5);
    for(const level of [-1,1])for(let i=0;i<5;i++){
      const angle=tau*i/5+a+level*.18;
      const radius=r*(level<0?1:.84);
      point(x+radius*Math.cos(angle),y+level*r*.55,z+radius*Math.sin(angle),
        hex,level<0?.78:1.13);
    }
    const top=point(x*.8,y+r*1.46,z*.8,0x5e6d2d);
    join(bottom+1,bottom+6,5);
    for(let i=0;i<5;i++){
      const j=(i+1)%5;
      indices.push(bottom,bottom+1+i,bottom+1+j,bottom+6+i,top,bottom+6+j);
    }
  }
  const mesh=new BufferGeometry();
  mesh.setAttribute('position',new Float32BufferAttribute(positions,3));
  mesh.setAttribute('color',new Float32BufferAttribute(colors,3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}
