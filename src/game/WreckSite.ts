const dt=1/90;
const drag=1-.035*dt;

// Resolve each relay record once. Use mean sea level so a late joiner's
// wave phase cannot move the site to a different part of the coastline.
export function locateWreck(record:number[],terrain:(x:number,z:number)=>number){
  if(!Array.isArray(record) || record.length!==14)return;
  for(const n of record)if(!Number.isFinite(n))return;
  const [,age,section,falling,startX,startY,startZ,qx,qy,qz,qw]=record;
  let x=startX,y=startY,z=startZ;
  if(age<0 || (section!==-1 && section!==1 && section!==2) ||
    (falling!==0 && falling!==1) || Math.abs(y)>21000 || Math.abs(x)>100000 || Math.abs(z)>100000)return;
  let vx=record[11],vy=record[12],vz=record[13];
  const scale=220/Math.max(220,Math.hypot(vx,vy,vz));
  vx*=scale;vy*=scale;vz*=scale;
  const climb=Math.max(0,vy);
  const height=Math.max(1,y)+climb*climb/19.62;
  const rate=Math.max(1,(climb/9.81+Math.sqrt(height/4.9)+height/300)/4);
  const side=section===2?1:section;
  let spin=0,ground=0,ticks=0;
  if(falling){
    // Match FallingAircraft.step without constructing a plane or its effects.
    do {
      spin+=(2.65-spin)*dt*1.8;
      const angle=-side*.18*spin*dt;
      const c=Math.cos(angle),s=Math.sin(angle);
      const nextX=(vx*c+vz*s)*drag;
      vz=(vz*c-vx*s)*drag;
      vx=nextX;
      vy=vy*drag-10.6*dt;
      x+=vx*dt;y+=vy*dt;z+=vz*dt;
      ticks++;
      // Fjord and Rift cap terrain at 1,650 m. FallingAircraft strikes
      // one metre above the surface, including on the highest ridges.
      if(y<=1651)ground=terrain(x,z);
    }while(y>Math.max(ground,0)+1);
  }else ground=terrain(x,z);
  if(!Number.isFinite(ground))return;
  const yaw=falling && vx*vx+vz*vz>.01 ? Math.atan2(-vx,-vz)
    : Math.atan2(2*(qx*qz+qy*qw),qw*qw+qz*qz-qx*qx-qy*qy);
  return {x,y:Math.max(ground,0),z,yaw,delay:ticks*dt/rate,water:ground<=0};
}
