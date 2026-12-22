// Closed-loop test pilot for the evacuation. Only ever outputs ordinary
// pilot inputs. Never directly changes speed, attitude, position or timers.
export function evacPilot(){
  let fast=false,stage='first',saved=0,next=0;
  const input={pitch:0,roll:0,yaw:0,flaps:1,throttleDelta:0,trimPitch:0};
  return (flight,h,t)=>{
    if(t<next)return input;
    next=t+.199;
    if(h.groupsSaved>saved){
      saved=h.groupsSaved;
      stage='turn';
    }
    const pos=flight.position;
    const dx=h.x-pos.x,dz=h.z-pos.z;
    const d=Math.hypot(dx,dz);
    const fw=flight.getForwardVector();
    const turn=(x,z)=>Math.atan2(x*dz-z*dx,x*dx+z*dz);
    const hdg=turn(fw.x,fw.z),track=turn(flight.velocity.x,flight.velocity.z);
    const v=flight.velocity,a=flight.telemetry,rate=flight.angularVelocity;
    const gs=Math.hypot(v.x,v.z);
    const limit=(x,m=1)=>Math.max(-m,Math.min(m,x));
    if(stage==='turn' && Math.abs(hdg)<.14 && Math.abs(rate.y)<.3)stage='run';
    if(stage==='run' && pos.y>5)stage='fly';
    if(stage==='fly' && h.phase!=='extract' && d<1000){ fast=gs>40; stage='down'; }
    if(stage==='first' || stage==='down'){
      const sink=stage==='first'?Math.min(3,Math.max(1,pos.y*.18)):limit((pos.y-2.5)*gs/Math.max(70,d-(fast?350:240)),3.5);
      input.throttleDelta=d>(stage==='down'&&fast?710:500) ? stage==='first'?0:limit((.43-flight.throttle)*7):-1;
      input.flaps=1;
      input.pitch=limit((-sink-v.y)*.055,.32);
      if(stage==='down'){
        input.roll=limit((limit(track*65,15)-a.bankDeg)*.04+rate.z*.3);
        input.yaw=limit(track*.6+rate.y*.3,.22);
      }
      if(a.isOnWater)stage='taxi';
    }
    if(stage==='taxi' || stage==='turn' || stage==='run'){
      const taxi=stage==='taxi',run=stage==='run';
      const power=run?1:taxi?(gs<9 && d>75?.55:gs<5?.28:0):.24;
      input.throttleDelta=limit((power-flight.throttle)*7);
      input.pitch=run && gs>25?.32:0;
      input.yaw=limit(hdg*1.6+rate.y*.45,run?.26:taxi?.4:.85);
      input.flaps=taxi?1:.5;
      input.roll=run?limit(-a.bankDeg*.04+rate.z*.3,.55):0;
    }
    if(stage==='fly'){
      const climb=limit((34-pos.y)*.19,4.8);
      input.flaps=.5;
      input.throttleDelta=0;
      input.pitch=limit((climb-v.y)*.06-rate.x*.28,.3);
      input.roll=limit((limit(track*65,17)-a.bankDeg)*.04+rate.z*.3);
      input.yaw=limit(track*.6+rate.y*.3,.22);
    }
    return input;
  };
}
