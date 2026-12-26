import type {LapTrace} from './CircuitTrial.ts';

/** Sample a trial by elapsed milliseconds. Poses store decimetres. */
export function lapPoint(trace:LapTrace,ms:number){
  const {poses,times}=trace;
  const first=poses[0],last=poses[poses.length-1];
  if(!first)return {x:0,y:0,z:0,heading:0,speed:0,gate:1};
  const time=Number.isNaN(ms)?first[0]:Math.max(first[0],Math.min(last[0],ms));
  let gate=1;
  while(gate<times.length && times[gate-1]<=time)gate++;

  // Samples can be thinned mid-flight. Search timestamps, including when
  // scrubbing backwards, and take the outgoing tangent at each turn.
  let lo=0,hi=poses.length-1;
  while(hi-lo>1){
    const mid=(lo+hi)>>>1;
    if(poses[mid][0]<=time)lo=mid;
    else hi=mid;
  }
  const a=poses[lo],b=poses[hi],dt=b[0]-a[0];
  const t=dt>0?(time-a[0])/dt:0;
  const dx=b[1]-a[1],dy=b[2]-a[2],dz=b[3]-a[3];
  // Ground track runs clockwise from north, independent of aircraft yaw.
  const angle=dx || dz ? Math.atan2(dx,-dz) : 0;
  return {
    x:(a[1]+dx*t)/10,y:(a[2]+dy*t)/10,z:(a[3]+dz*t)/10,
    heading:angle<0?angle+2*Math.PI:angle,
    speed:dt>0?Math.hypot(dx,dy,dz)*100/dt:0,
    gate
  };
}

// Compare individual legs, not cumulative splits. A slow first turn must
// not make every later arch look like a missed opportunity.
export function reviewLeg(run:number[],best:number[]){
  if(run.length!==best.length)return;
  let result:{index:number,lost:number,from:number}|undefined;
  for(let i=0;i<run.length;i++){
    const start=run[i-1]??0,prior=best[i-1]??0;
    const lost=run[i]-start-(best[i]-prior);
    if(lost>(result?.lost??4))result={index:i,lost,from:Math.min(start,prior)};
  }
  return result;
}

/** Shared north-up map bounds for a lap and any comparison traces, in metres. */
export function lapBounds(traces:LapTrace[]){
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
  for(const trace of traces)for(const p of trace.poses){
    minX=Math.min(minX,p[1]);
    maxX=Math.max(maxX,p[1]);
    minZ=Math.min(minZ,p[3]);
    maxZ=Math.max(maxZ,p[3]);
  }
  if(minX===Infinity)return {minX:0,maxX:0,minZ:0,maxZ:0};
  return {minX:minX/10,maxX:maxX/10,minZ:minZ/10,maxZ:maxZ/10};
}
