// Surveyed on the 80 m Queenstown elevation grid. Heights are relative
// to Lake Wakatipu. Each rescue follows one bearing from ridge to raft.
function route(name:string,brief:string,x:number,y:number,z:number,bearing:number,
    altitude:number,descent:number){
  const heading=(360-bearing)*Math.PI/180;
  const at=(distance:number)=>({
    x:x-Math.sin(heading)*distance,z:z-Math.cos(heading)*distance
  });
  return {
    name,brief,
    start:{...at(-1280),y:altitude,heading},
    ridge:{x,y,z},
    final:{...at(descent),y:200,heading},
    raft:at(descent+3200)
  };
}

export const alpineRoutes=[
  route('Queenstown Hill',
    'Cross the hill above town, then descend southwest over Queenstown Bay to the raft on Lake Wakatipu.',
    -4320,546,-1040,223,770,4800),
  route('Walter Reach',
    'Find the hikers on the headland, then fly west along the lake toward Walter Peak for the pickup.',
    -8720,355,7360,261,690,4100),
  route('Southern Narrows',
    'Scan the high eastern spur, then follow the valley north to a narrow stretch of open water.',
    1920,588,19200,345,865,5600)
];
