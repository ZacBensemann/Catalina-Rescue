// Server-side arena pilots. Distances in metres, dt in seconds, timers in ms.
// Match all sixteen client starts (JoinPosition.ts).
const sectors=[0,8,4,12,2,10,6,14,1,9,5,13,3,11,7,15];
const skills={
  cadet:  {turn:.29,lead:.67,error:.038,range:420,delay:800,interval:210,burst:4,pause:1100},
  veteran:{turn:.39,lead:.91,error:.023,range:570,delay:460,interval:130,burst:6,pause:650},
  ace:    {turn:.48,lead:1,  error:.012,range:720,delay:250,interval:90, burst:9,pause:440}
};
const clamp=(x,low,high)=>Math.min(high,Math.max(low,x));
const {sin,cos,atan2,hypot}=Math;

function spawn(bot){
  const yaw=sectors[bot.slot]*Math.PI/8;
  bot.pose=[460*sin(yaw),550,460*cos(yaw),0,sin(yaw/2),0,cos(yaw/2),-72*sin(yaw),0,-72*cos(yaw)];
  bot.flight={life:bot.life,yaw,pitch:0,roll:0,speed:72,focus:null,shots:0,fireAt:0,breakUntil:0};
}

export function flyBot(bot,rows,dt,now){
  if(!bot.hp)return;
  if(!bot.pose || bot.flight?.life!==bot.life)spawn(bot);
  const s=bot.flight,p=bot.pose,k=skills[bot.skill]??skills.veteran;
  dt=clamp(dt,0,.15); // Never teleport across the arena after a delayed tick.
  let target,best=Infinity,threat,closest=Infinity;
  for(const row of rows.values()){
    const q=row.pose;
    if(row.id===bot.id || !row.hp || !q || now-row.at>750)continue;
    const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2];
    const d2=x*x+y*y+z*z;
    // Look ahead to the closest pass. Dodge allies and protected spawns too.
    if(d2<260*260){
      const u=q[7]-p[7],v=q[8]-p[8],w=q[9]-p[9];
      const t=clamp(-(x*u+y*v+z*w)/(u*u+v*v+w*w+1),0,1.65);
      if((x+u*t)**2+(y+v*t)**2+(z+w*t)**2<48*48 && d2<closest){
        threat=row;closest=d2;
      }
    }
    if(bot.team && row.team===bot.team)continue;
    // Prefer a slightly more distant target in front, and finish a pass
    // rather than oscillating between nearby pilots.
    const forward=(x*p[7]+y*p[8]+z*p[9])/(s.speed*Math.sqrt(d2+1));
    const cost=d2*(2-forward)*(row.id===s.focus ? .52:1)+(row.shield>now?1e12:0);
    if(cost<best){best=cost;target=row;}
  }
  if(target?.id!==s.focus){
    s.focus=target?.id;
    s.pursuit=now;
    s.breakUntil=0;
    s.fireAt=now+k.delay;
    s.shots=0;
  }
  const phase=now*.001+bot.slot*2.4;
  // If alone, fly a loose circuit around the merge point.
  let x=520*sin(phase*.14)-p[0],y=550+55*sin(phase*.31)-p[1],z=520*cos(phase*.14)-p[2];
  let distance=Infinity;
  if(target){
    const q=target.pose;
    x=q[0]-p[0];y=q[1]-p[1];z=q[2]-p[2];
    distance=hypot(x,y,z);
    // Solve |relative position + velocity * t| = projectile speed * t.
    const u=q[7],v=q[8],w=q[9],dot=x*u+y*v+z*w;
    const a=250**2-u*u-v*v-w*w;
    const lead=a>0?clamp((dot+Math.sqrt(dot*dot+a*distance*distance))/a,0,3.6)*k.lead:0;
    x+=u*lead;y+=v*lead;z+=w*lead;
  }
  const bearing=atan2(-x,-z);
  let turn=atan2(sin(bearing-s.yaw),cos(bearing-s.yaw));
  let climb=atan2(y,hypot(x,z));
  // Equal-speed opponents can get stuck circling together. Extend on a
  // tangent, staggering the break so both pilots do not mirror each other.
  if(target && now-s.pursuit>11000+(bot.slot%5)*1100){
    s.breakUntil=now+3400;
    s.pursuit=s.breakUntil;
  }
  const extending=now<s.breakUntil;
  // Keep prolonged bot-only chases near the fight. A human can still
  // draw a pursuer away from the centre.
  const radius=hypot(p[0],p[2]);
  if(!target?.bot || radius<1050)s.returning=false;
  else if(radius>1900)s.returning=true;
  if(s.returning){
    const home=atan2(p[0],p[2])-s.yaw;
    turn=atan2(sin(home),cos(home));
    climb=(550-p[1])*.005;
  }else if(extending){
    turn=0;
    climb=bot.slot%2 ? .18 : -.16;
  }else if(threat){
    turn=-1; // Both pilots break right on a head-on pass.
    climb=bot.slot<threat.slot ? .28 : -.28;
  }
  // A damaged elevator limits pursuit pitch. Keep the terrain recovery
  // override below so bots abandon a dive before clipping a ridge.
  const damage=bot.surfaces;
  if(damage)climb=clamp(climb,-.42,.33)*(1-.005*damage[2]);
  // Storm Reach's generated peaks reach 608 m (540 m nominal). Start
  // climbing outside the central bay and ease out of dives before the
  // ridge, leaving a banked wing clear even at maximum descent speed.
  if(bot.map==='reach' && radius>600){
    climb=Math.max(climb,(680-p[1])*.014);
  }else if(p[1]<395)climb=Math.max(climb,(395-p[1])*.014);
  if(p[1]>1390)climb=Math.min(climb,(1390-p[1])*.014);
  const authority=damage?1-.003*(damage[0]+damage[1]):1;
  const turnLimit=k.turn*authority;
  const rate=clamp(turn*2,-turnLimit,turnLimit);
  const rollStep=dt*1.8*authority;
  s.roll+=clamp(Math.atan(rate*s.speed/9.81)-s.roll,-rollStep,rollStep);
  s.yaw+=9.81*Math.tan(s.roll)/s.speed*dt;
  s.pitch+=clamp(clamp(climb,-.42,.33)-s.pitch,-dt*.34,dt*.34);
  s.speed+=clamp((!extending && distance<165?58:77)-s.speed,-dt*6,dt*4);
  const dx=-sin(s.yaw)*cos(s.pitch),dy=sin(s.pitch),dz=-cos(s.yaw)*cos(s.pitch);
  p[7]=s.speed*dx;p[8]=s.speed*dy;p[9]=s.speed*dz;
  p[0]+=p[7]*dt;p[1]+=p[8]*dt;p[2]+=p[9]*dt;
  // Three.js YXZ quaternion, nose along local -Z.
  const a=sin(s.pitch/2),b=cos(s.pitch/2),c=sin(s.yaw/2),d=cos(s.yaw/2),e=sin(s.roll/2),f=cos(s.roll/2);
  p[3]=a*d*f+b*c*e;p[4]=b*c*f-a*d*e;p[5]=b*d*e-a*c*f;p[6]=b*d*f+a*c*e;

  if(!target || extending || threat || distance>k.range || now<s.fireAt || now<bot.next || bot.shield>now || target.shield>now)return;
  const aim=hypot(x,y,z);
  if(!aim || (dx*x+dy*y+dz*z)<.996*aim)return;
  s.fireAt=now+k.interval;
  if(++s.shots>=k.burst){s.shots=0;s.fireAt+=k.pause;}
  // Fine aim within the forward cone compensates for bank response lag.
  const u=.4*dx+.6*x/aim+k.error*sin(phase*4);
  const v=.4*dy+.6*y/aim+k.error*cos(phase*3);
  const w=.4*dz+.6*z/aim+k.error*sin(phase*5);
  const norm=hypot(u,v,w);
  return [p[0],p[1],p[2],u/norm,v/norm,w/norm];
}
