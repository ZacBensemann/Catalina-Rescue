// Body-space spheres in metres. The thinner leading edges use a tighter
// spacing than the keel so a grazing wing strike stays on the struck side.
const spheres=[];
for(let z=-8;z<=6;z+=2)spheres.push([0,0,z,1.9,3]);
const keelEnd=(spheres.length-1)*3;
for(let side of [-1,1]){
  for(let i=0;i<7;i++)spheres.push([side*(2.5+1.8*i),3.2,-1.3,1.2,side<0?0:1]);
  spheres.push([side*3.9,3.24,-3.15,1.15,side<0?0:1]);
}
for(let x=-4;x<=4;x+=2)spheres.push([x,2.5,8,1.2,2]);
spheres.push([0,4.7,8,1.3,2]);

// Keep eight centreline samples so the heading test uses the same indices
// for mixed pairs. Fighter wings sit near the pilot, below the Catalina wing.
function fighter(span){
  const points=[];
  for(let z=-3.5;z<=3.5;z++)points.push([0,0,z,.85,3]);
  for(const side of [-1,1]){
    for(let i=0;i<6;i++){
      const x=1.2+i*(span-1.75)/5;
      points.push([side*x,0,-.55,.65,side<0?0:1]);
    }
    points.push([side*1.4,.25,3.9,.65,2]);
  }
  points.push([0,.85,4.25,.85,2]);
  return points;
}
const fighters=new Map([
  ['spitfire',fighter(5.62)],['mustang',fighter(5.65)],
  ['zero',fighter(6)],['corsair',fighter(6.25)],
]);

function project(out,p,shape){
  const x=p[3],y=p[4],z=p[5],w=p[6];
  const norm=x*x+y*y+z*z+w*w;
  const s=norm>1e-10?2/norm:0;
  for(let i=0;i<shape.length;i++){
    const b=shape[i],u=b[0],v=b[1],t=b[2];
    const a=(y*t-z*v)*s,c=(z*u-x*t)*s,d=(x*v-y*u)*s;
    out[3*i]=p[0]+u+w*a+y*d-z*c;
    out[3*i+1]=p[1]+v+w*c+z*a-x*d;
    out[3*i+2]=p[2]+t+w*d+x*c-y*a;
  }
}

// Earliest intersection of a moving centre with a stationary sphere in
// relative space. Sweep both endpoints so a bank also moves the wing tips.
function entry(x,y,z,u,v,w,r){
  const c=x*x+y*y+z*z-r*r;
  if(c<=0)return 0;
  const b=x*u+y*v+z*w;
  if(b>=0)return Infinity;
  const a=u*u+v*v+w*w,disc=b*b-a*c;
  if(disc<0)return Infinity;
  return (-b-Math.sqrt(disc))/a;
}

const history=new WeakMap();
function sample(row,now){
  const pose=row.pose;
  if(!row.hp || row.bailed || !pose || row.shield>now || now-row.at>500){
    history.delete(row);
    return;
  }
  let h=history.get(row);
  const shape=fighters.get(row.model)??spheres;
  if(!h || h.shape!==shape){
    h={p:new Float64Array(10),old:new Float64Array(10),shape,tip:shape===spheres?10:4,
      points:new Float64Array(3*shape.length),start:new Float64Array(3*shape.length)};
    history.set(row,h);
  }
  const elapsed=row.at-h.at;
  const track=h.life===row.life && elapsed>=0 && elapsed<=250 && now-h.time<=250 &&
    Math.hypot(pose[0]-h.p[0],pose[1]-h.p[1],pose[2]-h.p[2])<=4+.24*elapsed;
  h.old.set(track?h.p:pose);
  h.tracked=track;
  h.p.set(pose);
  h.life=row.life;h.at=row.at;h.time=now;
  h.taxi=pose[1]<=7 && Math.hypot(pose[7],pose[8],pose[9])<10;
  h.ready=false;
  return h;
}

function prepare(h){
  if(h.ready)return;
  project(h.start,h.old,h.shape);
  project(h.points,h.p,h.shape);
  h.ready=true;
}

function tips(a,b,i,j){
  return a.shape[i][4]<2 && b.shape[j][4]<2 &&
    Math.abs(a.shape[i][0])>a.tip && Math.abs(b.shape[j][0])>b.tip;
}

function glancing(a,b,hit){
  // Ignore bank when comparing headings. The first and last keel spheres
  // define the centreline even when the aircraft is inverted.
  if(!tips(a,b,hit.left,hit.right))return false;
  // Do not turn an existing brush into a crash as the pilots accelerate apart.
  const existing=hit.first===0 && a.tracked && b.tracked;
  const p=existing?a.old:a.p,q=existing?b.old:b.p;
  const u=existing?a.start:a.points,v=existing?b.start:b.points;
  let speedSq=0,heading=0,track=0;
  for(let k=0;k<3;k++){
    speedSq+=(p[k+7]-q[k+7])**2;
    track+=p[k+7]*q[k+7];
    heading+=(u[k]-u[keelEnd+k])*(v[k]-v[keelEnd+k]);
  }
  return speedSq<65**2 && heading>0 && track>=0;
}

function testPair(a,b){
  const x=a.old[0]-b.old[0],y=a.old[1]-b.old[1],z=a.old[2]-b.old[2];
  if(entry(x,y,z,a.p[0]-b.p[0]-x,a.p[1]-b.p[1]-y,a.p[2]-b.p[2]-z,30)>1)return;
  prepare(a);prepare(b);
  let first=Infinity,left,right;
  let deep=Infinity,innerA,innerB;
  for(let i=0;i<a.shape.length;i++){
    for(let j=0;j<b.shape.length;j++){
      const m=i*3,n=j*3;
      const dx=a.start[m]-b.start[n],dy=a.start[m+1]-b.start[n+1],dz=a.start[m+2]-b.start[n+2];
      const t=entry(dx,dy,dz,a.points[m]-b.points[n]-dx,a.points[m+1]-b.points[n+1]-dy,
        a.points[m+2]-b.points[n+2]-dz,a.shape[i][3]+b.shape[j][3]);
      if(t<=1 && t<first){
        first=t;left=i;right=j;
      }
      if(t<=1 && t<deep && !tips(a,b,i,j)){
        if(t===0)return {first:t,left:i,right:j};
        deep=t;innerA=i;innerB=j;
      }
    }
  }
  // A previous tip overlap starts at t=0 and must not obscure a new
  // penetration farther along this tick, including during a rolling pass.
  if(first===0 && deep<=1)return {first:deep,left:innerA,right:innerB};
  if(first<=1)return {first,left,right};
}

export function contactPairs(rows,now){
  const pilots=[],hits=[];
  for(const row of rows){
    const b=sample(row,now);
    if(!b)continue;
    for(const other of pilots){
      if(row.team && row.team===other.team)continue;
      const a=history.get(other);
      if(a.taxi && b.taxi)continue;
      const hit=testPair(a,b);
      if(hit){
        const pair=[other,row,a.shape[hit.left][4],b.shape[hit.right][4]];
        Object.defineProperty(pair,'glance',{value:glancing(a,b,hit)});
        hits.push({time:hit.first,pair});
      }
    }
    pilots.push(row);
  }
  return hits.sort((a,b)=>a.time-b.time).map(h=>h.pair);
}
